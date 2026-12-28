import { expect, test, type Page } from "@playwright/test";

/** The Stamp tool's smart brushes: one stroke, many stamps, one undo step. */

interface Saved {
  id: string;
  kind: string;
  mode?: string;
  x: number;
  y: number;
}
const objects = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Saved[]>((done) => {
        const open = indexedDB.open("al-idrisi-mapmaker", 1);
        open.onsuccess = () => {
          const all = open.result
            .transaction("projects")
            .objectStore("projects")
            .getAll();
          all.onsuccess = () =>
            done(
              all.result[0].layers.flatMap(
                (l: { objects: Saved[] }) => l.objects,
              ),
            );
        };
      }),
  );

test("a forest, a range and a town from three strokes", async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("idrisi-tour-v1", "1");
    } catch {}
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create a Map" }).first().click();
  const dialog = page.locator("dialog.mm-modal");
  await dialog.getByLabel("Map name").fill("E2E smart");
  await dialog.getByRole("button", { name: "Create map" }).click();
  await page.waitForURL(/\/editor/);
  await expect(page.locator(".mm-canvas-wrap canvas").first()).toBeVisible();
  await page
    .locator(".mm-tool-rail")
    .getByTitle(/^Stamps? \(/)
    .click();
  const panel = page.locator(".mm-stamp-panel");
  await panel.getByRole("radio", { name: "Forest" }).click();
  await page.waitForTimeout(600);
  const box = (await page
    .locator(".mm-canvas-wrap canvas")
    .first()
    .boundingBox())!;
  const drag = async (points: [number, number][]) => {
    const at = ([x, y]: [number, number]) =>
      [box.x + x * box.width, box.y + y * box.height] as const;
    await page.mouse.move(...at(points[0]));
    await page.mouse.down();
    for (const p of points.slice(1))
      await page.mouse.move(...at(p), { steps: 6 });
    await page.mouse.up();
  };
  const count = async () => (await objects(page)).length;

  await expect(
    panel.getByRole("button", { name: "Another arrangement" }),
  ).toBeDisabled();
  await drag([
    [0.35, 0.35],
    [0.6, 0.35],
  ]);
  await expect.poll(count).toBeGreaterThan(20);
  const forest = await objects(page);
  expect(forest.every((o) => o.kind === "stamp")).toBe(true);

  // Laid out again in its place, and back with one undo.
  await panel.getByRole("button", { name: "Another arrangement" }).click();
  await expect
    .poll(async () =>
      (await objects(page)).some((o) => forest.some((f) => f.id === o.id)),
    )
    .toBe(false);
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await objects(page)).map((o) => o.id).join())
    .toBe(forest.map((o) => o.id).join());
  await page.keyboard.press("Control+z");
  await expect.poll(count).toBe(0);

  await panel.getByRole("radio", { name: "Mountains" }).click();
  await drag([
    [0.3, 0.3],
    [0.5, 0.35],
    [0.7, 0.3],
  ]);
  await expect.poll(count).toBeGreaterThan(8);
  await page.keyboard.press("Control+z");
  await expect.poll(count).toBe(0);

  await panel.getByRole("radio", { name: "Town" }).click();
  await drag([
    [0.4, 0.35],
    [0.6, 0.35],
    [0.65, 0.55],
    [0.5, 0.68],
    [0.36, 0.55],
    [0.4, 0.36],
  ]);
  await expect
    .poll(
      async () => (await objects(page)).filter((o) => o.kind === "line").length,
    )
    .toBeGreaterThan(2);
  expect(
    (await objects(page)).filter((o) => o.kind === "stamp").length,
  ).toBeGreaterThan(15);

  // A set from the catalog joins the mix, and single stamps still work.
  await panel.getByRole("button", { name: "Add a stamp to the mix" }).click();
  await expect(
    page.getByRole("dialog", { name: "Stamp Catalog" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await panel.getByRole("radio", { name: "Stamps" }).click();
  const before = await count();
  await panel.getByRole("radio", { name: "Single" }).click();
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.8);
  await expect.poll(count).toBe(before + 1);
});
