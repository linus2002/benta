import "server-only";
import { db } from "@/server/db";
import type { Prisma } from "@/generated/prisma/client";

/** Platform settings with typed defaults. Stored in PlatformSetting (admin-editable). */
export const SETTING_DEFAULTS = {
  "payments.enabledMethods": ["COD", "GCASH", "MAYA", "CARD", "BANK_TRANSFER"] as string[],
  "orders.autoCompleteDays": 7,
  "orders.returnWindowDays": 7,
  "catalog.requireProductApproval": true as boolean,
  "sellers.requireApproval": true as boolean,
  /** COD needs an SMS-verified mobile number (cuts fake COD orders). */
  "checkout.codRequiresVerifiedPhone": true as boolean,
  "payouts.minimumAmount": 50000,
  "marketing.abandonedCartHours": 24,
  "platform.maintenanceMessage": "" as string,
} satisfies Record<string, Prisma.InputJsonValue>;

export type SettingKey = keyof typeof SETTING_DEFAULTS;

export async function getSetting<K extends SettingKey>(key: K): Promise<(typeof SETTING_DEFAULTS)[K]> {
  const row = await db.platformSetting.findUnique({ where: { key } });
  return (row?.value as (typeof SETTING_DEFAULTS)[K]) ?? SETTING_DEFAULTS[key];
}

export async function getAllSettings() {
  const rows = await db.platformSetting.findMany();
  const out: Record<string, unknown> = { ...SETTING_DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out as { [K in SettingKey]: (typeof SETTING_DEFAULTS)[K] };
}

export async function setSetting(key: SettingKey, value: Prisma.InputJsonValue, userId: string) {
  await db.platformSetting.upsert({ where: { key }, create: { key, value, updatedBy: userId }, update: { value, updatedBy: userId } });
}
