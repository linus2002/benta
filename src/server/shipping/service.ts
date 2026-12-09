import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { transition } from "@/server/orders/core";
import { notify } from "@/server/notifications/service";
import { courierAdapters } from "@/lib/integrations/couriers";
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
    include: { checkout: { select: { shippingAddress: true, paymentMethod: true } }, store: true, items: { include: { product: { select: { weightGrams: true } } } } },
  });
  if (!order) throw new AppError("Order not found.", "NOT_FOUND");
  if (order.status !== "TO_PROCESS") throw new AppError("Only orders to process can be shipped.", "CONFLICT");

  const weightGrams = order.items.reduce((a, i) => a + i.product.weightGrams * i.quantity, 0);
  const adapter = courierAdapters[order.courierCode] ?? courierAdapters.INHOUSE;
  const pickup = { name: order.store.name, address: order.store.businessAddress, city: order.store.city, province: order.store.province, lat: order.store.lat, lng: order.store.lng };
  const booked = await adapter.book({ orderNumber: order.number, weightGrams, pickup, dropoff: order.checkout.shippingAddress, codAmount: order.checkout.paymentMethod === "COD" ? order.total : null });
  const trackingNumber = booked?.trackingNumber ?? manualTracking?.trim();
  if (!trackingNumber) throw new AppError(`Enter the ${order.courierCode} tracking number to continue.`, "VALIDATION", { tracking: ["Tracking number required"] });

  await db.$transaction(async (tx) => {
    await transition(tx, orderId, "READY_TO_SHIP", "SELLER", { actorId, expectFrom: ["TO_PROCESS"] });
    const eta = new Date(Date.now() + (order.shippingOption === "SAME_DAY" ? 0.5 : order.shippingOption === "EXPRESS" ? 2 : 5) * 86400_000);
    const shipment = await tx.shipment.create({
      data: {
        orderId, courierCode: order.courierCode, trackingNumber, status: "AWAITING_PICKUP",
        pickupAddress: pickup, dropoffAddress: order.checkout.shippingAddress ?? {}, weightGrams, fee: order.shippingFee, estimatedDelivery: eta,
        events: { create: { status: "AWAITING_PICKUP", description: `Seller packed the order. Waiting for ${order.courierCode === "INHOUSE" ? "a Palengke rider" : order.courierCode} pickup.`, location: order.store.city } },
      },
    });
    if (order.courierCode === "INHOUSE") {
      // Offer to approved, online riders serving the store's city (fallback: all approved riders).
      let riders = await tx.riderProfile.findMany({ where: { isApproved: true, isOnline: true, serviceArea: { equals: order.store.city ?? "", mode: "insensitive" } }, take: 10 });
      if (riders.length === 0) riders = await tx.riderProfile.findMany({ where: { isApproved: true }, take: 10 });
      for (const r of riders) {
        await tx.deliveryAssignment.create({ data: { shipmentId: shipment.id, riderId: r.userId, fee: riderFee(order.shippingFee) } });
        await notify({ userId: r.userId, type: "DELIVERY", title: "New delivery available", body: `Pickup at ${order.store.name}, ${order.store.city ?? ""}. Earn ₱${(riderFee(order.shippingFee) / 100).toFixed(0)}.`, link: "/rider" }, tx);
      }
    }
    await notify({ userId: order.buyerId, type: "SHIPPING", title: "Your order is packed", body: `Order ${order.number} is ready and waiting for courier pickup. Tracking: ${trackingNumber}`, link: `/account/orders/${orderId}` }, tx);
  });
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

/** Courier webhook/manual tracking updates for 3rd-party couriers. */
export async function courierStatusUpdate(trackingNumber: string, status: ShipmentStatus, description: string) {
  await db.$transaction(async (tx) => {
    const s = await tx.shipment.findUnique({ where: { trackingNumber }, include: { order: true } });
    if (!s) throw new AppError("Unknown tracking number.", "NOT_FOUND");
    await addShipmentEvent(s.id, status, description, null, tx);
    if (status === "DELIVERED" && s.order.status === "SHIPPED") await transition(tx, s.orderId, "DELIVERED", "SYSTEM");
    if (status === "FAILED" && s.order.status === "SHIPPED") await transition(tx, s.orderId, "FAILED_DELIVERY", "SYSTEM");
  });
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
