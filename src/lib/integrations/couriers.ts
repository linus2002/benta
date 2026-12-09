import "server-only";
import { randomBytes } from "node:crypto";

/**
 * Courier integration layer. INHOUSE deliveries use Palengke delivery partners.
 * Third-party PH couriers (J&T, LBC, Ninja Van, Flash) implement `book()` once API
 * credentials are configured; until then the seller enters the courier's tracking
 * number manually ("manual booking"), which keeps the workflow fully functional.
 */
export interface CourierAdapter {
  code: string;
  /** Book a pickup with the courier. Return null when the API isn't configured (manual mode). */
  book(input: { orderNumber: string; weightGrams: number; pickup: unknown; dropoff: unknown; codAmount: number | null }): Promise<{ trackingNumber: string } | null>;
}

const manual = (code: string): CourierAdapter => ({
  code,
  async book() {
    // e.g. if (process.env.JNT_API_KEY) { ... call J&T Express Open API ... }
    return null;
  },
});

export const courierAdapters: Record<string, CourierAdapter> = {
  INHOUSE: {
    code: "INHOUSE",
    async book() {
      return { trackingNumber: "PLKX" + randomBytes(5).toString("hex").toUpperCase() };
    },
  },
  JNT: manual("JNT"),
  LBC: manual("LBC"),
  NINJAVAN: manual("NINJAVAN"),
  FLASH: manual("FLASH"),
};
