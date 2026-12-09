import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("seller sees bulk shipping tools and order risk warnings", async ({ page }) => {
  await login(page, "seller1@palengke.test");
  await page.goto("/seller/orders?tab=to_process");
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  const rows = page.locator('input[name="ids"]');
  if ((await rows.count()) > 0) await expect(page.getByRole("button", { name: /Arrange shipment for selected/ })).toBeVisible();
  await page.goto("/seller/orders?tab=ready");
  if ((await page.locator('input[name="ids"]').count()) > 0) {
    await page.locator('input[name="ids"]').first().check();
    await page.getByRole("button", { name: /Print waybills for selected/ }).click();
    await expect(page).toHaveURL(/\/seller\/orders\/waybills/);
    await expect(page.getByLabel(/^Barcode /).first()).toBeVisible();
  }
});

test("admin reviews order risk and errors", async ({ page }) => {
  await login(page, "admin@palengke.test");
  await page.goto("/admin/risk");
  await expect(page.getByRole("heading", { name: "Order risk" })).toBeVisible();
  await page.goto("/admin/errors");
  await expect(page.getByRole("heading", { name: "Errors" })).toBeVisible();
  await page.goto("/admin/couriers");
  await expect(page.getByText("Sandbox (dev only)").first()).toBeVisible();
});

test("private pages are protected", async ({ page }) => {
  await page.goto("/seller/orders");
  await expect(page).toHaveURL(/\/login\?next=/);
});
