import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { courierStatusUpdate } from "@/server/shipping/service";
import { AppError } from "@/server/errors";

/**
 * Tracking updates pushed by courier partners or a shipping aggregator.
 *
 *   POST /api/webhooks/couriers/JNT
 *   X-Palengke-Timestamp: <unix seconds>
 *   X-Palengke-Signature: hex(HMAC-SHA256(COURIER_WEBHOOK_SECRET, `${timestamp}.${rawBody}`))
 *   { "trackingNumber": "...", "status": "IN_TRANSIT", "description": "Arrived at Cebu hub", "location": "Cebu" }
 *
 * Idempotent: repeated or older updates are acknowledged and ignored.
 */
const body = z.object({
  trackingNumber: z.string().trim().min(4).max(60),
  status: z.enum(["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED", "FAILED", "RETURNING", "RETURNED"]),
  description: z.string().trim().max(300).optional(),
  location: z.string().trim().max(120).optional(),
});

const DEFAULT_TEXT: Record<z.infer<typeof body>["status"], string> = {
  PICKED_UP: "Picked up by courier",
  IN_TRANSIT: "In transit",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  FAILED: "Delivery attempt failed",
  RETURNING: "Returning to seller",
  RETURNED: "Returned to seller",
};

function verify(raw: string, headers: Headers) {
  const secret = process.env.COURIER_WEBHOOK_SECRET;
  if (!secret) throw new Error("Missing COURIER_WEBHOOK_SECRET");
  const ts = headers.get("x-palengke-timestamp") ?? "";
  const sig = headers.get("x-palengke-signature") ?? "";
  if (!/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) throw new Error("Stale or missing timestamp");
  const expected = createHmac("sha256", secret).update(`${ts}.${raw}`).digest("hex");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Error("Bad signature");
}

export async function POST(req: Request, ctx: RouteContext<"/api/webhooks/couriers/[code]">) {
  const { code } = await ctx.params;
  const raw = await req.text();
  if (raw.length > 64 * 1024) return new Response("Payload too large", { status: 413 });
  try {
    verify(raw, req.headers);
  } catch (e) {
    console.error(`[webhook:courier:${code}]`, (e as Error).message);
    return new Response("Invalid signature", { status: 401 });
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const parsed = body.safeParse(json);
  if (!parsed.success) return Response.json({ error: "Invalid payload", issues: parsed.error.issues.map((i) => i.path.join(".")) }, { status: 400 });
  const v = parsed.data;
  try {
    const changed = await courierStatusUpdate(v.trackingNumber, v.status, v.description || DEFAULT_TEXT[v.status], { courierCode: code.toUpperCase(), location: v.location });
    return Response.json({ ok: true, changed });
  } catch (e) {
    if (e instanceof AppError) return Response.json({ error: e.message }, { status: e.code === "NOT_FOUND" ? 404 : 409 });
    console.error(`[webhook:courier:${code}]`, e);
    return new Response("Error", { status: 500 });
  }
}
