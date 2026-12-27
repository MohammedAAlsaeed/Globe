import { expect, test, type Page } from "@playwright/test";

/**
 * The Stamp tool and its built-in stamps, end to end, as a guest: found in
 * the catalog, placed, kept across a reload and exported; and maps made with
 * the older stamps, which must look as they did. (Helpers as in editor.spec.)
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

/** Exports the map ("Save as image") and returns the file. */
async function exportAs(page: Page, format: "PNG" | "SVG" | "PDF") {
  await page.getByTitle("Save as image").click();
  const dialog = page.locator("dialog.mm-export-dialog");
  await dialog.locator("button", { hasText: format }).first().click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    dialog.locator(".export-button").click(),
  ]);
  await expect(dialog).toBeHidden();
  const chunks: Buffer[] = [];
  for await (const c of await file.createReadStream()) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
}
/** How many of a PNG's pixels are (nearly) this colour. */
function countPixels(page: Page, png: Buffer, rgb: [number, number, number]) {
  return page.evaluate(
    async ([data, want]) => {
      const blob = await (await fetch(`data:image/png;base64,${data}`)).blob(),
        image = await createImageBitmap(blob),
        canvas = new OffscreenCanvas(image.width, image.height),
        ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const px = ctx.getImageData(0, 0, image.width, image.height).data;
      let n = 0;
      for (let i = 0; i < px.length; i += 4)
        if (want.every((v, k) => Math.abs(px[i + k] - v) < 12)) n++;
      return n;
    },
    [png.toString("base64"), rgb] as const,
  );
}

test("stamps: found in the catalog, placed, kept and exported", async ({
  page,
}) => {
  await newMap(page, "E2E stamps");
  await tool(page, "Stamp").click();
  const full: string[] = [];
  page.on("request", (r) => {
    if (/\/stamps\/.*(?<!\.thumb)\.webp/.test(r.url())) full.push(r.url());
  });
  await page.locator(".mm-st-current-art").click();
  const catalog = page.getByRole("dialog", { name: "Stamp Catalog" });
  await expect(catalog.getByText("Rocky peaks").first()).toBeVisible();
  // Browsing shows previews only: at most the set in use is downloaded.
  expect(full.every((u) => u.includes("/peaks-"))).toBe(true);
  await catalog.getByRole("searchbox").fill("minaret");
  await catalog.locator(".mm-stc-tile", { hasText: "Mosques" }).click();
  await expect(catalog).toBeHidden();
  await expect(page.locator(".mm-st-current-info b")).toHaveText("Mosques");

  // A click places one, a drag scatters several.
  const box = (await page.locator(".mm-canvas-wrap").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.35);
  await expect(layerCount(page, "Layer 1")).toHaveText("1");
  await drag(page, [0.35, 0.6], [0.65, 0.6]);
  await expect(layerCount(page, "Layer 1")).not.toHaveText("1");
  const placed = await layerCount(page, "Layer 1").textContent();

  await page.waitForTimeout(1200); // past the save's short pause
  await page.reload();
  await expect(layerCount(page, "Layer 1")).toHaveText(placed!);
  // Exported right after opening: it waits for the pictures. The stamps'
  // pale stone is nowhere else on an empty sea.
  const png = await exportAs(page, "PNG");
  const stone = await countPixels(page, png, [224, 204, 168]);
  expect(stone).toBeGreaterThan(200);
  expect((await exportAs(page, "SVG")).toString("latin1")).toContain("<image");
  expect((await exportAs(page, "PDF")).toString("latin1", 0, 5)).toBe("%PDF-");
});

/** How stamps are drawn: the preview under the pointer, or the placed ones. */
function drawnStamps(page: Page, which: "preview" | "placed") {
  return page.evaluate((which) => {
    type Node = {
      image(): HTMLCanvasElement;
      width(): number;
      scaleX(): number;
      getAbsolutePosition(): { x: number; y: number };
      findAncestor(s: string): { isVisible(): boolean } | undefined;
    };
    const { stages } = (
      window as unknown as {
        Konva: { stages: { find(s: string): Node[] }[] };
      }
    ).Konva;
    return stages
      .flatMap((s) => [...s.find(".stampImage")])
      .filter((n) => {
        const ghost = n.findAncestor(".stampGhost");
        if (n.findAncestor(".stampCovers")) return false;
        return which === "preview" ? ghost?.isVisible() : !ghost;
      })
      .map((n) => ({
        picture: n.image().toDataURL(),
        width: Math.round(n.width() * 100),
        flip: n.scaleX(),
        x: Math.round(n.getAbsolutePosition().x),
        y: Math.round(n.getAbsolutePosition().y),
      }));
  }, which);
}

test("stamps: the pointer shows the very stamp that is placed", async ({
  page,
}) => {
  await newMap(page, "E2E preview");
  await tool(page, "Stamp").click();
  const box = (await page.locator(".mm-canvas-wrap").boundingBox())!;
  let count = 0;
  /** Presses at a spot, moves by `dx`, and lets go. */
  const place = async (fx: number, fy: number, dx: number) => {
    const x = box.x + box.width * fx,
      y = box.y + box.height * fy;
    await page.mouse.move(x - 40, y);
    await page.mouse.move(x, y);
    await expect
      .poll(async () => (await drawnStamps(page, "preview")).length)
      .toBe(1);
    const [shown] = await drawnStamps(page, "preview");
    await page.mouse.down();
    if (dx) await page.mouse.move(x + dx, y, { steps: 8 });
    await page.mouse.up();
    await expect
      .poll(async () => (await drawnStamps(page, "placed")).length)
      .toBeGreaterThan(count);
    const placed = await drawnStamps(page, "placed");
    expect(placed).toContainEqual(shown);
    // Nothing covers what was just placed until the pointer moves away.
    expect(await drawnStamps(page, "preview")).toHaveLength(0);
    const added = placed.length - count;
    count = placed.length;
    return added;
  };
  for (const fx of [0.2, 0.35, 0.5, 0.65, 0.8])
    expect(await place(fx, 0.35, 0)).toBe(1);
  // A hand that slips a little still places that one stamp.
  for (const fx of [0.2, 0.4, 0.6]) expect(await place(fx, 0.5, 10)).toBe(1);
  expect(await place(0.3, 0.65, 200)).toBeGreaterThan(1);
  await page.getByText("Multiple", { exact: true }).click();
  expect(await place(0.7, 0.65, 0)).toBe(1);
});

test("stamps: one placed above another goes behind it", async ({ page }) => {
  await newMap(page, "E2E depth");
  await tool(page, "Stamp").click();
  const box = (await page.locator(".mm-canvas-wrap").boundingBox())!,
    x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const click = async (dy: number, total: number) => {
    await page.mouse.move(x - 60, y + dy);
    await page.mouse.move(x, y + dy);
    await page.mouse.down();
    await page.mouse.up();
    await expect(layerCount(page, "Layer 1")).toHaveText(String(total));
  };
  /** The placed stamps' heights on the map, from the back to the front. */
  const heights = async () =>
    (await drawnStamps(page, "placed")).map((s) => s.y);
  await click(0, 1);
  await click(-14, 2); // above: behind
  await click(14, 3); // below: in front
  await click(-7, 4); // between the two
  const placed = await heights();
  expect(placed).toEqual([...placed].sort((a, b) => a - b));

  // Dragged up past the others, the front one goes to the back. (The map is
  // fitted anew for the Select tool, so it is looked up on the page.)
  await tool(page, "Select").click();
  await page.waitForTimeout(400);
  const stage = (await page.locator(".mm-stage-box").boundingBox())!,
    now = await drawnStamps(page, "placed"),
    front = now[now.length - 1],
    sx = stage.x + front.x,
    sy = stage.y + front.y - 6;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx, sy - 50, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await heights())[0])
    .toBeLessThan(now[0].y - 10);
  const moved = await heights();
  expect(moved).toHaveLength(4);
  expect(moved).toEqual([...moved].sort((p, q) => p - q));
});

test("stamps: an export says so when their pictures can't load", async ({
  page,
}) => {
  await page.route("**/stamps/idrisi-*/**", (r) => r.abort());
  await newMap(page, "E2E offline stamps", /Fantasy world/);
  await page.getByTitle("Save as image").click();
  const dialog = page.locator("dialog.mm-export-dialog");
  await dialog.locator(".export-button").click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Some stamps couldn't be downloaded",
  );
  // Back online: the same button works.
  await page.unroute("**/stamps/idrisi-*/**");
  const file = page.waitForEvent("download");
  await dialog.locator(".export-button").click();
  await file;
});

test("a map with the older stamps still draws and exports them", async ({
  page,
}) => {
  await newMap(page, "E2E older stamps");
  await page.waitForTimeout(1200); // past the save's short pause
  // Two stamps as maps saved before the Idrisi collection hold them.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done) => {
      const q = indexedDB.open("al-idrisi-mapmaker", 1);
      q.onsuccess = () => done(q.result);
    });
    const id = localStorage.getItem("mapmaker-last-id")!,
      store = () =>
        db.transaction("projects", "readwrite").objectStore("projects");
    const map = await new Promise<{
      layers: { name: string; objects: unknown[] }[];
    }>((done) => {
      const q = store().get(id);
      q.onsuccess = () => done(q.result);
    });
    const old = (
      asset: string,
      x: number,
      ink: string,
      fill: string | null,
    ) => ({
      id: crypto.randomUUID(),
      kind: "stamp",
      asset,
      x,
      y: 0.6,
      size: 0.15,
      rotation: 0,
      flipX: false,
      flipY: false,
      ink,
      fill,
      opacity: 1,
      hue: 0,
      saturation: 0,
      brightness: 0,
      contrast: 0,
      shadow: "none",
      pivot: "base",
    });
    map.layers
      .find((l) => l.name === "Layer 1")!
      .objects.push(
        old("b:mountain:2", 0.3, "#102030", "#ff00ff"),
        old("b:classic-castle:0", 0.7, "#00ff00", null),
      );
    await new Promise<void>((done) => {
      store().put(map).onsuccess = () => done();
    });
    db.close();
  });
  await page.reload();
  await expect(layerCount(page, "Layer 1")).toHaveText("2");
  const png = await exportAs(page, "PNG");
  expect(await countPixels(page, png, [255, 0, 255])).toBeGreaterThan(500);
  expect(await countPixels(page, png, [0, 255, 0])).toBeGreaterThan(500);
  // They are no longer offered…
  await tool(page, "Stamp").click();
  await expect(page.locator(".mm-st-current-info b")).toHaveText("Rocky peaks");
});
