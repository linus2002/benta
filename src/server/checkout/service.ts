import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { getCart, type CartStoreGroup } from "@/server/cart/service";
import { quoteShipping, type ShippingOptionCode, type ShippingQuote } from "@/server/shipping/rates";
import { allocate, evaluateVoucher, tierDiscountBps } from "@/server/promotions/pricing";
import { promoDiscounts, type AppliedPromo } from "@/server/promotions/bundles";
import { bps } from "@/lib/money";
import { orderNumber, cancelOrderTx } from "@/server/orders/core";
import { activePaymentProvider, ONLINE_METHODS } from "@/lib/integrations/payments";
import { notify } from "@/server/notifications/service";
import { getSetting } from "@/server/settings";
import { assessCheckoutRisk } from "@/server/fraud/service";
import { Prisma } from "@/generated/prisma/client";
import type { PaymentMethod } from "@/generated/prisma/enums";

export type CheckoutInput = {
  addressId: string;
  paymentMethod: PaymentMethod;
  shipping: Record<string, ShippingOptionCode>;
  storeVouchers: Record<string, string>;
  platformVoucher?: string | null;
  notes?: Record<string, string>;
};

export type QuoteGroup = {
  store: CartStoreGroup["store"];
  lines: CartStoreGroup["lines"];
  subtotal: number;
  weightGrams: number;
  shippingOptions: ShippingQuote[];
  shipping: ShippingQuote;
  storeVoucher: { id: string; code: string; discount: number } | null;
  storeVoucherError: string | null;
  promos: AppliedPromo[];
  loyalty: { tier: string; discount: number } | null;
  storeDiscount: number; // voucher + promos + loyalty
  platformDiscount: number;
  shippingDiscount: number;
  total: number;
};

export type Quote = {
  groups: QuoteGroup[];
  address: Prisma.AddressGetPayload<object>;
  platformVoucher: { id: string; code: string; discount: number; shippingDiscount: number } | null;
  platformVoucherError: string | null;
  subtotal: number;
  shippingTotal: number;
  discountTotal: number;
  grandTotal: number;
  paymentMethod: PaymentMethod;
  codAvailable: boolean;
  /** Why COD is off: order too large, or the buyer hasn't verified a mobile number. */
  codBlockedReason: "TOTAL" | "PHONE" | null;
  enabledMethods: PaymentMethod[];
};

const COD_MAX = 2_000_000; // ₱20,000

export async function quoteCheckout(userId: string, input: CheckoutInput): Promise<Quote> {
  const [cart, address, couriers, enabledMethods, codNeedsPhone, buyer] = await Promise.all([
    getCart(userId),
    db.address.findFirst({ where: { id: input.addressId, userId } }),
    db.courier.findMany({ where: { isActive: true } }),
    getSetting("payments.enabledMethods"),
    getSetting("checkout.codRequiresVerifiedPhone"),
    db.user.findUnique({ where: { id: userId }, select: { phoneVerifiedAt: true } }),
  ]);
  if (!address) throw new AppError("Please choose a delivery address.", "VALIDATION");

  const groups = cart.groups
    .map((g) => ({ ...g, lines: g.lines.filter((l) => l.selected && !l.issue) }))
    .filter((g) => g.lines.length > 0);
  if (groups.length === 0) throw new AppError("Select at least one available item to check out.", "VALIDATION");

  const storeIds = groups.map((g) => g.store.id);
  const now = new Date();
  const [promos, loyaltyAccounts, programs] = await Promise.all([
    db.promotion.findMany({
      where: { storeId: { in: storeIds }, type: { in: ["BOGO", "BUNDLE"] }, isActive: true, startsAt: { lte: now }, endsAt: { gt: now } },
      include: { items: { select: { productId: true } } },
    }),
    db.loyaltyAccount.findMany({ where: { userId, storeId: { in: storeIds } } }),
    db.loyaltyProgram.findMany({ where: { storeId: { in: storeIds }, isEnabled: true } }),
  ]);

  const out: QuoteGroup[] = [];
  for (const g of groups) {
    const subtotal = g.lines.reduce((a, l) => a + l.unitPrice * l.quantity, 0);
    const weightGrams = g.lines.reduce((a, l) => a + l.weightGrams * l.quantity, 0);
    const shippingOptions = quoteShipping({
      couriers,
      weightGrams,
      origin: { city: g.store.city, province: g.store.province },
      destination: { city: address.city, province: address.province, region: address.region },
    });
    const wanted = input.shipping[g.store.id];
    const shipping =
      shippingOptions.find((o) => o.option === wanted) ?? shippingOptions.find((o) => o.option === "STANDARD") ?? shippingOptions[0];
    if (!shipping) throw new AppError("No courier is available for this address.", "VALIDATION");

    // Store promos (BOGO / bundle)
    const applied = promoDiscounts(
      g.lines.map((l) => ({ productId: l.productId, unitPrice: l.unitPrice, quantity: l.quantity })),
      promos
        .filter((p) => p.storeId === g.store.id)
        .map((p) => ({ id: p.id, type: p.type as "BOGO" | "BUNDLE", name: p.name, productIds: p.items.map((i) => i.productId), buyQty: p.buyQty, getQty: p.getQty, bundleQty: p.bundleQty, bundlePrice: p.bundlePrice })),
    );
    const promoTotal = applied.reduce((a, p) => a + p.discount, 0);

    // Store voucher
    let storeVoucher: QuoteGroup["storeVoucher"] = null;
    let storeVoucherError: string | null = null;
    const code = input.storeVouchers[g.store.id]?.trim().toUpperCase();
    if (code) {
      const v = await db.voucher.findUnique({ where: { code } });
      if (!v || (v.scope !== "STORE" && v.scope !== "LIVE") || v.storeId !== g.store.id) storeVoucherError = "Voucher not valid for this store.";
      else {
        const claim = await db.voucherClaim.findUnique({ where: { voucherId_userId: { voucherId: v.id, userId } } });
        const r = evaluateVoucher(v, { subtotal: subtotal - promoTotal, shipping: shipping.fee, userUses: claim?.usedCount ?? 0 });
        if (r.ok) storeVoucher = { id: v.id, code: v.code, discount: r.discount };
        else storeVoucherError = r.reason;
      }
    }

    // Loyalty tier discount
    let loyalty: QuoteGroup["loyalty"] = null;
    const acc = loyaltyAccounts.find((a) => a.storeId === g.store.id);
    const prog = programs.find((p) => p.storeId === g.store.id);
    if (acc && prog) {
      const rate = tierDiscountBps(acc.tier, prog.tierDiscountBps);
      if (rate > 0) loyalty = { tier: acc.tier, discount: bps(subtotal - promoTotal - (storeVoucher?.discount ?? 0), rate) };
    }

    const storeDiscount = Math.min(subtotal, promoTotal + (storeVoucher?.discount ?? 0) + (loyalty?.discount ?? 0));
    out.push({
      store: g.store, lines: g.lines, subtotal, weightGrams, shippingOptions, shipping,
      storeVoucher, storeVoucherError, promos: applied, loyalty, storeDiscount,
      platformDiscount: 0, shippingDiscount: 0, total: 0,
    });
  }

  // Platform voucher, allocated across stores
  let platformVoucher: Quote["platformVoucher"] = null;
  let platformVoucherError: string | null = null;
  const pcode = input.platformVoucher?.trim().toUpperCase();
  if (pcode) {
    const v = await db.voucher.findUnique({ where: { code: pcode } });
    if (!v || v.scope !== "PLATFORM") platformVoucherError = "Voucher code not found.";
    else {
      const claim = await db.voucherClaim.findUnique({ where: { voucherId_userId: { voucherId: v.id, userId } } });
      if (!v.isPublic && !claim) platformVoucherError = "This voucher isn't available to your account.";
      else {
        const base = out.reduce((a, g) => a + g.subtotal - g.storeDiscount, 0);
        const ship = out.reduce((a, g) => a + g.shipping.fee, 0);
        const r = evaluateVoucher(v, { subtotal: base, shipping: ship, userUses: claim?.usedCount ?? 0 });
        if (!r.ok) platformVoucherError = r.reason;
        else {
          platformVoucher = { id: v.id, code: v.code, discount: r.discount, shippingDiscount: r.shippingDiscount };
          const d = allocate(r.discount, out.map((g) => g.subtotal - g.storeDiscount));
          const s = allocate(r.shippingDiscount, out.map((g) => g.shipping.fee));
          out.forEach((g, i) => {
            g.platformDiscount = d[i];
            g.shippingDiscount = Math.min(s[i], g.shipping.fee);
          });
        }
      }
    }
  }

  for (const g of out) g.total = Math.max(0, g.subtotal + g.shipping.fee - g.storeDiscount - g.platformDiscount - g.shippingDiscount);
  const subtotal = out.reduce((a, g) => a + g.subtotal, 0);
  const shippingTotal = out.reduce((a, g) => a + g.shipping.fee, 0);
  const discountTotal = out.reduce((a, g) => a + g.storeDiscount + g.platformDiscount + g.shippingDiscount, 0);
  const grandTotal = out.reduce((a, g) => a + g.total, 0);
  const methods = (Array.isArray(enabledMethods) ? enabledMethods : ["COD", "GCASH", "MAYA", "CARD", "BANK_TRANSFER"]) as PaymentMethod[];
  const codBlockedReason = grandTotal > COD_MAX ? "TOTAL" : codNeedsPhone && !buyer?.phoneVerifiedAt ? "PHONE" : null;
  return {
    groups: out, address, platformVoucher, platformVoucherError,
    subtotal, shippingTotal, discountTotal, grandTotal,
    paymentMethod: input.paymentMethod,
    codAvailable: !codBlockedReason && methods.includes("COD"),
    codBlockedReason,
    enabledMethods: methods,
  };
}

/**
 * Place orders. Idempotent per (user, idempotencyKey). Stock is decremented
 * atomically with a guarded UPDATE so concurrent checkouts can't oversell.
 */
export async function placeOrder(user: { id: string; name: string; email: string }, input: CheckoutInput & { idempotencyKey: string }) {
  const existing = await db.checkout.findUnique({
    where: { userId_idempotencyKey: { userId: user.id, idempotencyKey: input.idempotencyKey } },
    include: { payment: true },
  });
  if (existing) return resultFor(existing.id, existing.payment?.checkoutUrl ?? null, existing.payment?.status ?? null);

  const q = await quoteCheckout(user.id, input);
  if (q.platformVoucherError && input.platformVoucher) throw new AppError(q.platformVoucherError, "VALIDATION");
  const badStore = q.groups.find((g) => g.storeVoucherError);
  if (badStore) throw new AppError(`${badStore.store.name}: ${badStore.storeVoucherError}`, "VALIDATION");
  if (!q.enabledMethods.includes(input.paymentMethod)) throw new AppError("This payment method is currently unavailable.", "PAYMENT");
  if (input.paymentMethod === "COD" && !q.codAvailable)
    throw new AppError(q.codBlockedReason === "PHONE" ? "Verify your mobile number in Account settings to use Cash on Delivery." : "Cash on delivery isn't available for this order total.", "PAYMENT");

  const isOnline = ONLINE_METHODS.includes(input.paymentMethod);
  const reservationExpiresAt = isOnline ? new Date(Date.now() + 30 * 60_000) : null;
  const a = q.address;
  const addressSnapshot = {
    recipient: a.recipient, phone: a.phone, line1: a.line1, line2: a.line2, barangay: a.barangay,
    city: a.city, province: a.province, region: a.region, postalCode: a.postalCode, lat: a.lat, lng: a.lng,
  };

  let checkoutId: string;
  try {
    checkoutId = await db.$transaction(
      async (tx) => {
        // 1) Atomic stock reservation
        for (const g of q.groups) {
          for (const l of g.lines) {
            const n = await tx.$executeRaw`
              UPDATE "ProductVariant"
                 SET "stock" = "stock" - ${l.quantity},
                     "reserved" = "reserved" + ${isOnline ? l.quantity : 0},
                     "updatedAt" = now()
               WHERE "id" = ${l.variantId} AND "isActive" = true AND "stock" >= ${l.quantity}`;
            if (n !== 1) throw new AppError(`"${l.productName}" (${l.variantName}) just sold out or has fewer units left.`, "OUT_OF_STOCK");
            await tx.stockMovement.create({ data: { variantId: l.variantId, delta: -l.quantity, reason: "ORDER" } });
            await tx.product.update({ where: { id: l.productId }, data: { soldCount: { increment: l.quantity } } });
          }
        }
        // 2) Voucher usage (guarded against over-redemption)
        const vouchers = [
          ...(q.platformVoucher ? [q.platformVoucher.id] : []),
          ...q.groups.flatMap((g) => (g.storeVoucher ? [g.storeVoucher.id] : [])),
        ];
        for (const vid of vouchers) {
          const n = await tx.$executeRaw`
            UPDATE "Voucher" SET "usedCount" = "usedCount" + 1
             WHERE "id" = ${vid} AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")`;
          if (n !== 1) throw new AppError("A voucher you applied was just fully redeemed.", "CONFLICT");
          await tx.voucherClaim.upsert({
            where: { voucherId_userId: { voucherId: vid, userId: user.id } },
            create: { voucherId: vid, userId: user.id, usedCount: 1 },
            update: { usedCount: { increment: 1 } },
          });
        }
        // 3) Records
        const checkout = await tx.checkout.create({
          data: {
            userId: user.id, idempotencyKey: input.idempotencyKey, paymentMethod: input.paymentMethod,
            subtotal: q.subtotal, shippingTotal: q.shippingTotal, discountTotal: q.discountTotal, grandTotal: q.grandTotal,
            platformVoucherId: q.platformVoucher?.id, shippingAddress: addressSnapshot, reservationExpiresAt,
          },
        });
        for (const g of q.groups) {
          const order = await tx.order.create({
            data: {
              number: orderNumber(),
              checkoutId: checkout.id, buyerId: user.id, storeId: g.store.id,
              status: isOnline ? "PENDING_PAYMENT" : "TO_PROCESS",
              paidAt: null,
              subtotal: g.subtotal, shippingFee: g.shipping.fee, discount: g.storeDiscount,
              platformDiscount: g.platformDiscount, shippingDiscount: g.shippingDiscount, total: g.total,
              storeVoucherId: g.storeVoucher?.id, shippingOption: g.shipping.option, courierCode: g.shipping.courierCode,
              buyerNote: input.notes?.[g.store.id]?.slice(0, 500) || null,
              items: {
                create: g.lines.map((l) => ({
                  productId: l.productId, variantId: l.variantId, productName: l.productName, variantName: l.variantName,
                  imageUrl: l.image, unitPrice: l.unitPrice, quantity: l.quantity, lineTotal: l.unitPrice * l.quantity,
                })),
              },
              events: { create: { status: isOnline ? "PENDING_PAYMENT" : "TO_PROCESS", note: "Order placed", actorId: user.id } },
            },
          });
          if (!isOnline) {
            const owner = await tx.store.findUniqueOrThrow({ where: { id: g.store.id }, select: { ownerId: true } });
            await notify({ userId: owner.ownerId, type: "ORDER", title: "New order to process", body: `Order ${order.number} · ${g.lines.length} item(s), cash on delivery.`, link: `/seller/orders/${order.id}` }, tx);
          }
        }
        await tx.payment.create({
          data: {
            checkoutId: checkout.id,
            provider: isOnline ? activePaymentProvider().id : "cod",
            method: input.paymentMethod,
            amount: q.grandTotal,
            status: "PENDING",
          },
        });
        // 4) Remove purchased lines from cart
        await tx.cartItem.deleteMany({ where: { cart: { userId: user.id }, variantId: { in: q.groups.flatMap((g) => g.lines.map((l) => l.variantId)) } } });
        await notify({ userId: user.id, type: "ORDER", title: isOnline ? "Complete your payment" : "Order placed", body: isOnline ? `Pay within 30 minutes to keep your items reserved.` : `We've sent your order to the seller(s). Pay ₱${(q.grandTotal / 100).toLocaleString()} upon delivery.`, link: `/account/orders` }, tx);
        return checkout.id;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 20_000 },
    );
  } catch (e) {
    // Concurrent duplicate submit with the same key → return the winner.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const dup = await db.checkout.findUnique({ where: { userId_idempotencyKey: { userId: user.id, idempotencyKey: input.idempotencyKey } }, include: { payment: true } });
      if (dup) return resultFor(dup.id, dup.payment?.checkoutUrl ?? null, dup.payment?.status ?? null);
    }
    throw e;
  }

  // Fraud scoring never blocks a sale: it flags orders for sellers and the admin risk queue.
  await assessCheckoutRisk(checkoutId).catch((e) => console.error("[fraud] assessment failed", checkoutId, e));

  if (!isOnline) return resultFor(checkoutId, null, "PENDING");

  // 5) Create the payment at the provider (outside the DB transaction).
  const payment = await db.payment.findUniqueOrThrow({ where: { checkoutId } });
  try {
    const provider = activePaymentProvider();
    const appUrl = process.env.APP_URL ?? "http://localhost:3000";
    const r = await provider.createPayment({
      paymentId: payment.id,
      amount: q.grandTotal,
      method: input.paymentMethod,
      description: `Palengke order (${q.groups.length} store${q.groups.length > 1 ? "s" : ""})`,
      lineItems: [{ name: "Order total", amount: q.grandTotal, quantity: 1 }],
      buyer: { name: user.name, email: user.email, phone: q.address.phone },
      successUrl: `${appUrl}/checkout/complete/${checkoutId}`,
      cancelUrl: `${appUrl}/checkout/complete/${checkoutId}?cancelled=1`,
    });
    await db.payment.update({ where: { id: payment.id }, data: { providerRef: r.providerRef, checkoutUrl: r.checkoutUrl } });
    return resultFor(checkoutId, r.checkoutUrl, "PENDING");
  } catch (e) {
    console.error("[checkout] payment provider error", e);
    await failCheckout(checkoutId, "Payment provider unavailable");
    throw new AppError("We couldn't start the payment. Your items were released — please try again or choose another method.", "PAYMENT");
  }
}

function resultFor(checkoutId: string, checkoutUrl: string | null, status: string | null) {
  return { checkoutId, redirectTo: checkoutUrl && status === "PENDING" ? checkoutUrl : `/checkout/complete/${checkoutId}` };
}

/** Cancel all orders of an unpaid checkout and release stock + vouchers. */
export async function failCheckout(checkoutId: string, reason: string, status: "FAILED" | "EXPIRED" = "FAILED") {
  await db.$transaction(async (tx) => {
    const res = await tx.payment.updateMany({ where: { checkoutId, status: "PENDING" }, data: { status, failureReason: reason } });
    if (res.count === 0) return; // already processed
    const orders = await tx.order.findMany({ where: { checkoutId, status: "PENDING_PAYMENT" }, select: { id: true, buyerId: true, number: true, storeVoucherId: true } });
    for (const o of orders) await cancelOrderTx(tx, o.id, "SYSTEM", null, reason);
    const checkout = await tx.checkout.findUniqueOrThrow({ where: { id: checkoutId } });
    const vids = [checkout.platformVoucherId, ...orders.map((o) => o.storeVoucherId)].filter(Boolean) as string[];
    for (const vid of vids) {
      await tx.voucher.update({ where: { id: vid }, data: { usedCount: { decrement: 1 } } });
      await tx.voucherClaim.updateMany({ where: { voucherId: vid, userId: checkout.userId, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
    }
    if (orders[0]) await notify({ userId: orders[0].buyerId, type: "PAYMENT", title: status === "EXPIRED" ? "Payment window expired" : "Payment failed", body: `Your order${orders.length > 1 ? "s were" : " was"} cancelled and items released. ${reason}`, link: "/account/orders" }, tx);
  });
}
