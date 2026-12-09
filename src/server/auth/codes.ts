import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";

/**
 * One-time codes for account recovery and phone verification.
 * - PASSWORD_RESET: long random token sent as an email link (30 min).
 * - PHONE_VERIFY / PHONE_LOGIN: 6-digit SMS code (10 min, 5 wrong tries).
 * Only a SHA-256 hash is stored. Issuing a new code voids the previous one.
 */
export type CodePurpose = "PASSWORD_RESET" | "PHONE_VERIFY" | "PHONE_LOGIN";

const TTL_MIN: Record<CodePurpose, number> = { PASSWORD_RESET: 30, PHONE_VERIFY: 10, PHONE_LOGIN: 10 };
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_SEC = 60;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
/** OTPs are short, so bind the hash to purpose + target. */
const otpHash = (purpose: CodePurpose, target: string, code: string) => sha256(`${purpose}:${target}:${code}`);

/** "+639171234567" / "0917 123 4567" → "09171234567" (the stored format). */
export function toLocalPhone(phone: string) {
  const p = phone.replace(/[\s-]/g, "");
  return p.startsWith("+63") ? "0" + p.slice(3) : p;
}

export const maskPhone = (p: string) => `${p.slice(0, 4)}***${p.slice(-4)}`;

async function guardCooldown(purpose: CodePurpose, target: string) {
  const last = await db.verificationCode.findFirst({ where: { purpose, target }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  if (last) {
    const wait = RESEND_COOLDOWN_SEC - Math.floor((Date.now() - last.createdAt.getTime()) / 1000);
    if (wait > 0) throw new AppError(`Please wait ${wait}s before requesting another code.`, "RATE_LIMITED");
  }
}

async function store(purpose: CodePurpose, target: string, codeHash: string, userId: string | null) {
  await db.$transaction([
    db.verificationCode.updateMany({ where: { purpose, target, consumedAt: null }, data: { consumedAt: new Date() } }),
    db.verificationCode.create({ data: { purpose, target, codeHash, userId, expiresAt: new Date(Date.now() + TTL_MIN[purpose] * 60_000) } }),
  ]);
}

export async function issueOtp(purpose: Exclude<CodePurpose, "PASSWORD_RESET">, target: string, userId: string | null) {
  await guardCooldown(purpose, target);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await store(purpose, target, otpHash(purpose, target, code), userId);
  return code;
}

export async function issueResetToken(email: string, userId: string) {
  await guardCooldown("PASSWORD_RESET", email);
  const token = randomBytes(32).toString("base64url");
  await store("PASSWORD_RESET", email, sha256(token), userId);
  return token;
}

/** Checks an SMS code. Wrong codes count toward the attempt limit; success consumes the code. */
export async function verifyOtp(purpose: Exclude<CodePurpose, "PASSWORD_RESET">, target: string, code: string) {
  const rec = await db.verificationCode.findFirst({
    where: { purpose, target, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  const bad = (msg: string) => new AppError(msg, "VALIDATION", { code: [msg] });
  if (!rec) throw bad("This code has expired. Request a new one.");
  if (rec.attempts >= MAX_ATTEMPTS) throw bad("Too many wrong tries. Request a new code.");

  const a = Buffer.from(otpHash(purpose, target, code.trim()));
  const b = Buffer.from(rec.codeHash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await db.verificationCode.update({ where: { id: rec.id }, data: { attempts: { increment: 1 } } });
    const left = MAX_ATTEMPTS - rec.attempts - 1;
    throw bad(left > 0 ? `Incorrect code. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Request a new code.");
  }
  // Atomic consume: a code can only be used once even under concurrent submits.
  const { count } = await db.verificationCode.updateMany({ where: { id: rec.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (count !== 1) throw bad("This code was already used. Request a new one.");
  return rec;
}

/** Looks up a live reset token without using it (for rendering the reset page). */
export async function peekResetToken(token: string) {
  if (!token || token.length > 100) return null;
  return db.verificationCode.findFirst({
    where: { purpose: "PASSWORD_RESET", codeHash: sha256(token), consumedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, userId: true, target: true },
  });
}

export async function consumeResetToken(token: string) {
  const rec = await peekResetToken(token);
  if (!rec?.userId) throw new AppError("This reset link is invalid or has expired. Request a new one.", "VALIDATION");
  const { count } = await db.verificationCode.updateMany({ where: { id: rec.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (count !== 1) throw new AppError("This reset link was already used.", "VALIDATION");
  return { userId: rec.userId, email: rec.target };
}
