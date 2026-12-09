import { expect, type Page } from "@playwright/test";

export const DEMO_PASSWORD = "Password123";

export async function login(page: Page, email: string, password = DEMO_PASSWORD, next?: string) {
  await page.goto(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Unique, valid-looking test identity so journeys can run repeatedly. */
export const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Clicks a tab until it is selected (the first click can land before the page hydrates). */
export async function selectTab(page: Page, name: string) {
  const tab = page.getByRole("tab", { name });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 1500 });
  }).toPass({ timeout: 30_000 });
}
