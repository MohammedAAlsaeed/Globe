import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * My maps, signed in, with a stand-in for the API (these tests run without
 * one): the tiles hold their names, and maps are copied.
 */

const LONG = "ون بيس | أطلس الملاحة • نسخة مراجعة وموسّعة للجزر والمدن";
const NAMES = [LONG, "ون بيس | أطلس الجزر والمدن", "4K", "my-map".repeat(14)];
const plan = {
  code: "atlas",
  name: "Atlas",
  tier: 2,
  max_maps: null,
  max_export_px: 16384,
  upload_quota_bytes: 1,
  commercial_use: true,
  max_line_styles: null,
  max_text_styles: null,
  max_shape_styles: null,
};
const cloudMap = (id: string, name: string) => ({
  id,
  name,
  width: 2048,
  height: 1536,
  schema_version: 1,
  revision: 1,
  document_bytes: 10,
  thumbnail_url: null,
  created_at: "2026-12-27T10:00:00Z",
  updated_at: "2026-12-27T10:00:00Z",
});

/** Answers the API's calls; returns the copies asked for. */
async function fakeApi(page: Page, duplicate?: (r: Route) => Promise<void>) {
  const copies: { path: string; body: { name: string; save_id: string } }[] =
      [],
    made: ReturnType<typeof cloudMap>[] = [];
  const reply = (route: Route, status: number, json: unknown) =>
    route.fulfill({
      status,
      json,
      headers: {
        "Access-Control-Allow-Origin": "http://localhost:3000",
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "content-type,x-xsrf-token,accept",
        "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE",
      },
    });
  await page.route(/\/sanctum\/csrf-cookie|\/api\/v1\//, async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace("/api/v1/", "");
    if (request.method() === "OPTIONS") return reply(route, 200, {});
    if (path === "auth/me")
      return reply(route, 200, {
        data: {
          id: "u",
          name: "Test",
          email: "test@example.test",
          email_verified: true,
          has_password: true,
          role: "user",
          permissions: [],
          locale: "ar",
          region: "default",
          avatar_url: null,
          plan,
          usage: { maps: NAMES.length, upload_bytes: 0 },
          created_at: "2026-10-01T00:00:00Z",
        },
      });
    if (path === "maps")
      return reply(route, 200, {
        data: [...made, ...NAMES.map((n, i) => cloudMap(`m${i}`, n))],
        limits: { count: NAMES.length, max: null },
      });
    if (path.endsWith("/duplicate")) {
      const body = request.postDataJSON();
      copies.push({ path, body });
      if (copies.length === 1 && duplicate) return duplicate(route);
      made.unshift(cloudMap(`copy${made.length}`, body.name));
      return reply(route, 201, { data: made[0] });
    }
    return reply(route, 200, { data: [] });
  });
  return copies;
}

for (const width of [1240, 800, 360])
  test(`long names stay inside their tiles (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await fakeApi(page);
    await page.goto("/maps");
    await expect(page.locator(".map-tile")).toHaveCount(NAMES.length);
    const spill = await page.evaluate(() => {
      const grid = document
          .querySelector(".maps-grid")!
          .getBoundingClientRect(),
        out: string[] = [];
      const inside = (a: DOMRect, b: DOMRect) =>
        a.left >= b.left - 1 && a.right <= b.right + 1;
      const tiles = [...document.querySelectorAll(".map-tile")];
      for (const tile of tiles) {
        const box = tile.getBoundingClientRect();
        if (!inside(box, grid)) out.push("tile outside the grid");
        for (const part of tile.querySelectorAll("a, b, button"))
          if (!inside(part.getBoundingClientRect(), box))
            out.push(`${part.tagName} outside its tile`);
      }
      const widths = tiles.map((x) => x.getBoundingClientRect().width);
      if (Math.max(...widths) - Math.min(...widths) > 1)
        out.push("tiles of different widths");
      if (document.documentElement.scrollWidth > innerWidth)
        out.push("the page scrolls sideways");
      return out;
    });
    expect(spill).toEqual([]);
  });

test("a cloud map is copied, once, even if the first answer is lost", async ({
  page,
}) => {
  const copies = await fakeApi(page, (route) => route.abort());
  await page.goto("/maps");
  const copy = page
    .locator(".map-tile", { hasText: "4K" })
    .first()
    .locator(".map-tile-actions button")
    .first();
  await copy.click();
  await expect(page.locator('.site-notice[role="alert"]')).toBeVisible();
  await copy.click();
  await expect(page.locator(".map-tile")).toHaveCount(NAMES.length + 1);
  await expect(page.locator(".map-tile b").first()).toHaveText(/^4K \(.+\)$/);
  await expect(page.locator('.site-notice[role="status"]')).toBeInViewport();
  expect(copies.map((c) => c.path)).toEqual([
    "maps/m2/duplicate",
    "maps/m2/duplicate",
  ]);
  expect(copies[1].body.save_id).toBe(copies[0].body.save_id);
});

test("a map kept on this device is copied there", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a Map" }).first().click();
  const dialog = page.locator("dialog.mm-modal");
  await dialog.getByLabel("Map name").fill("Device map");
  await dialog.getByRole("button", { name: "Create map" }).click();
  await page.waitForURL(/\/editor/);
  await expect(page.locator(".mm-canvas-wrap canvas").first()).toBeVisible();
  await page.waitForTimeout(1200); // past the save's short pause
  await page.goto("/maps");
  await page.getByRole("button", { name: "Make a copy" }).click();
  await expect(page.locator(".map-tile b")).toHaveText([
    "Device map (copy)",
    "Device map",
  ]);
  await page.reload();
  await expect(page.locator(".map-tile")).toHaveCount(2);
});
