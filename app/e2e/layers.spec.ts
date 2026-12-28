import { expect, test, type Page } from "@playwright/test";

/** Layer folders in the Layers tab: made, filled by dragging, hidden and
 * locked as one, kept across a reload; and a map with 100 layers. */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("idrisi-tour-v1", "1");
    } catch {}
  });
});

async function newMap(page: Page, name: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a Map" }).first().click();
  const dialog = page.locator("dialog.mm-modal");
  await dialog.getByLabel("Map name").fill(name);
  await dialog.getByRole("button", { name: "Create map" }).click();
  await page.waitForURL(/\/editor/);
  await expect(page.locator(".mm-canvas-wrap canvas").first()).toBeVisible();
}
const row = (page: Page, name: string) =>
  page.locator(".mm-layer-row", {
    has: page.locator(`.mm-layer-name[value="${name}"]`),
  });
/** The rows, top first, folders' contents after them. */
const names = (page: Page) =>
  page
    .locator(".mm-layer-name")
    .evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value));

test("folders: made, filled by dragging, hidden and locked as one", async ({
  page,
}) => {
  await newMap(page, "E2E folders");
  await page.locator(".mm-add-layer").click();
  await page.locator(".mm-layer-menu button", { hasText: "Folder" }).click();
  await expect(row(page, "Folder 1")).toBeVisible();
  expect(await names(page)).toEqual(["Folder 1", "Layer 1", "Land", "Water"]);

  // Drag Land by its grip into the folder.
  const grip = (await row(page, "Land")
      .locator(".mm-layer-grip")
      .boundingBox())!,
    into = (await row(page, "Folder 1").boundingBox())!;
  await page.mouse.move(grip.x + 5, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(into.x + 80, into.y + into.height / 2, { steps: 8 });
  await expect(row(page, "Folder 1")).toHaveClass(/drop-inside/);
  await page.mouse.up();
  expect(await names(page)).toEqual(["Folder 1", "Land", "Layer 1", "Water"]);

  // Its lock covers the layer inside; undo takes it back.
  await row(page, "Folder 1").getByTitle("Locked").click();
  await expect(
    row(page, "Land").getByTitle("Locked by its folder"),
  ).toBeDisabled();
  await page.keyboard.press("Control+z");
  await expect(row(page, "Land").getByTitle("Locked")).toBeEnabled();
  await row(page, "Folder 1").getByTitle("Visible").click();
  await expect(row(page, "Land")).toHaveClass(/ off/);

  await page.waitForTimeout(1200); // past the save's short pause
  await page.reload();
  await expect(row(page, "Land")).toHaveClass(/ off/);
  expect(await names(page)).toEqual(["Folder 1", "Land", "Layer 1", "Water"]);

  // Closed, then taken apart: the layer stays.
  await row(page, "Folder 1").getByTitle("Close folder").click();
  await expect(row(page, "Land")).toHaveCount(0);
  await row(page, "Folder 1").hover();
  await row(page, "Folder 1")
    .getByTitle("Remove folder, keep its layers")
    .click();
  expect(await names(page)).toEqual(["Land", "Layer 1", "Water"]);
});

test("a map with 100 layers opens, draws and stays within memory", async ({
  page,
}) => {
  await newMap(page, "E2E hundred");
  await page.waitForTimeout(1200);
  // The saved map, filled up to 100 layers with something on each.
  await page.evaluate(
    () =>
      new Promise<void>((done, fail) => {
        const open = indexedDB.open("al-idrisi-mapmaker", 1);
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const store = open.result
            .transaction("projects", "readwrite")
            .objectStore("projects");
          const all = store.getAll();
          all.onsuccess = () => {
            const p = all.result[0];
            const spare = p.layers[2];
            for (let i = p.layers.length; i < 100; i++)
              p.layers.push({
                ...spare,
                id: `l${i}`,
                name: `L${i}`,
                ...(i > 50 ? { folder: "f" } : {}),
                objects: [
                  {
                    id: `o${i}`,
                    kind: "brush",
                    color: "#aa3344",
                    size: 0.02,
                    opacity: 1,
                    softness: 0,
                    points: [
                      { x: i / 100, y: 0.2 },
                      { x: i / 100, y: 0.8 },
                    ],
                  },
                ],
              });
            p.folders = [
              {
                id: "f",
                name: "Half",
                visible: true,
                locked: false,
                opacity: 1,
              },
            ];
            const put = store.put(p);
            put.onsuccess = () => done();
            put.onerror = () => fail(put.error);
          };
        };
      }),
  );
  await page.reload();
  await expect(page.locator(".mm-layers-header")).toContainText("100/100");
  const canvases = page.locator(".mm-stage-box canvas");
  const pixels = () =>
    canvases.evaluateAll((l) =>
      l.reduce(
        (n, c) =>
          n + (c as HTMLCanvasElement).width * (c as HTMLCanvasElement).height,
        0,
      ),
    );
  await expect.poll(() => canvases.count()).toBeGreaterThan(97);
  const all = await canvases.count();
  // Zoomed in, the canvases together stay near their budget (256M pixels).
  for (let i = 0; i < 6; i++) await page.keyboard.press("Control+=");
  await page.waitForTimeout(800);
  expect(await pixels()).toBeLessThan(300e6);
  // A hidden folder's layers take no canvas at all.
  await row(page, "Half").getByTitle("Visible").click();
  await expect.poll(() => canvases.count()).toBeLessThan(all - 45);
});
