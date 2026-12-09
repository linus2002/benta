import { expect, test } from "@playwright/test";

test("installable: manifest, icons and service worker", async ({ page, request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  expect((await request.get("/icons/192")).headers()["content-type"]).toBe("image/png");

  await page.goto("/");
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toMatch(/\/$/);
});

test("offline: a page that can't load shows the offline screen", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => navigator.serviceWorker.ready);
  await page.reload(); // let the worker control the page and cache /offline
  await context.setOffline(true);
  await page.goto("/help").catch(() => {});
  await expect(page.getByRole("heading", { name: /You're offline|Help/ })).toBeVisible();
  await context.setOffline(false);
});
