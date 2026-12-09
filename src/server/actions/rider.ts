"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { action, AppError, parse } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { pesoInput } from "@/lib/validation";
import * as shipping from "@/server/shipping/service";
import * as rider from "@/server/rider/service";
import { requireUser } from "@/server/auth/guards";
import { db } from "@/server/db";

const id = z.string().min(1).max(64);
/** Action guard. */
async function requireRider() {
  const user = await requireUser();
  const profile = user.roles.includes("RIDER") ? await db.riderProfile.findUnique({ where: { userId: user.id } }) : null;
  if (!profile?.isApproved) throw new AppError("Your rider account isn't active.", "FORBIDDEN");
  return { user, profile };
}

const coords = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional();

export async function setOnlineAction(online: boolean, at?: { lat: number; lng: number }) {
  return action(async () => {
    const { user } = await requireRider();
    await rider.setRiderOnline(user.id, z.boolean().parse(online), coords.parse(at));
    revalidatePath("/rider", "layout");
  }, online ? "You're online — new deliveries will be offered to you" : "You're offline");
}

export async function respondOfferAction(assignmentId: string, accept: boolean, reason?: string) {
  return action(async () => {
    const { user } = await requireRider();
    await shipping.respondToAssignment(user.id, id.parse(assignmentId), accept, z.string().trim().max(200).optional().parse(reason));
    revalidatePath("/rider", "layout");
  }, accept ? "Delivery accepted — head to the pickup point" : "Offer declined");
}

export async function riderStatusAction(assignmentId: string, status: shipping.RiderUpdate, opts: { note?: string; lat?: number; lng?: number } = {}) {
  return action(async () => {
    const { user } = await requireRider();
    const v = z.object({ status: z.enum(["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "FAILED"]), note: z.string().trim().max(200).optional(), lat: z.number().optional(), lng: z.number().optional() }).parse({ status, ...opts });
    if (v.status === "FAILED" && !v.note) throw new AppError("Say why the delivery failed.", "VALIDATION", { note: ["Required"] });
    await shipping.riderUpdateStatus(user.id, id.parse(assignmentId), v.status, v);
    if (v.lat != null && v.lng != null) await rider.updateRiderLocation(user.id, { lat: v.lat, lng: v.lng });
    revalidatePath("/rider", "layout");
  }, "Status updated");
}

export async function completeDeliveryAction(_: unknown, fd: FormData) {
  return action(async () => {
    const { user } = await requireRider();
    const v = parse(z.object({
      assignmentId: id,
      photo: z.array(z.string().max(500)).min(1, "Take a photo of the parcel at the drop-off").max(1),
      recipientName: z.string().trim().min(2, "Who received the parcel?").max(80),
      notes: z.string().trim().max(300).optional(),
      lat: z.coerce.number().optional(),
      lng: z.coerce.number().optional(),
    }), fd);
    await shipping.riderCompleteDelivery(user.id, v.assignmentId, { photoUrl: v.photo[0], recipientName: v.recipientName, notes: v.notes || undefined, lat: Number.isFinite(v.lat) ? v.lat : undefined, lng: Number.isFinite(v.lng) ? v.lng : undefined });
    revalidatePath("/rider", "layout");
  }, "Delivery completed — earning credited");
}

export async function requestRiderPayoutAction(_: unknown, fd: FormData) {
  return action(async () => {
    const { user } = await requireRider();
    await rateLimit("payout", user.id, 5, 3600);
    const v = parse(z.object({
      amount: pesoInput,
      method: z.enum(["GCASH", "MAYA", "BANK"]),
      accountName: z.string().trim().min(3, "Account name required").max(80),
      accountNumber: z.string().trim().min(6, "Account number required").max(40).regex(/^[0-9 -]+$/, "Digits only"),
      bankName: z.string().trim().max(60).optional(),
    }), fd);
    await rider.requestRiderPayout(user.id, v);
    revalidatePath("/rider/earnings");
  }, "Payout requested");
}
