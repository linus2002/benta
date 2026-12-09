import { expect, test } from "@playwright/test";
import { selectTab, uniq } from "./helpers";

test("new shopper registers, forgets the password and resets it", async ({ page, context }) => {
  const id = uniq();
  const email = `e2e-${id}@example.test`;
  await page.goto("/register");
  await page.locator("#name").fill("E2E Shopper");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("FirstPass123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).not.toHaveURL(/\/register/);

  // Sign out by dropping the session, then recover the account.
  await context.clearCookies();
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/a reset link is on its way/i)).toBeVisible();
  // Development only: no email provider, so the page shows the link.
  const link = page.locator('a[href*="/reset-password?token="]');
  await expect(link).toBeVisible();
  const href = new URL((await link.getAttribute("href"))!);
  const resetPath = href.pathname + href.search; // APP_URL may point at another port; stay on this server
  await page.goto(resetPath);

  await page.locator("#password").fill("SecondPass456");
  await page.locator("#confirm").fill("SecondPass456");
  await page.getByRole("button", { name: "Set new password" }).click();
  await expect(page).not.toHaveURL(/reset-password/);

  // The link only works once.
  await page.goto(resetPath);
  await expect(page.getByText("This link has expired")).toBeVisible();
});

test("verified buyer logs in with an SMS code", async ({ page }) => {
  await page.goto("/login");
  await selectTab(page, "SMS code");
  await page.locator("#phone").fill("09170000002");
  await page.getByRole("button", { name: "Send code" }).click();
  // Development only: no SMS provider, so the code is shown on screen.
  await expect(page.getByText(/Development only: no SMS provider/)).toBeVisible();
  const code = (await page.getByText(/^\d{6}$/).textContent())!.trim();
  await page.locator("#code").fill(code);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
});

test("a wrong SMS code is rejected", async ({ page }) => {
  await page.goto("/login");
  await selectTab(page, "SMS code");
  await page.locator("#phone").fill("09170000004");
  await page.getByRole("button", { name: "Send code" }).click();
  await page.locator("#code").fill("000000");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText(/Incorrect code|expired/).first()).toBeVisible();
});
