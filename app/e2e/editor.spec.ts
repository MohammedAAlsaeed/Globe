import { expect, test, type Page } from "@playwright/test";

/**
 * The editor's main paths, end to end, as a guest: make a map, draw on it,
 * undo and redo, keep it across a reload; start from a template; walk the
 * History panel; see the globe; meet the tour. These are what a split of
 * MapCreatorEditor (or any big change) must not break.
 */

test.beforeEach(async ({ page }) => {
  // The first-run tour has its own test; elsewhere it would sit on top.
  await page.addInitScript(() => {
    try {
      if (!sessionStorage.getItem("e2e-tour"))
        localStorage.setItem("idrisi-tour-v1", "1");
    } catch {}
  });
});

/** "Create a map" from the home page, from a template card or blank. */
async function newMap(page: Page, name: string, template?: RegExp) {
  await page.goto("/");
  if (template)
    await page.getByRole("button", { name: template }).first().click();
  else await page.getByRole("button", { name: "Create a Map" }).first().click();
  const dialog = page.locator("dialog.mm-modal");
  await dialog.getByLabel("Map name").fill(name);
  await dialog.getByRole("button", { name: "Create map" }).click();
  await page.waitForURL(/\/editor/);
  await expect(page.locator(".mm-title-input")).toHaveValue(name);
  await expect(page.locator(".mm-canvas-wrap canvas").first()).toBeVisible();
}

/** The number of objects the Layers panel shows for a layer. */
function layerCount(page: Page, layer: string) {
  return page
    .locator(`.mm-layer-name[value="${layer}"]`)
    .locator("xpath=following-sibling::small[1]");
}

/** A drag across the middle of the canvas. */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const box = (await page.locator(".mm-canvas-wrap").boundingBox())!;
  const at = (f: [number, number]) =>
    [box.x + box.width * f[0], box.y + box.height * f[1]] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    const f: [number, number] = [
      from[0] + ((to[0] - from[0]) * i) / 12,
      from[1] + ((to[1] - from[1]) * i) / 12,
    ];
    await page.mouse.move(...at(f));
  }
  await page.mouse.up();
}

const tool = (page: Page, name: string) =>
  page.locator(".mm-tool-rail").getByTitle(new RegExp(`^${name} \\(`));

test("draw land, undo, redo, and keep it after a reload", async ({ page }) => {
  await newMap(page, "E2E land");
  await expect(layerCount(page, "Land")).toHaveText("0");

  await tool(page, "Land").click();
  await drag(page, [0.35, 0.4], [0.6, 0.55]);
  await expect(layerCount(page, "Land")).toHaveText("1");

  await page.keyboard.press("Control+z");
  await expect(layerCount(page, "Land")).toHaveText("0");
  await page.keyboard.press("Control+Shift+z");
  await expect(layerCount(page, "Land")).toHaveText("1");

  // Kept on this device: the same map, with its land, after a reload.
  await page.waitForTimeout(1200); // past the save's short pause
  await page.reload();
  await expect(page.locator(".mm-title-input")).toHaveValue("E2E land");
  await expect(layerCount(page, "Land")).toHaveText("1");
});

test("the History panel names steps and jumps between them", async ({
  page,
}) => {
  await newMap(page, "E2E history");
  await tool(page, "Land").click();
  await drag(page, [0.3, 0.3], [0.5, 0.5]);
  await drag(page, [0.55, 0.55], [0.7, 0.7]);
  await expect(layerCount(page, "Land")).toHaveText("2");

  await page
    .locator(".mm-panel-tabs")
    .getByRole("button", { name: "History" })
    .click();
  const steps = page.locator(".mm-history-step");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toHaveText("Opened the map");
  await expect(steps.nth(2)).toHaveText("Added land ×1");
  await expect(steps.nth(2)).toHaveClass(/current/);

  // Back to the start: both strokes undone, still there to redo.
  await steps.nth(0).click();
  await expect(steps.nth(0)).toHaveClass(/current/);
  await expect(steps.nth(2)).toHaveClass(/undone/);
  await page
    .locator(".mm-panel-tabs")
    .getByRole("button", { name: "Layers" })
    .click();
  await expect(layerCount(page, "Land")).toHaveText("0");
  await page.keyboard.press("Control+Shift+z");
  await expect(layerCount(page, "Land")).toHaveText("1");
});

test("a template opens as an editable map", async ({ page }) => {
  await newMap(page, "E2E fantasy", /Fantasy world/);
  for (const layer of ["Land", "Terrain", "Places", "Names"])
    await expect(layerCount(page, layer)).not.toHaveText("0");
  // Its names are ordinary texts: listed with the other objects.
  await page
    .locator(".mm-panel-tabs")
    .getByRole("button", { name: "Objects" })
    .click();
  await expect(page.locator(".mm-object-row").first()).toBeVisible();
});

test("the globe preview and its cut lines", async ({ page }) => {
  await newMap(page, "E2E globe", /Walled city/);
  await page.keyboard.press("Shift+O");
  const panel = page.locator(".mm-globe-panel");
  await expect(panel).toBeVisible();
  await expect(panel.locator("canvas")).toBeVisible();
  // More gores: the stepper and the map file agree.
  const gores = panel.locator(".mm-globe-stepper output");
  await expect(gores).toHaveText("12");
  await panel.getByRole("button", { name: "More gores" }).click();
  await expect(gores).toHaveText("14");
  // …and it is one undo step.
  await page.keyboard.press("Control+z");
  await expect(gores).toHaveText("12");
  await page.keyboard.press("Shift+O");
  await expect(panel).toBeHidden();
});

test("the first-run tour shows once and can be replayed", async ({ page }) => {
  // Runs after the beforeEach script: this tab starts as a first visit.
  await page.addInitScript(() => {
    if (sessionStorage.getItem("e2e-tour")) return;
    sessionStorage.setItem("e2e-tour", "1");
    localStorage.removeItem("idrisi-tour-v1");
  });
  await newMap(page, "E2E tour");
  const card = page.getByRole("dialog", { name: "Welcome to your map" });
  await expect(card).toBeVisible();
  await page.getByRole("button", { name: "Show me around" }).click();
  await expect(page.getByRole("dialog", { name: "Tools" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".mm-tour")).toHaveCount(0);

  await page.reload();
  await expect(page.locator(".mm-title-input")).toHaveValue("E2E tour");
  await expect(page.locator(".mm-tour")).toHaveCount(0);

  await page.locator('[data-tour="help"]').click();
  await page.getByRole("button", { name: "Take the tour" }).click();
  await expect(card).toBeVisible();
});

test("on a phone the panels are drawers and the map keeps the width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await newMap(page, "E2E phone");

  // Every app-bar button is on screen, and the map is not squeezed.
  const view = page.viewportSize()!;
  for (const b of await page.locator(".mm-appbar > *").all()) {
    const r = await b.boundingBox();
    if (!r) continue; // not shown at this width
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(view.width);
  }
  const panels = page.locator(".mm-right-panel");
  await expect(panels).toBeHidden();
  const map = (await page.locator(".mm-canvas-wrap").boundingBox())!;
  expect(map.width).toBeGreaterThan(view.width - 80);

  // Picking a tool slides its options in; tapping the map closes them…
  await tool(page, "Land").click();
  const options = page.locator(".mm-brush-panel");
  await expect(options).toBeVisible();
  // (the strip of map left beside the drawer)
  await page
    .getByRole("button", { name: "Close the panel" })
    .click({ position: { x: view.width - 20, y: 300 } });
  await expect(options).toBeHidden();

  // …and the map is free to draw on.
  await drag(page, [0.3, 0.4], [0.6, 0.55]);
  // (pressed, not clicked: the dev server's badge sits over that corner)
  const side = page.getByRole("button", {
    name: "Layers, objects and history",
  });
  await side.press("Enter");
  await expect(panels).toBeVisible();
  await expect(layerCount(page, "Land")).toHaveText("1");
  await side.press("Enter");
  await expect(panels).toBeHidden();
});

test("save as image: PNG and SVG of a template map", async ({ page }) => {
  await newMap(page, "E2E export", /Earth/);
  for (const [format, ext] of [
    ["PNG", "png"],
    ["SVG", "svg"],
  ]) {
    await page.getByTitle("Save as image").click();
    const dialog = page.locator("dialog.mm-export-dialog");
    await dialog.getByRole("radio", { name: new RegExp(`^${format}`) }).click();
    const download = page.waitForEvent("download", { timeout: 60_000 });
    await dialog.getByRole("button", { name: `Save ${format}` }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${ext}$`));
    const path = await file.path();
    const { size } = await import("node:fs").then((fs) => fs.statSync(path));
    // A whole map, not an empty canvas.
    expect(size).toBeGreaterThan(20_000);
    await expect(dialog).toBeHidden();
  }
});
