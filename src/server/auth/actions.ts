"use server";

import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { action, AppError, parse, type ActionResult } from "@/server/errors";
import { loginSchema, registerSchema, passwordSchema, emailSchema, phPhoneSchema } from "@/lib/validation";
import { consumeResetToken, issueOtp, issueResetToken, maskPhone, verifyOtp } from "./codes";
import { devPreviewAllowed, sendEmail, sendSms } from "@/lib/integrations/messaging";
import { createSession, destroySession, destroyAllSessions, hashPassword, verifyPassword } from "./session";
import { requireUser } from "./guards";
import { rateLimit } from "@/server/rate-limit";
import { notify } from "@/server/notifications/service";
import { z } from "zod";

let dummyHash: Promise<string> | undefined;

/** Where to send someone after signing in: `next` if safe, else their role's home. */
function landingFor(roles: string[], next: unknown) {
  const dest = safeNext(next);
  if (dest !== "/") return dest;
  if (roles.includes("ADMIN")) return "/admin";
  if (roles.includes("RIDER")) return "/rider";
  if (roles.includes("SELLER")) return "/seller";
  return "/";
}

function safeNext(next: unknown) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function registerAction(_: unknown, fd: FormData): Promise<ActionResult<{ redirectTo: string }>> {
  const res = await action(async () => {
    await rateLimit("register", null, 10, 3600);
    const input = parse(registerSchema, fd);
    const exists = await db.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (exists) throw new AppError("An account with this email already exists.", "CONFLICT", { email: ["Email already registered"] });

    const referrer = input.referralCode
      ? await db.user.findUnique({ where: { referralCode: input.referralCode }, select: { id: true } })
      : null;

    const user = await db.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash: await hashPassword(input.password),
        roles: ["BUYER"],
        referredById: referrer?.id,
        profile: { create: {} },
        cart: { create: {} },
        wishlists: { create: { name: "Favorites" } },
      },
    });
    if (referrer) {
      await notify({ userId: referrer.id, type: "PROMOTION", title: "A friend joined with your referral", body: `${input.name} signed up using your code. You'll get a reward after their first completed order.`, link: "/account/referrals" });
    }
    await createSession(user.id);
    return { redirectTo: safeNext(fd.get("next")) };
  });
  if (res.ok) redirect(res.data.redirectTo);
  return res;
}

export async function loginAction(_: unknown, fd: FormData): Promise<ActionResult<{ redirectTo: string }>> {
  const res = await action(async () => {
    const input = parse(loginSchema, fd);
    await rateLimit("login", input.email, 8, 900);
    const user = await db.user.findUnique({ where: { email: input.email } });
    // Constant-ish time: always run bcrypt even when user is missing.
    dummyHash ??= hashPassword("timing-equaliser");
    const valid = await verifyPassword(input.password, user?.passwordHash ?? (await dummyHash));
    if (!user || !valid) throw new AppError("Incorrect email or password.", "UNAUTHENTICATED");
    if (user.status !== "ACTIVE") throw new AppError("This account is suspended. Contact support.", "FORBIDDEN");
    await createSession(user.id);

    return { redirectTo: landingFor(user.roles, input.next) };
  });
  if (res.ok) redirect(res.data.redirectTo);
  return res;
}

export async function logoutAction() {
  await destroySession();
  redirect("/");
}

const changePasswordSchema = z
  .object({ current: z.string().min(1), next: passwordSchema, confirm: z.string() })
  .refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

export async function changePasswordAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("pwchange", me.id, 5, 900);
    const input = parse(changePasswordSchema, fd);
    const user = await db.user.findUniqueOrThrow({ where: { id: me.id } });
    if (!(await verifyPassword(input.current, user.passwordHash)))
      throw new AppError("Current password is incorrect.", "VALIDATION", { current: ["Incorrect password"] });
    await db.user.update({ where: { id: me.id }, data: { passwordHash: await hashPassword(input.next) } });
    await destroyAllSessions(me.id);
    await createSession(me.id);
    await notify({ userId: me.id, type: "SECURITY", title: "Password changed", body: "Your password was changed and other sessions were signed out. If this wasn't you, contact support immediately.", email: true });
  }, "Password updated. Other devices were signed out.");
}

// ── Forgot / reset password ────────────────────────────────────────

const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/**
 * Emails a reset link. Always answers the same way whether or not the email is
 * registered, so the form can't be used to discover accounts.
 */
export async function requestPasswordResetAction(_: unknown, fd: FormData): Promise<ActionResult<{ devLink?: string }>> {
  return action(async () => {
    await rateLimit("pwreset-ip", null, 10, 3600);
    const { email } = parse(z.object({ email: emailSchema }), fd);
    await rateLimit("pwreset", email, 3, 3600);
    const user = await db.user.findUnique({ where: { email }, select: { id: true, name: true, status: true } });
    if (!user || user.status !== "ACTIVE") return {};

    const token = await issueResetToken(email, user.id).catch((e) => {
      // Cooldown hit: stay silent so the response doesn't reveal the account.
      if (e instanceof AppError && e.code === "RATE_LIMITED") return null;
      throw e;
    });
    if (!token) return {};
    const link = `${appUrl()}/reset-password?token=${token}`;
    if (devPreviewAllowed("EMAIL")) return { devLink: link };
    await sendEmail(
      email,
      "Reset your Palengke password",
      `Hi ${user.name},\n\nSomeone (hopefully you) asked to reset your Palengke password. Open this link within 30 minutes to choose a new one:\n\n${link}\n\nIf you didn't ask for this, ignore this email; your password won't change.`,
    );
    return {};
  }, "If that email has an account, we've sent a reset link. Check your inbox.");
}

const resetSchema = z
  .object({ token: z.string().min(20).max(100), password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

export async function resetPasswordAction(_: unknown, fd: FormData): Promise<ActionResult<{ redirectTo: string }>> {
  const res = await action(async () => {
    await rateLimit("pwreset-submit", null, 20, 3600);
    const input = parse(resetSchema, fd);
    const { userId } = await consumeResetToken(input.token);
    const user = await db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(input.password) }, select: { id: true, roles: true, status: true } });
    // Sign out everywhere (the reset may be because the account was taken over), then sign in here.
    await destroyAllSessions(userId);
    await notify({ userId, type: "SECURITY", title: "Password reset", body: "Your password was reset and all devices were signed out. If this wasn't you, contact support immediately.", email: true });
    if (user.status !== "ACTIVE") return { redirectTo: "/login" };
    await createSession(userId);
    return { redirectTo: landingFor(user.roles, "/") };
  });
  if (res.ok) redirect(res.data.redirectTo);
  return res;
}

// ── Phone verification + SMS login ─────────────────────────────────

type OtpSent = { phone: string; masked: string; devCode?: string };

async function deliverOtp(phone: string, code: string, what: string): Promise<OtpSent> {
  const out: OtpSent = { phone, masked: maskPhone(phone) };
  if (devPreviewAllowed("SMS")) return { ...out, devCode: code };
  await sendSms(phone, `${code} is your Palengke ${what} code. It expires in 10 minutes. Never share it with anyone, including Palengke staff.`);
  return out;
}

/** Settings → send a code to the number the user wants to verify. */
export async function sendPhoneCodeAction(_: unknown, fd: FormData): Promise<ActionResult<OtpSent>> {
  return action(async () => {
    const me = await requireUser();
    const { phone } = parse(z.object({ phone: phPhoneSchema }), fd);
    await rateLimit("otp-verify", me.id, 5, 3600);
    const taken = await db.user.findFirst({ where: { phone, id: { not: me.id } }, select: { id: true } });
    if (taken) throw new AppError("That mobile number is used by another account.", "CONFLICT", { phone: ["Already in use"] });
    const code = await issueOtp("PHONE_VERIFY", phone, me.id);
    return deliverOtp(phone, code, "verification");
  }, "Code sent");
}

export async function verifyPhoneAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    const v = parse(z.object({ phone: phPhoneSchema, code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") }), fd);
    const rec = await verifyOtp("PHONE_VERIFY", v.phone, v.code);
    if (rec.userId !== me.id) throw new AppError("This code belongs to another account.", "FORBIDDEN");
    const taken = await db.user.findFirst({ where: { phone: v.phone, id: { not: me.id } }, select: { id: true } });
    if (taken) throw new AppError("That mobile number is used by another account.", "CONFLICT", { phone: ["Already in use"] });
    await db.user.update({ where: { id: me.id }, data: { phone: v.phone, phoneVerifiedAt: new Date() } });
    await notify({ userId: me.id, type: "SECURITY", title: "Mobile number verified", body: `${maskPhone(v.phone)} is now verified. You can log in with an SMS code and use Cash on Delivery.` });
  }, "Mobile number verified");
}

/** Login page → "Use SMS code". Same reply whether or not the number is registered. */
export async function sendLoginCodeAction(_: unknown, fd: FormData): Promise<ActionResult<OtpSent>> {
  return action(async () => {
    await rateLimit("otp-login-ip", null, 15, 3600);
    const { phone } = parse(z.object({ phone: phPhoneSchema }), fd);
    await rateLimit("otp-login", phone, 5, 3600);
    const user = await db.user.findFirst({ where: { phone, phoneVerifiedAt: { not: null }, status: "ACTIVE" }, select: { id: true } });
    const out: OtpSent = { phone, masked: maskPhone(phone) };
    if (!user) return out;
    const code = await issueOtp("PHONE_LOGIN", phone, user.id).catch((e) => {
      if (e instanceof AppError && e.code === "RATE_LIMITED") return null;
      throw e;
    });
    return code ? deliverOtp(phone, code, "login") : out;
  }, "If this number is registered and verified, we've sent a code.");
}

export async function phoneLoginAction(_: unknown, fd: FormData): Promise<ActionResult<{ redirectTo: string }>> {
  const res = await action(async () => {
    const v = parse(z.object({ phone: phPhoneSchema, code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code"), next: z.string().optional() }), fd);
    await rateLimit("otp-login-submit", v.phone, 10, 900);
    const rec = await verifyOtp("PHONE_LOGIN", v.phone, v.code);
    const user = rec.userId ? await db.user.findUnique({ where: { id: rec.userId }, select: { id: true, roles: true, status: true, phone: true } }) : null;
    // The number must still belong to the same account it was sent for.
    if (!user || user.phone !== v.phone) throw new AppError("This code is no longer valid. Request a new one.", "VALIDATION");
    if (user.status !== "ACTIVE") throw new AppError("This account is suspended. Contact support.", "FORBIDDEN");
    await createSession(user.id);
    return { redirectTo: landingFor(user.roles, v.next) };
  });
  if (res.ok) redirect(res.data.redirectTo);
  return res;
}
