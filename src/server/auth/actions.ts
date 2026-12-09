"use server";

import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { action, AppError, parse, type ActionResult } from "@/server/errors";
import { loginSchema, registerSchema, passwordSchema } from "@/lib/validation";
import { createSession, destroySession, destroyAllSessions, hashPassword, verifyPassword } from "./session";
import { requireUser } from "./guards";
import { rateLimit } from "@/server/rate-limit";
import { notify } from "@/server/notifications/service";
import { z } from "zod";

let dummyHash: Promise<string> | undefined;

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

    let dest = safeNext(input.next);
    if (dest === "/") {
      if (user.roles.includes("ADMIN")) dest = "/admin";
      else if (user.roles.includes("RIDER")) dest = "/rider";
      else if (user.roles.includes("SELLER")) dest = "/seller";
    }
    return { redirectTo: dest };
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
