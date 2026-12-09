import { describe, expect, it } from "vitest";
import { ORDER_TRANSITIONS, canTransition } from "@/server/orders/state";

describe("order state machine", () => {
  it("payment is confirmed by the system (admins may override any defined edge)", () => {
    expect(canTransition("PENDING_PAYMENT", "TO_PROCESS", "SYSTEM")).toBe(true);
    expect(canTransition("PENDING_PAYMENT", "TO_PROCESS", "BUYER")).toBe(false);
    expect(canTransition("PENDING_PAYMENT", "TO_PROCESS", "SELLER")).toBe(false);
    expect(canTransition("PENDING_PAYMENT", "TO_PROCESS", "ADMIN")).toBe(true);
  });
  it("nobody, not even admins, can use an undefined edge", () => {
    expect(canTransition("COMPLETED", "REFUNDED", "ADMIN")).toBe(false);
    expect(canTransition("CANCELLED", "TO_PROCESS", "ADMIN")).toBe(false);
  });
  it("buyers can cancel before shipping but not after", () => {
    expect(canTransition("TO_PROCESS", "CANCELLED", "BUYER")).toBe(true);
    expect(canTransition("READY_TO_SHIP", "CANCELLED", "BUYER")).toBe(false);
    expect(canTransition("SHIPPED", "CANCELLED", "BUYER")).toBe(false);
  });
  it("riders deliver; sellers cannot mark delivered", () => {
    expect(canTransition("SHIPPED", "DELIVERED", "RIDER")).toBe(true);
    expect(canTransition("SHIPPED", "DELIVERED", "SELLER")).toBe(false);
  });
  it("returns flow ends refunded", () => {
    expect(canTransition("DELIVERED", "RETURN_REQUESTED", "BUYER")).toBe(true);
    expect(canTransition("RETURN_REQUESTED", "RETURNED", "SELLER")).toBe(true);
    expect(canTransition("RETURNED", "REFUNDED", "SELLER")).toBe(true);
    expect(canTransition("RETURN_REQUESTED", "REFUNDED", "SELLER")).toBe(false);
    expect(canTransition("RETURN_REQUESTED", "REFUNDED", "ADMIN")).toBe(true);
  });
  it("terminal states have no exits", () => {
    for (const s of ["COMPLETED", "CANCELLED", "REFUNDED"] as const) expect(ORDER_TRANSITIONS[s]).toEqual([]);
  });
  it("every transition target is a known state", () => {
    const states = new Set(Object.keys(ORDER_TRANSITIONS));
    for (const rules of Object.values(ORDER_TRANSITIONS)) for (const r of rules) expect(states.has(r.to)).toBe(true);
  });
});
