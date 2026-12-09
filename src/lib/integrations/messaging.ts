import "server-only";

/** Outbound email/SMS channel adapters. "console" logs (dev); real providers when keys are set. */

export const emailConfigured = () => process.env.EMAIL_PROVIDER === "resend" && !!process.env.RESEND_API_KEY;
export const smsConfigured = () => process.env.SMS_PROVIDER === "semaphore" && !!process.env.SEMAPHORE_API_KEY;

/**
 * Codes and reset links must reach a real inbox/phone in production. In development
 * without a provider, the action returns the code so the UI can show it, clearly
 * labelled as a dev-only preview.
 */
export function devPreviewAllowed(channel: "EMAIL" | "SMS") {
  const configured = channel === "EMAIL" ? emailConfigured() : smsConfigured();
  if (configured) return false;
  if (process.env.NODE_ENV === "production") {
    throw new Error(`${channel === "EMAIL" ? "Email" : "SMS"} provider is not configured.`);
  }
  return true;
}
export async function sendEmail(to: string, subject: string, body: string) {
  if (process.env.EMAIL_PROVIDER === "resend" && process.env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "Palengke <no-reply@palengke.example>", to, subject, text: body }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
    return;
  }
  console.info(`[email:console] to=${to} subject="${subject}"`);
}

export async function sendSms(to: string, body: string) {
  if (process.env.SMS_PROVIDER === "semaphore" && process.env.SEMAPHORE_API_KEY) {
    const res = await fetch("https://api.semaphore.co/api/v4/messages", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ apikey: process.env.SEMAPHORE_API_KEY, number: to, message: body, sendername: process.env.SEMAPHORE_SENDER ?? "PALENGKE" }),
    });
    if (!res.ok) throw new Error(`Semaphore ${res.status}`);
    return;
  }
  console.info(`[sms:console] to=${to.slice(0, 4)}***** len=${body.length}`);
}
