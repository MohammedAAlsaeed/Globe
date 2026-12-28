import { expect, test } from "@playwright/test";

/** Names on the map: which are drawn at a zoom, overlapping ones, finding
 * room for them, and the exported picture. */

const look = {
  profile: "universal-classical",
  font: null,
  weight: 500,
  italic: false,
  caps: false,
  letterSpacing: 0,
  wordSpacing: 0,
  lineHeight: 1.2,
  align: "center",
  direction: "auto",
  lang: "",
  features: {},
  kashida: 0,
  fill: "#ffffff",
  fillOpacity: 1,
  opacity: 1,
  outline: {
    enabled: false,
    color: "#f3e7c9",
    width: 0.08,
    opacity: 0.9,
    join: "round",
    position: "outside",
  },
  shadow: {
    enabled: false,
    color: "#000000",
    opacity: 0.45,
    blur: 0.12,
    offsetX: 0.04,
    offsetY: 0.06,
  },
  curveMode: "straight",
  curve: 0,
  letters: "auto",
};
const name = (
  id: string,
  text: string,
  size: number,
  rank: number,
  x: number,
  y: number,
) => ({
  ...look,
  id,
  kind: "text",
  text,
  size,
  rank,
  x,
  y,
  rotation: 0,
  boxWidth: null,
});

test("names by zoom, overlaps hidden, room found, all exported", async ({
  page,
}) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("idrisi-tour-v1", "1");
    } catch {}
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create a Map" }).first().click();
  const dialog = page.locator("dialog.mm-modal");
  await dialog.getByLabel("Map name").fill("E2E names");
  await dialog.getByRole("button", { name: "Create map" }).click();
  await page.waitForURL(/\/editor/);
  await expect(page.locator(".mm-canvas-wrap canvas").first()).toBeVisible();
  await page.waitForTimeout(1200);
  await page.evaluate(
    (objects) =>
      new Promise<void>((done) => {
        const open = indexedDB.open("al-idrisi-mapmaker", 1);
        open.onsuccess = () => {
          const store = open.result
            .transaction("projects", "readwrite")
            .objectStore("projects");
          const all = store.getAll();
          all.onsuccess = () => {
            const p = all.result[0];
            p.layers[2].objects = objects;
            store.put(p).onsuccess = () => done();
          };
        };
      }),
    [
      name("sea", "بحر العرب", 0.06, 1, 0.5, 0.25),
      name("city", "Zabid", 0.03, 4, 0.5, 0.6),
      name("village", "Hays", 0.03, 5, 0.5, 0.6),
    ],
  );
  await page.reload();
  await expect(page.locator(".mm-canvas-wrap canvas").first()).toBeVisible();

  /** The names drawn now, read from the Objects list's marks. */
  await page.locator(".mm-panel-tabs button").first().click();
  const drawn = async () =>
    (
      await page
        .locator(".mm-object-row:not(.unseen-name) .mm-object-main span")
        .allTextContents()
    ).sort();
  await expect(page.locator(".mm-object-row")).toHaveCount(3);
  expect(await drawn()).toHaveLength(3);

  await page
    .locator(".mm-tool-rail")
    .getByTitle(/^Text \(/)
    .click();
  const panel = page.locator(".mm-text-panel");
  await panel.getByText("Show names by zoom").click();
  await expect.poll(drawn).toEqual(["بحر العرب"]);
  await page.keyboard.press("Control+=");
  await expect.poll(drawn).toEqual(["Zabid", "بحر العرب"]);
  await page.keyboard.press("Control+=");
  await page.keyboard.press("Control+=");
  await page.keyboard.press("Control+=");
  await expect.poll(drawn).toHaveLength(3);

  // Overlapping: the village gives way, until room is found for it.
  await panel.getByText("Hide overlapping names").click();
  await expect.poll(drawn).toEqual(["Zabid", "بحر العرب"]);
  await panel
    .getByRole("button", { name: "Find room for overlapping names" })
    .click();
  await expect.poll(drawn).toHaveLength(3);
  await expect(panel).toContainText("No names overlap.");
  await page.keyboard.press("Control+z");
  await expect.poll(drawn).toHaveLength(2);
  await page.keyboard.press("Control+Shift+z");

  // With the whole map in view the exported picture still has every name.
  for (let i = 0; i < 5; i++) await page.keyboard.press("Control+-");
  await expect.poll(drawn).toEqual(["بحر العرب"]);
  await page.waitForTimeout(900);
  const saved = await page.evaluate(
    () =>
      new Promise<{ y: number }>((done) => {
        const open = indexedDB.open("al-idrisi-mapmaker", 1);
        open.onsuccess = () => {
          const all = open.result
            .transaction("projects")
            .objectStore("projects")
            .getAll();
          all.onsuccess = () =>
            done(
              all.result[0].layers[2].objects.find(
                (o: { id: string }) => o.id === "village",
              ),
            );
        };
      }),
  );
  await page.getByTitle("Save as image").click();
  const saving = page.locator("dialog.mm-export-dialog");
  await saving.locator("button", { hasText: "PNG" }).first().click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    saving.locator(".export-button").click(),
  ]);
  const { readFileSync } = await import("node:fs");
  const bytes = readFileSync(await download.path()).toString("base64");
  const white = await page.evaluate(
    async ({ bytes, rows }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${bytes}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return rows.map((y) => {
        const d = ctx.getImageData(
          0,
          Math.round((y - 0.015) * c.height),
          c.width,
          Math.round(0.03 * c.height),
        ).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4)
          if (d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 240) n++;
        return n;
      });
    },
    { bytes, rows: [0.25, 0.6, saved.y, 0.9] },
  );
  expect(white[0]).toBeGreaterThan(50);
  expect(white[1]).toBeGreaterThan(50);
  expect(white[2]).toBeGreaterThan(50);
  expect(white[3]).toBe(0);
});
