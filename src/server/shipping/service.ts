import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { transition } from "@/server/orders/core";
import { notify } from "@/server/notifications/service";
import { courierAdapters, courierAutoBooks, type Party } from "@/lib/integrations/couriers";
import type { AddressSnapshot } from "@/server/rider/service";
import { riderFee } from "./rates";
import type { ShipmentStatus } from "@/generated/prisma/enums";

const SHIPMENT_LABEL: Record<ShipmentStatus, string> = {
  PENDING: "Preparing shipment",
  AWAITING_PICKUP: "Waiting for courier pickup",
  PICKED_UP: "Parcel picked up",
  IN_TRANSIT: "In transit",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  FAILED: "Delivery attempt failed",
  RETURNING: "Returning to seller",
  RETURNED: "Returned to seller",
};
export const shipmentLabel = (s: ShipmentStatus) => SHIPMENT_LABEL[s];

/**
 * Seller "Arrange shipment": order TO_PROCESS → READY_TO_SHIP, create Shipment,
 * book courier (or require manual tracking no.), offer to nearby riders for INHOUSE.
 */
export async function arrangeShipment(storeId: string, actorId: string, orderId: string, manualTracking?: string) {
  const order = await db.order.findFirst({
    where: { id: orderId, storeId },
    include: {
      checkout: { select: { shippingAddress: true, paymentMethod: true } },
      store: { include: { owner: { select: { phone: true } } } },
      items: { include: { product: { select: { weightGrams: true } } } },
    },
  });
  if (!order) throw new AppError("Order not found.", "NOT_FOUND");
  if (order.status !== "TO_PROCESS") throw new AppError(`Order ${order.number} isn't waiting to be shipped.`, "CONFLICT");

  const weightGrams = order.items.reduce((a, i) => a + i.product.weightGrams * i.quantity, 0);
  const adapter = courierAdapters[order.courierCode] ?? courierAdapters.INHOUSE;
  const st = order.store;
  const pickup: Party = { name: st.name, phone: st.owner.phone, address: st.businessAddress ?? "", city: st.city, province: st.province, lat: st.lat, lng: st.lng };
  const to = (order.checkout.shippingAddress ?? {}) as AddressSnapshot;
  const dropoff: Party = {
    name: to.recipient ?? "", phone: to.phone ?? null,
    address: [to.line1, to.line2, to.barangay].filter(Boolean).join(", "), city: to.city ?? null, province: to.province ?? null,
    lat: to.lat ?? null, lng: to.lng ?? null,
  };
  const codAmount = order.checkout.paymentMethod === "COD" ? order.total : null;
  const itemSummary = order.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ").slice(0, 200);

  const booked = manualTracking?.trim() ? null : await adapter.book({ orderNumber: order.number, weightGrams, pickup, dropoff, codAmount, itemSummary });
  const trackingNumber = booked?.trackingNumber ?? manualTracking?.trim();
  if (!trackingNumber) throw new AppError(`Enter the ${order.courierCode} tracking number to continue.`, "VALIDATION", { tracking: ["Tracking number required"] });
  const dupe = await db.shipment.findUnique({ where: { trackingNumber }, select: { id: true } });
  if (dupe) throw new AppError("That tracking number is already used by another order.", "CONFLICT", { tracking: ["Already used"] });
  const courierName = order.courierCode === "INHOUSE" ? "a Palengke rider" : order.courierCode;

  await db.$transaction(async (tx) => {
    await transition(tx, orderId, "READY_TO_SHIP", "SELLER", { actorId, expectFrom: ["TO_PROCESS"] });
    const eta = new Date(Date.now() + (order.shippingOption === "SAME_DAY" ? 0.5 : order.shippingOption === "EXPRESS" ? 2 : 5) * 86400_000);
    const shipment = await tx.shipment.create({
      data: {
        orderId, courierCode: order.courierCode, trackingNumber, status: "AWAITING_PICKUP",
        pickupAddress: pickup, dropoffAddress: order.checkout.shippingAddress ?? {}, weightGrams, fee: order.shippingFee, estimatedDelivery: eta,
        externalRef: booked?.externalRef ?? null, labelUrl: booked?.labelUrl ?? null,
        autoBooked: !!booked && order.courierCode !== "INHOUSE",
        events: { create: { status: "AWAITING_PICKUP", description: `Seller packed the order. ${booked?.sandbox ? "Sandbox courier booked. " : ""}Waiting for ${courierName} pickup.`, location: st.city } },
      },
    });
    if (order.courierCode === "INHOUSE") {
      // Offer to approved, online riders serving the store's city (fallback: all approved riders).
      let riders = await tx.riderProfile.findMany({ where: { isApproved: true, isOnline: true, serviceArea: { equals: st.city ?? "", mode: "insensitive" } }, take: 10 });
      if (riders.length === 0) riders = await tx.riderProfile.findMany({ where: { isApproved: true }, take: 10 });
      for (const r of riders) {
        await tx.deliveryAssignment.create({ data: { shipmentId: shipment.id, riderId: r.userId, fee: riderFee(order.shippingFee) } });
        await notify({ userId: r.userId, type: "DELIVERY", title: "New delivery available", body: `Pickup at ${st.name}, ${st.city ?? ""}. Earn ₱${(riderFee(order.shippingFee) / 100).toFixed(0)}.`, link: "/rider" }, tx);
      }
    }
    await notify({ userId: order.buyerId, type: "SHIPPING", title: "Your order is packed", body: `Order ${order.number} is ready and waiting for courier pickup. Tracking: ${trackingNumber}`, link: `/account/orders/${orderId}` }, tx);
  });
  return { trackingNumber };
}

/** Bulk "Arrange shipment" for one-click couriers. Each order succeeds or fails on its own. */
export async function arrangeShipments(storeId: string, actorId: string, orderIds: string[]) {
  const results: { orderId: string; ok: boolean; message: string }[] = [];
  for (const orderId of orderIds.slice(0, 50)) {
    const o = await db.order.findFirst({ where: { id: orderId, storeId }, select: { number: true, courierCode: true } });
    if (!o) {
      results.push({ orderId, ok: false, message: "Order not found" });
      continue;
    }
    if (!courierAutoBooks(o.courierCode)) {
      results.push({ orderId, ok: false, message: `${o.number}: ${o.courierCode} needs a tracking number, so arrange it on the order page` });
      continue;
    }
    try {
      const r = await arrangeShipment(storeId, actorId, orderId);
      results.push({ orderId, ok: true, message: `${o.number}: ${r.trackingNumber}` });
    } catch (e) {
      results.push({ orderId, ok: false, message: `${o.number}: ${e instanceof AppError ? e.message : "booking failed"}` });
      if (!(e instanceof AppError)) console.error("[shipping:bulk]", orderId, e);
    }
  }
  return results;
}

/** Seller hands parcel to a 3rd-party courier (non-INHOUSE). */
export async function markHandedToCourier(storeId: string, actorId: string, orderId: string) {
  await db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id: orderId, storeId }, include: { shipment: true } });
    if (!order?.shipment) throw new AppError("Shipment not found.", "NOT_FOUND");
    if (order.courierCode === "INHOUSE") throw new AppError("In-house deliveries are picked up by a rider.", "CONFLICT");
    await addShipmentEvent(order.shipment.id, "PICKED_UP", `Handed over to ${order.courierCode}`, null, tx);
    await transition(tx, orderId, "SHIPPED", "SELLER", { actorId });
    await notify({ userId: order.buyerId, type: "SHIPPING", title: "Order shipped", body: `Order ${order.number} is on its way via ${order.courierCode}. Tracking: ${order.shipment.trackingNumber}`, link: `/account/orders/${orderId}` }, tx);
  });
}

type TxLike = Parameters<Parameters<typeof db.$transaction>[0]>[0];
async function addShipmentEvent(shipmentId: string, status: ShipmentStatus, description: string, loc: { lat?: number; lng?: number; location?: string } | null, tx: TxLike) {
  await tx.shipment.update({ where: { id: shipmentId }, data: { status } });
  await tx.shipmentEvent.create({ data: { shipmentId, status, description, location: loc?.location, lat: loc?.lat, lng: loc?.lng } });
}

// ── Rider operations ───────────────────────────────────────────────

export async function riderAssignments(riderId: string, tab: "offers" | "active" | "history") {
  const status = tab === "offers" ? ["OFFERED"] : tab === "active" ? ["ACCEPTED"] : ["COMPLETED", "REJECTED", "CANCELLED"];
  return db.deliveryAssignment.findMany({
    where: {
      riderId,
      status: { in: status as never },
      ...(tab === "offers" ? { shipment: { status: "AWAITING_PICKUP", assignments: { none: { status: "ACCEPTED" } } } } : {}),
    },
    orderBy: { offeredAt: "desc" },
    take: 50,
    include: {
      shipment: {
        include: {
          order: { select: { id: true, number: true, total: true, checkout: { select: { paymentMethod: true } }, store: { select: { name: true, city: true } }, _count: { select: { items: true } } } },
          events: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      },
    },
  });
}

export async function respondToAssignment(riderId: string, assignmentId: string, accept: boolean, reason?: string) {
  await db.$transaction(async (tx) => {
    const a = await tx.deliveryAssignment.findFirst({ where: { id: assignmentId, riderId }, include: { shipment: { include: { order: { select: { id: true, number: true, buyerId: true, store: { select: { ownerId: true } } } } } } } });
    if (!a || a.status !== "OFFERED") throw new AppError("This offer is no longer available.", "CONFLICT");
    if (!accept) {
      await tx.deliveryAssignment.update({ where: { id: a.id }, data: { status: "REJECTED", rejectReason: reason, respondedAt: new Date() } });
      return;
    }
    // First rider to accept wins; others' offers are withdrawn.
    const taken = await tx.deliveryAssignment.count({ where: { shipmentId: a.shipmentId, status: { in: ["ACCEPTED", "COMPLETED"] } } });
    if (taken > 0) throw new AppError("Another rider already accepted this delivery.", "CONFLICT");
    await tx.deliveryAssignment.update({ where: { id: a.id }, data: { status: "ACCEPTED", respondedAt: new Date() } });
    await tx.deliveryAssignment.updateMany({ where: { shipmentId: a.shipmentId, id: { not: a.id }, status: "OFFERED" }, data: { status: "CANCELLED" } });
    await notify({ userId: a.shipment.order.store.ownerId, type: "DELIVERY", title: "Rider assigned", body: `A rider accepted order ${a.shipment.order.number} and is heading to your store.`, link: `/seller/orders/${a.shipment.order.id}` }, tx);
  });
}

export type RiderUpdate = "PICKED_UP" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "FAILED";

export async function riderUpdateStatus(riderId: string, assignmentId: string, status: RiderUpdate, opts: { note?: string; lat?: number; lng?: number }) {
  await db.$transaction(async (tx) => {
    const a = await tx.deliveryAssignment.findFirst({ where: { id: assignmentId, riderId, status: "ACCEPTED" }, include: { shipment: { include: { order: true } } } });
    if (!a) throw new AppError("Active delivery not found.", "NOT_FOUND");
    const s = a.shipment;
    const order = s.order;
    const allowed: Record<string, ShipmentStatus[]> = {
      PICKED_UP: ["AWAITING_PICKUP", "FAILED"],
      IN_TRANSIT: ["PICKED_UP"],
      OUT_FOR_DELIVERY: ["PICKED_UP", "IN_TRANSIT", "FAILED"],
      FAILED: ["OUT_FOR_DELIVERY", "IN_TRANSIT", "PICKED_UP"],
    };
    if (!allowed[status].includes(s.status)) throw new AppError(`Can't mark "${SHIPMENT_LABEL[status as ShipmentStatus]}" from "${SHIPMENT_LABEL[s.status]}".`, "CONFLICT");

    const desc = status === "FAILED" ? `Delivery attempt failed${opts.note ? ": " + opts.note : ""}` : SHIPMENT_LABEL[status as ShipmentStatus];
    await addShipmentEvent(s.id, status, desc, { lat: opts.lat, lng: opts.lng }, tx);

    if (status === "PICKED_UP" && order.status === "READY_TO_SHIP") {
      await transition(tx, order.id, "SHIPPED", "RIDER", { actorId: riderId });
      await notify({ userId: order.buyerId, type: "SHIPPING", title: "Order shipped", body: `Order ${order.number} was picked up by your rider.`, link: `/account/orders/${order.id}` }, tx);
    }
    if (status === "PICKED_UP" && order.status === "FAILED_DELIVERY") {
      await transition(tx, order.id, "SHIPPED", "SYSTEM", { actorId: riderId, note: "Re-attempt" });
    }
    if (status === "OUT_FOR_DELIVERY") {
      await notify({ userId: order.buyerId, type: "DELIVERY", title: "Out for delivery 🛵", body: `Your rider is on the way with order ${order.number}.`, link: `/account/orders/${order.id}`, sms: true }, tx);
    }
    if (status === "FAILED") {
      const attempts = s.attempts + 1;
      await tx.shipment.update({ where: { id: s.id }, data: { attempts, failureReason: opts.note } });
      if (order.status === "SHIPPED") await transition(tx, order.id, "FAILED_DELIVERY", "RIDER", { actorId: riderId, note: opts.note });
      await notify({ userId: order.buyerId, type: "DELIVERY", title: "Delivery attempt failed", body: `We couldn't deliver ${order.number}${opts.note ? ": " + opts.note : ""}. ${attempts >= 3 ? "The parcel will be returned to the seller." : "We'll try again."}`, link: `/account/orders/${order.id}`, sms: true }, tx);
      const store = await tx.store.findUniqueOrThrow({ where: { id: order.storeId }, select: { ownerId: true } });
      await notify({ userId: store.ownerId, type: "DELIVERY", title: "Delivery failed", body: `Attempt ${attempts} for ${order.number} failed.`, link: `/seller/orders/${order.id}` }, tx);
    }
  });
}

/** Proof of delivery → shipment DELIVERED, order DELIVERED, rider earning credited. */
export async function riderCompleteDelivery(riderId: string, assignmentId: string, pod: { photoUrl: string; recipientName: string; notes?: string; lat?: number; lng?: number }) {
  await db.$transaction(async (tx) => {
    const a = await tx.deliveryAssignment.findFirst({ where: { id: assignmentId, riderId, status: "ACCEPTED" }, include: { shipment: { include: { order: true } } } });
    if (!a) throw new AppError("Active delivery not found.", "NOT_FOUND");
    if (!["OUT_FOR_DELIVERY", "IN_TRANSIT", "PICKED_UP"].includes(a.shipment.status)) throw new AppError("Pick up the parcel first.", "CONFLICT");
    await tx.proofOfDelivery.create({ data: { shipmentId: a.shipmentId, ...pod } });
    await addShipmentEvent(a.shipmentId, "DELIVERED", `Delivered to ${pod.recipientName}`, { lat: pod.lat, lng: pod.lng }, tx);
    await tx.deliveryAssignment.update({ where: { id: a.id }, data: { status: "COMPLETED", completedAt: new Date() } });
    await transition(tx, a.shipment.orderId, "DELIVERED", "RIDER", { actorId: riderId });
    await tx.ledgerEntry.create({ data: { riderId, orderId: a.shipment.orderId, type: "DELIVERY_EARNING", amount: a.fee, note: `Delivery ${a.shipment.order.number}` } });
    await notify({ userId: a.shipment.order.buyerId, type: "DELIVERY", title: "Delivered ✅", body: `Order ${a.shipment.order.number} was delivered. Confirm receipt or request a return within 7 days.`, link: `/account/orders/${a.shipment.orderId}`, email: true }, tx);
  });
}

/** Order of shipment stages; courier updates only ever move a parcel forward. */
const STAGE: Record<ShipmentStatus, number> = {
  PENDING: 0, AWAITING_PICKUP: 1, PICKED_UP: 2, IN_TRANSIT: 3, OUT_FOR_DELIVERY: 4, FAILED: 4, DELIVERED: 5, RETURNING: 6, RETURNED: 7,
};

/**
 * Applies a status from a 3rd-party courier (API sync or webhook). Idempotent:
 * repeats and out-of-order (older) updates are ignored. Returns whether it changed anything.
 */
export async function courierStatusUpdate(trackingNumber: string, status: ShipmentStatus, description: string, opts: { courierCode?: string; location?: string } = {}) {
  return db.$transaction(async (tx) => {
    const s = await tx.shipment.findUnique({ where: { trackingNumber }, include: { order: true } });
    if (!s || (opts.courierCode && s.courierCode !== opts.courierCode)) throw new AppError("Unknown tracking number.", "NOT_FOUND");
    if (s.courierCode === "INHOUSE") throw new AppError("In-house deliveries are updated by the rider app.", "CONFLICT");
    const retry = s.status === "FAILED" && (status === "PICKED_UP" || status === "IN_TRANSIT" || status === "OUT_FOR_DELIVERY");
    if (status === s.status || (STAGE[status] < STAGE[s.status] && !retry)) return false;

    await addShipmentEvent(s.id, status, description, { location: opts.location }, tx);
    const order = s.order;
    const link = `/account/orders/${order.id}`;
    if ((status === "PICKED_UP" || status === "IN_TRANSIT" || status === "OUT_FOR_DELIVERY") && (order.status === "READY_TO_SHIP" || order.status === "FAILED_DELIVERY")) {
      await transition(tx, order.id, "SHIPPED", "SYSTEM", { note: order.status === "FAILED_DELIVERY" ? "Re-attempt" : undefined });
      await notify({ userId: order.buyerId, type: "SHIPPING", title: "Order shipped", body: `Order ${order.number} is on its way via ${s.courierCode}. Tracking: ${s.trackingNumber}`, link }, tx);
    }
    if (status === "OUT_FOR_DELIVERY") {
      await notify({ userId: order.buyerId, type: "DELIVERY", title: "Out for delivery 🛵", body: `Order ${order.number} will arrive today.`, link, sms: true }, tx);
    }
    if (status === "DELIVERED") {
      if (order.status === "READY_TO_SHIP") await transition(tx, order.id, "SHIPPED", "SYSTEM");
      if (order.status === "READY_TO_SHIP" || order.status === "SHIPPED") await transition(tx, order.id, "DELIVERED", "SYSTEM");
      await notify({ userId: order.buyerId, type: "DELIVERY", title: "Delivered ✅", body: `Order ${order.number} was delivered. Confirm receipt or request a return within 7 days.`, link, email: true }, tx);
    }
    if (status === "FAILED") {
      await tx.shipment.update({ where: { id: s.id }, data: { attempts: { increment: 1 }, failureReason: description } });
      if (order.status === "SHIPPED") await transition(tx, order.id, "FAILED_DELIVERY", "SYSTEM", { note: description });
      await notify({ userId: order.buyerId, type: "DELIVERY", title: "Delivery attempt failed", body: `${s.courierCode} couldn't deliver ${order.number}: ${description}`, link, sms: true }, tx);
      const store = await tx.store.findUniqueOrThrow({ where: { id: order.storeId }, select: { ownerId: true } });
      await notify({ userId: store.ownerId, type: "DELIVERY", title: "Delivery failed", body: `${order.number}: ${description}`, link: `/seller/orders/${order.id}` }, tx);
    }
    return true;
  });
}

/** Cron: pull the latest status for API/sandbox-booked parcels that are still moving. */
export async function syncCourierShipments() {
  const open = await db.shipment.findMany({
    where: { autoBooked: true, status: { in: ["AWAITING_PICKUP", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"] } },
    orderBy: [{ lastSyncedAt: { sort: "asc", nulls: "first" } }],
    take: 100,
    select: { id: true, trackingNumber: true, externalRef: true, createdAt: true, status: true, courierCode: true },
  });
  let updated = 0;
  for (const sh of open) {
    const adapter = courierAdapters[sh.courierCode];
    try {
      const u = await adapter?.track?.(sh);
      if (u && (await courierStatusUpdate(sh.trackingNumber, u.status, u.description))) updated++;
    } catch (e) {
      console.error("[courier-sync]", sh.trackingNumber, e);
    }
    await db.shipment.update({ where: { id: sh.id }, data: { lastSyncedAt: new Date() } });
  }
  return { checked: open.length, updated };
}

export async function trackByNumber(trackingNumber: string) {
  return db.shipment.findUnique({
    where: { trackingNumber },
    select: { trackingNumber: true, courierCode: true, status: true, estimatedDelivery: true, events: { orderBy: { createdAt: "desc" }, select: { status: true, description: true, location: true, createdAt: true } } },
  });
}

export async function riderEarnings(riderId: string) {
  const [balance, entries, payouts] = await Promise.all([
    db.ledgerEntry.aggregate({ where: { riderId }, _sum: { amount: true } }),
    db.ledgerEntry.findMany({ where: { riderId }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.payout.findMany({ where: { riderId }, orderBy: { requestedAt: "desc" }, take: 20 }),
  ]);
  const since = (d: number) => db.ledgerEntry.aggregate({ where: { riderId, type: "DELIVERY_EARNING", createdAt: { gte: new Date(Date.now() - d * 86400_000) } }, _sum: { amount: true }, _count: true });
  const [today, week] = await Promise.all([since(1), since(7)]);
  return { balance: balance._sum.amount ?? 0, entries, payouts, today: { amount: today._sum.amount ?? 0, count: today._count }, week: { amount: week._sum.amount ?? 0, count: week._count } };
}
