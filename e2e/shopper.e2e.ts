import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test.describe("guest shopper", () => {
  test("home → typo search is corrected → product page with structured data", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Trending now/i })).toBeVisible();

    await page.goto("/search?q=cofee");
    await expect(page.getByText("Showing results for")).toBeVisible();
    const first = page.locator('a[href^="/product/"]').first();
    await first.click();
    await expect(page).toHaveURL(/\/product\//);
    await expect(page.getByRole("button", { name: /Add to cart/ })).toBeVisible();
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(ld.join("")).toContain('"@type":"Product"');
  });

  test("Filipino synonym search finds English listings", async ({ page }) => {
    await page.goto("/search?q=kape");
    await expect(page.locator('a[href^="/product/"]').first()).toBeVisible();
    await expect(page.getByText(/coffee/i).first()).toBeVisible();
  });

  test("adding to cart asks a guest to log in", async ({ page }) => {
    await page.goto("/search?q=coffee");
    await page.locator('a[href^="/product/"]').first().click();
    await page.getByRole("button", { name: /Add to cart/ }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});

test("buyer checks out with Cash on Delivery", async ({ page }) => {
  await login(page, "buyer1@palengke.test");
  await page.goto("/search?q=coffee");
  await page.locator('a[href^="/product/"]').first().click();
  await page.getByRole("button", { name: "Buy now" }).click();
  await expect(page).toHaveURL(/\/checkout/);

  await page.getByText("Cash on delivery", { exact: true }).click();
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByRole("heading", { name: /Order placed!/ })).toBeVisible();

  await page.goto("/account/orders");
  await expect(page.getByText(/coffee/i).first()).toBeVisible();
});
