import type { OrderStatus } from "@/generated/prisma/enums";

export type OrderActor = "BUYER" | "SELLER" | "RIDER" | "ADMIN" | "SYSTEM";

type Rule = { to: OrderStatus; by: OrderActor[] };

/** Allowed order transitions and who may trigger them. Pure — unit-tested. */
export const ORDER_TRANSITIONS: Record<OrderStatus, Rule[]> = {
  PENDING_PAYMENT: [
    { to: "TO_PROCESS", by: ["SYSTEM"] }, // payment confirmed
    { to: "CANCELLED", by: ["BUYER", "SYSTEM", "ADMIN"] },
  ],
  TO_PROCESS: [
    { to: "READY_TO_SHIP", by: ["SELLER"] },
    { to: "CANCELLED", by: ["BUYER", "SELLER", "ADMIN"] },
  ],
  READY_TO_SHIP: [
    { to: "SHIPPED", by: ["SELLER", "RIDER", "SYSTEM"] },
    { to: "CANCELLED", by: ["SELLER", "ADMIN"] },
  ],
  SHIPPED: [
    { to: "DELIVERED", by: ["RIDER", "SYSTEM", "ADMIN"] },
    { to: "FAILED_DELIVERY", by: ["RIDER", "SYSTEM"] },
  ],
  FAILED_DELIVERY: [
    { to: "SHIPPED", by: ["SELLER", "SYSTEM", "ADMIN"] }, // reattempt
    { to: "CANCELLED", by: ["SELLER", "ADMIN", "SYSTEM"] },
  ],
  DELIVERED: [
    { to: "COMPLETED", by: ["BUYER", "SYSTEM", "ADMIN"] },
    { to: "RETURN_REQUESTED", by: ["BUYER"] },
  ],
  RETURN_REQUESTED: [
    { to: "RETURNED", by: ["SELLER", "ADMIN"] },
    { to: "COMPLETED", by: ["SELLER", "ADMIN", "SYSTEM"] }, // rejected & dispute closed
    { to: "REFUNDED", by: ["ADMIN"] }, // refund without return
  ],
  RETURNED: [{ to: "REFUNDED", by: ["SYSTEM", "ADMIN", "SELLER"] }],
  COMPLETED: [],
  CANCELLED: [],
  REFUNDED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus, actor: OrderActor) {
  if (actor === "ADMIN" && from !== to) {
    // admins may use any defined edge
    return ORDER_TRANSITIONS[from].some((r) => r.to === to);
  }
  return ORDER_TRANSITIONS[from].some((r) => r.to === to && r.by.includes(actor));
}

export function assertTransition(from: OrderStatus, to: OrderStatus, actor: OrderActor) {
  if (!canTransition(from, to, actor)) {
    throw new Error(`Illegal order transition ${from} → ${to} by ${actor}`);
  }
}

/** Statuses whose stock reservation must be released if the order is cancelled. */
export const STOCK_HELD_STATUSES: OrderStatus[] = ["PENDING_PAYMENT", "TO_PROCESS", "READY_TO_SHIP", "FAILED_DELIVERY"];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "To pay",
  TO_PROCESS: "To process",
  READY_TO_SHIP: "Ready to ship",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  FAILED_DELIVERY: "Delivery failed",
  RETURN_REQUESTED: "Return requested",
  RETURNED: "Returned",
  REFUNDED: "Refunded",
};

export const RETURN_WINDOW_DAYS = 7;
export const AUTO_COMPLETE_DAYS = 7;
