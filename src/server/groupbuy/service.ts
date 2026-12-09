import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { notify } from "@/server/notifications/service";
import { orderNumber } from "@/server/orders/core";
import { groupVariantPrice } from "@/server/promotions/pricing";
import { quoteShipping } from "@/server/shipping/rates";

/**
 * Group buying: buyers join with a variant + delivery address. At the deadline (or when
 * max participants is reached) the campaign resolves:
 *   - min participants met → each participant gets a cash-on-delivery order at the group price
 *   - otherwise → FAILED; participants are notified (nothing was charged).
 */

const gbInclude = {
  product: { select: { id: true, slug: true, name: true, basePrice: true, weightGrams: true, images: { take: 1, orderBy: { sortOrder: "asc" as const }, select: { url: true } }, variants: { where: { isActive: true }, select: { id: true, name: true, price: true, stock: true } } } },
  store: { select: { id: true, name: true, slug: true, city: true, province: true } },
  host: { select: { name: true } },
  _count: { select: { participants: true } },
};

export async function listGroupBuys(status: "OPEN" | "ENDED" = "OPEN") {
  return db.groupBuy.findMany({
    where: status === "OPEN" ? { status: "OPEN", deadline: { gt: new Date() } } : { status: { in: ["SUCCEEDED", "FAILED"] } },
    orderBy: status === "OPEN" ? { deadline: "asc" } : { resolvedAt: "desc" },
    take: 48,
    include: gbInclude,
  });
}

export async function getGroupBuy(id: string) {
  return db.groupBuy.findUnique({
    where: { id },
    include: { ...gbInclude, participants: { orderBy: { joinedAt: "asc" }, select: { userId: true, quantity: true, joinedAt: true, orderId: true, user: { select: { name: true, avatarUrl: true } } } } },
  });
}

export async function createGroupBuy(storeId: string, input: { productId: string; title: string; groupPrice: number; minParticipants: number; maxParticipants?: number | null; deadline: Date }, hostId: string | null) {
  const product = await db.product.findFirst({ where: { id: input.productId, storeId, status: "ACTIVE" } });
  if (!product) throw new AppError("Choose one of your active products.", "VALIDATION");
  if (input.groupPrice >= product.basePrice) throw new AppError("Group price must be lower than the regular price.", "VALIDATION", { groupPrice: ["Must be below regular price"] });
  if (input.deadline.getTime() < Date.now() + 3600_000) throw new AppError("Deadline must be at least 1 hour from now.", "VALIDATION", { deadline: ["Too soon"] });
  if (input.maxParticipants && input.maxParticipants < input.minParticipants) throw new AppError("Max must be ≥ min participants.", "VALIDATION");
  return db.groupBuy.create({ data: { storeId, hostId, ...input } });
}

export async function joinGroupBuy(userId: string, groupBuyId: string, input: { variantId: string; quantity: number; addressId: string; invitedById?: string | null }) {
  const gb = await db.groupBuy.findUnique({ where: { id: groupBuyId }, include: { product: { include: { variants: true, store: { select: { ownerId: true } } } }, _count: { select: { participants: true } } } });
  if (!gb || gb.status !== "OPEN" || gb.deadline < new Date()) throw new AppError("This group buy has ended.", "CONFLICT");
  if (gb.product.store.ownerId === userId) throw new AppError("You can't join your own store's group buy.", "FORBIDDEN");
  if (gb.maxParticipants && gb._count.participants >= gb.maxParticipants) throw new AppError("This group is full.", "CONFLICT");
  const variant = gb.product.variants.find((v) => v.id === input.variantId && v.isActive);
  if (!variant) throw new AppError("Choose a variant.", "VALIDATION");
  if (input.quantity < 1 || input.quantity > 5) throw new AppError("You can join with 1–5 units.", "VALIDATION");
  if (variant.stock < input.quantity) throw new AppError("Not enough stock for this variant.", "OUT_OF_STOCK");
  const address = await db.address.findFirst({ where: { id: input.addressId, userId } });
  if (!address) throw new AppError("Choose a delivery address.", "VALIDATION");
  const exists = await db.groupBuyParticipant.findUnique({ where: { groupBuyId_userId: { groupBuyId, userId } } });
  if (exists) throw new AppError("You've already joined this group buy.", "CONFLICT");

  const invitedById = input.invitedById && input.invitedById !== userId ? input.invitedById : null;
  await db.groupBuyParticipant.create({
    data: {
      groupBuyId, userId, variantId: variant.id, quantity: input.quantity, invitedById,
      shippingAddress: { recipient: address.recipient, phone: address.phone, line1: address.line1, line2: address.line2, barangay: address.barangay, city: address.city, province: address.province, region: address.region, postalCode: address.postalCode },
    },
  });
  const count = gb._count.participants + 1;
  if (invitedById) await notify({ userId: invitedById, type: "GROUP_BUY", title: "A friend joined your group buy", body: `${count}/${gb.minParticipants} joined "${gb.title}".`, link: `/group-buys/${gb.id}` });
  if (gb.maxParticipants && count >= gb.maxParticipants) await resolveGroupBuy(gb.id);
  return { participants: count };
}

export async function leaveGroupBuy(userId: string, groupBuyId: string) {
  const gb = await db.groupBuy.findUnique({ where: { id: groupBuyId } });
  if (!gb || gb.status !== "OPEN") throw new AppError("This group buy has already closed.", "CONFLICT");
  await db.groupBuyParticipant.delete({ where: { groupBuyId_userId: { groupBuyId, userId } } });
}

export async function resolveGroupBuy(groupBuyId: string) {
  const claimed = await db.groupBuy.updateMany({ where: { id: groupBuyId, status: "OPEN", resolvedAt: null }, data: { resolvedAt: new Date() } });
  if (claimed.count === 0) return null;
  const gb = await db.groupBuy.findUniqueOrThrow({
    where: { id: groupBuyId },
    include: { participants: true, product: { include: { images: { take: 1, orderBy: { sortOrder: "asc" } }, variants: true } }, store: true },
  });

  if (gb.participants.length < gb.minParticipants) {
    await db.groupBuy.update({ where: { id: gb.id }, data: { status: "FAILED" } });
    for (const p of gb.participants) await notify({ userId: p.userId, type: "GROUP_BUY", title: "Group buy didn't reach its goal", body: `"${gb.title}" ended with ${gb.participants.length}/${gb.minParticipants} buyers. You were not charged.`, link: `/group-buys/${gb.id}` });
    return "FAILED" as const;
  }

  await db.groupBuy.update({ where: { id: gb.id }, data: { status: "SUCCEEDED" } });
  const couriers = await db.courier.findMany({ where: { isActive: true } });
  for (const p of gb.participants) {
    const variant = gb.product.variants.find((v) => v.id === p.variantId)!;
    const unitPrice = groupVariantPrice(variant.price, gb.product.basePrice, gb.groupPrice);
    const addr = p.shippingAddress as { city: string; province: string; region: string } | null;
    try {
      await db.$transaction(async (tx) => {
        const n = await tx.$executeRaw`UPDATE "ProductVariant" SET "stock" = "stock" - ${p.quantity} WHERE "id" = ${variant.id} AND "stock" >= ${p.quantity}`;
        if (n !== 1) throw new Error("OUT_OF_STOCK");
        const ship = quoteShipping({ couriers, weightGrams: gb.product.weightGrams * p.quantity, origin: { city: gb.store.city, province: gb.store.province }, destination: addr ?? { city: "", province: "", region: "" } }).find((q) => q.option === "STANDARD")!;
        const subtotal = unitPrice * p.quantity;
        const total = subtotal + ship.fee;
        const checkout = await tx.checkout.create({
          data: {
            userId: p.userId, idempotencyKey: `groupbuy-${gb.id}-${p.userId}`, paymentMethod: "COD", subtotal, shippingTotal: ship.fee, discountTotal: 0, grandTotal: total,
            shippingAddress: p.shippingAddress ?? {}, payment: { create: { provider: "cod", method: "COD", amount: total } },
          },
        });
        const order = await tx.order.create({
          data: {
            number: orderNumber(), checkoutId: checkout.id, buyerId: p.userId, storeId: gb.storeId, status: "TO_PROCESS",
            subtotal, shippingFee: ship.fee, total, courierCode: ship.courierCode, buyerNote: `Group buy: ${gb.title}`,
            items: { create: { productId: gb.productId, variantId: variant.id, productName: gb.product.name, variantName: variant.name, imageUrl: gb.product.images[0]?.url, unitPrice, quantity: p.quantity, lineTotal: subtotal } },
            events: { create: { status: "TO_PROCESS", note: "Group buy succeeded" } },
          },
        });
        await tx.groupBuyParticipant.update({ where: { id: p.id }, data: { orderId: order.id } });
        await tx.product.update({ where: { id: gb.productId }, data: { soldCount: { increment: p.quantity } } });
        await tx.stockMovement.create({ data: { variantId: variant.id, delta: -p.quantity, reason: "ORDER", refId: order.id } });
        await notify({ userId: p.userId, type: "GROUP_BUY", title: "Group buy success! 🎉", body: `Your order ${order.number} at the group price is confirmed (cash on delivery).`, link: `/account/orders/${order.id}`, email: true }, tx);
      });
    } catch (e) {
      const note = e instanceof Error && e.message === "OUT_OF_STOCK" ? "Stock ran out before your order could be created." : "We couldn't create your order.";
      await db.groupBuyParticipant.update({ where: { id: p.id }, data: { failureNote: note } });
      await notify({ userId: p.userId, type: "GROUP_BUY", title: "Group buy order not created", body: `${note} You were not charged.`, link: `/group-buys/${gb.id}` });
    }
  }
  await notify({ userId: gb.store.ownerId, type: "GROUP_BUY", title: "Group buy succeeded", body: `"${gb.title}" closed with ${gb.participants.length} buyers. Orders are ready to process.`, link: "/seller/orders?tab=to_process" });
  return "SUCCEEDED" as const;
}

export async function resolveExpiredGroupBuys() {
  const due = await db.groupBuy.findMany({ where: { status: "OPEN", deadline: { lte: new Date() } }, select: { id: true }, take: 100 });
  const results = [];
  for (const g of due) results.push({ id: g.id, result: await resolveGroupBuy(g.id) });
  return { resolved: results.length, results };
}
