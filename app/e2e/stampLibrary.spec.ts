import { readFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

/**
 * The stamp library: the wheel through a stamp's variants, classification,
 * collections and pack files, and replacing every similar stamp. As a guest,
 * and once signed in — with the account's answers made up here, so the test
 * needs no API. (Helpers as in stamps.spec.)
 */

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
  await expect(page.locator(".mm-title-input")).toHaveValue(name);
  await expect(page.locator(".mm-canvas-wrap canvas").first()).toBeVisible();
}
const tool = (page: Page, name: string) =>
  page.locator(".mm-tool-rail").getByTitle(new RegExp(`^${name} \\(`));
const catalogOf = (page: Page) =>
  page.getByRole("dialog", { name: "Stamp Catalog" });
const current = (page: Page) => page.locator(".mm-st-current-info b");
async function openCatalog(page: Page) {
  await page.locator(".mm-st-current-art").click();
  await expect(catalogOf(page)).toBeVisible();
  return catalogOf(page);
}
async function clickMap(page: Page, fx: number, fy: number) {
  const box = (await page.locator(".mm-canvas-wrap").boundingBox())!;
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
}
/** The pictures of the placed stamps, by set. */
const placedSets = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done) => {
      const q = indexedDB.open("al-idrisi-mapmaker", 1);
      q.onsuccess = () => done(q.result);
    });
    const map = await new Promise<{
      layers: { objects: { kind: string; asset?: string }[] }[];
    }>((done) => {
      const q = db
        .transaction("projects")
        .objectStore("projects")
        .get(localStorage.getItem("mapmaker-last-id")!);
      q.onsuccess = () => done(q.result);
    });
    db.close();
    return map.layers
      .flatMap((l) => l.objects)
      .filter((o) => o.kind === "stamp")
      .map((o) => o.asset!.split(":")[1])
      .sort();
  });

test("the wheel goes through a stamp's variants; alone it still zooms", async ({
  page,
}) => {
  await newMap(page, "E2E wheel");
  await tool(page, "Stamp").click();
  const variants = page.locator(".mm-st-variants .mm-st-variant"),
    zoom = page.locator(".mm-stage-box"),
    width = async () => (await zoom.boundingBox())!.width;
  await expect(variants).toHaveCount(5); // any, and four peaks
  await expect(variants.first()).toHaveClass(/selected/);
  const box = (await page.locator(".mm-canvas-wrap").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await width();
  const chosen = () =>
    variants.evaluateAll((all) =>
      all.findIndex((b) => b.classList.contains("selected")),
    );
  await page.keyboard.down("Control");
  const seen: number[] = [];
  for (let i = 0; i < 4; i++) {
    const was = await chosen();
    await page.waitForTimeout(150);
    await page.mouse.wheel(0, 100);
    await expect.poll(chosen).not.toBe(was);
    seen.push(await chosen());
  }
  await page.keyboard.up("Control");
  expect([...seen].sort()).toEqual([1, 2, 3, 4]); // each once
  expect(await width()).toBe(before);
  await page.waitForTimeout(150);
  await page.mouse.wheel(0, -300);
  await expect.poll(width).toBeGreaterThan(before);
});

test("stamps are found by environment and civilization, and gathered in a collection", async ({
  page,
}) => {
  await newMap(page, "E2E collections");
  await tool(page, "Stamp").click();
  let catalog = await openCatalog(page);
  const tiles = catalog.locator(".mm-stc-tile");
  await catalog.getByLabel("Environment").selectOption("desert");
  await catalog.getByLabel("Civilization").selectOption("arab");
  await expect(tiles).toHaveCount(3);
  const side = catalog.locator(".mm-txc-side");
  /** Points at a stamp until the preview shows it: just after a filter the
   * grid may still be settling, and the stamp moves from under the pointer. */
  const pointAt = (name: string) =>
    expect(async () => {
      await page.mouse.move(0, 0);
      await tiles.filter({ hasText: name }).hover();
      await expect(side.locator(".mm-txc-focus-name")).toHaveText(name, {
        timeout: 1000,
      });
    }).toPass();
  await pointAt("Desert citadels");

  // The wheel over the large preview shows its variants in turn.
  const picture = side.locator(".mm-stc-big img");
  const first = await picture.getAttribute("src");
  await picture.hover();
  await page.mouse.wheel(0, 100);
  await expect(picture).not.toHaveAttribute("src", first!);
  await expect(
    side.getByRole("button", { name: "Use this variant" }),
  ).toBeVisible();

  await side.getByRole("button", { name: "New collection" }).click();
  await side.getByLabel("Collection name").fill("خريطة الصحراء");
  await page.keyboard.press("Enter");
  await expect(
    side.getByRole("button", { name: "خريطة الصحراء" }),
  ).toHaveAttribute("aria-pressed", "true");
  await catalog.getByLabel("Civilization").selectOption("");
  await pointAt("Dunes");
  await side.getByRole("button", { name: "خريطة الصحراء" }).click();
  await catalog.getByLabel("Environment").selectOption("");

  // Kept across a reload; exported and imported it comes back the same.
  await page.reload();
  await tool(page, "Stamp").click();
  catalog = await openCatalog(page);
  const branch = catalog.locator(".mm-stc-shelf");
  await branch.getByRole("button", { name: /خريطة الصحراء/ }).click();
  await expect(tiles).toHaveCount(2);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    catalog.getByRole("button", { name: "Export", exact: true }).click(),
  ]);
  expect(file.suggestedFilename()).toBe("خريطة الصحراء.stamps");
  const bytes = readFileSync(await file.path());
  const json = JSON.parse(strFromU8(unzipSync(bytes)["pack.json"]));
  expect(json.refs.sort()).toEqual(["id-desertForts", "id-dunes"]);
  await catalog.getByRole("button", { name: "Delete", exact: true }).click();
  await catalog.getByRole("button", { name: "Delete it for good?" }).click();
  await expect(branch.getByText("خريطة الصحراء")).toHaveCount(0);
  await catalog.locator('input[accept=".stamps"]').setInputFiles({
    name: "desert.stamps",
    mimeType: "application/zip",
    buffer: bytes,
  });
  await catalog.getByRole("button", { name: "Show", exact: true }).click();
  await expect(tiles).toHaveCount(2);
  // Something else is refused, and says so.
  await catalog.locator('input[accept=".stamps"]').setInputFiles({
    name: "x.stamps",
    mimeType: "application/zip",
    buffer: Buffer.from("not a pack"),
  });
  await expect(catalog.getByRole("alert")).toContainText("isn't a stamp pack");
  // On a phone the way out stays on the screen.
  await page.setViewportSize({ width: 390, height: 800 });
  const close = catalog.locator(".mm-txc-close");
  await expect(close).toBeInViewport({ ratio: 1 });
  await close.click();
  await expect(catalog).toBeHidden();
});

test("every similar stamp is replaced at once, as one step", async ({
  page,
}) => {
  await newMap(page, "E2E replace");
  await tool(page, "Stamp").click();
  for (const fx of [0.3, 0.5, 0.7]) await clickMap(page, fx, 0.35);
  let catalog = await openCatalog(page);
  await catalog.getByRole("searchbox").fill("dunes");
  await catalog.locator(".mm-stc-tile", { hasText: "Dunes" }).click();
  await clickMap(page, 0.5, 0.75);
  await expect
    .poll(() => placedSets(page))
    .toEqual(["id-dunes", "id-peaks", "id-peaks", "id-peaks"]);

  // What was placed is in "Recently used", the newest first.
  catalog = await openCatalog(page);
  await catalog
    .locator(".mm-stc-shelf")
    .getByRole("button", { name: /Recently used/ })
    .click();
  await expect(catalog.locator(".mm-stc-tile .mm-txc-name")).toHaveText([
    /Dunes/,
    /Rocky peaks/,
  ]);
  await page.keyboard.press("Escape");

  // One peak is selected: the map is fitted anew, so it is looked up.
  await tool(page, "Select").click();
  await page.waitForTimeout(400);
  const stage = (await page.locator(".mm-stage-box").boundingBox())!;
  const at = await page.evaluate(() => {
    type Node = { getAbsolutePosition(): { x: number; y: number } };
    const { stages } = (
      window as unknown as { Konva: { stages: { find(s: string): Node[] }[] } }
    ).Konva;
    return stages
      .flatMap((s) => [...s.find(".stampImage")])
      .map((n) => n.getAbsolutePosition())
      .sort((a, b) => a.y - b.y)[0];
  });
  await page.mouse.click(stage.x + at.x, stage.y + at.y - 6);
  await page.getByRole("button", { name: "Replace…" }).click();
  const replace = page.getByRole("dialog", { name: "Replace stamps with…" });
  await replace.getByRole("radio", { name: "Similar on the map (3)" }).click();
  await replace.getByRole("searchbox").fill("castles");
  await replace.locator(".mm-stc-tile", { hasText: "Castles" }).first().click();
  await expect
    .poll(() => placedSets(page))
    .toEqual(["id-castles", "id-castles", "id-castles", "id-dunes"]);
  await page.keyboard.press("Control+z");
  await expect
    .poll(() => placedSets(page))
    .toEqual(["id-dunes", "id-peaks", "id-peaks", "id-peaks"]);
});

test("a pack of pictures is imported into the account, with its categories", async ({
  page,
}) => {
  const art = readFileSync("public/stamps/idrisi-v1/castles-1.webp");
  const pack = zipSync({
    "pack.json": strToU8(
      JSON.stringify({
        format: "idrisi-stamps",
        version: 1,
        name: "Maghreb",
        style: "Idrisi",
        collection: true,
        refs: ["id-dunes", "s:gone:x"],
        sets: [
          {
            name: "Ribats",
            category: "settlements",
            size: 0.06,
            pivot: "base",
            shadow: true,
            variants: [1, 2].map((n) => ({
              file: `art/1-${n}.webp`,
              name: `Ribat ${n}`,
              tags: ["fort"],
            })),
          },
        ],
      }),
    ),
    "art/1-1.webp": art,
    "art/1-2.webp": art,
  });
  const file = {
    name: "maghreb.stamps",
    mimeType: "application/zip",
    buffer: Buffer.from(pack),
  };
  const input = page.locator('input[accept=".stamps"]');
  await newMap(page, "E2E import");
  await tool(page, "Stamp").click();
  let catalog = await openCatalog(page);
  await input.setInputFiles(file);
  await expect(catalog.getByRole("alert")).toContainText("Sign in");

  // Signed in: an account that keeps what it is sent.
  const uploads: string[] = [],
    stamps: Record<string, unknown>[] = [],
    saved: string[] = [];
  let packs: Record<string, unknown>[] = [],
    refuse = true;
  await page.route(/\/sanctum\/csrf-cookie|\/api\/v1\//, async (r: Route) => {
    const q = r.request(),
      path = new URL(q.url()).pathname.replace("/api/v1/", ""),
      send = (json: unknown, status = 200) =>
        r.fulfill({
          status,
          json,
          headers: {
            "Access-Control-Allow-Origin": "http://localhost:3000",
            "Access-Control-Allow-Credentials": "true",
            "Access-Control-Allow-Headers":
              "accept,content-type,content-encoding,x-xsrf-token",
            "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE",
          },
        });
    if (q.method() === "OPTIONS") return send({});
    if (path === "auth/me")
      return send({
        data: {
          id: "U1",
          name: "Test",
          email: "test@example.com",
          email_verified: true,
          has_password: true,
          role: "user",
          permissions: [],
          locale: "en",
          region: "default",
          avatar_url: null,
          plan: { key: "atlas", tier: 2, upload_quota_bytes: 1e9 },
          usage: { upload_bytes: 0, maps: 0 },
          created_at: "2026-01-01T00:00:00Z",
        },
      });
    if (path === "stamp-library") return send({ data: { packs, stamps } });
    if (path === "asset-packs" && q.method() === "POST") {
      const body = q.postDataJSON();
      packs = [
        {
          id: "P1",
          name: body.name,
          style: body.style,
          official: false,
          mine: true,
          tier: 0,
          published: true,
          locked: false,
          created_at: "2026-12-28T00:00:00Z",
        },
      ];
      return send({ data: packs[0] }, 201);
    }
    if (path === "asset-packs/P1/assets") {
      // Too many at once, the first time: it waits and goes on.
      if (refuse) {
        refuse = false;
        return send({ message: "Too Many Attempts." }, 429);
      }
      uploads.push(q.postDataBuffer()!.toString("latin1"));
      const picture = "/stamps/idrisi-v1/castles-1.webp";
      stamps.push({
        id: `A${uploads.length}`,
        pack_id: "P1",
        name: `Ribat ${uploads.length}`,
        set_key: "set-1",
        category: "settlements",
        tags: ["fort"],
        width: 300,
        height: 240,
        color: null,
        meta: {},
        thumb_url: picture,
        url: picture,
        created_at: "2026-12-28T00:00:00Z",
      });
      return send({ data: stamps.at(-1) }, 201);
    }
    if (path === "auth/me/stamp-collections") {
      if (q.method() === "PUT") saved.push(q.postData()!);
      return send({ data: { items: [], updated_at: 0 } });
    }
    return send({ message: "Not here" }, 404);
  });
  await page.reload();
  await tool(page, "Stamp").click();
  catalog = await openCatalog(page);
  await input.setInputFiles(file);
  await expect(catalog.getByRole("status")).toContainText("Pausing");
  await expect(catalog.getByRole("status")).toContainText(
    "“Maghreb” was imported. Stamps not available here: 1.",
    { timeout: 30_000 },
  );
  expect(uploads).toHaveLength(2);
  for (const [name, value] of [
    ["set_key", "set-1"],
    ["category", "settlements"],
    ["tags[]", "fort"],
    ["meta[pivot]", "base"],
    ["meta[size]", "0.06"],
    ["meta[shadow]", "1"],
  ])
    expect(uploads[0]).toContain(`name="${name}"\r\n\r\n${value}\r\n`);
  await catalog.getByRole("button", { name: "Show", exact: true }).click();
  await expect(catalog.locator(".mm-stc-tile")).toHaveCount(2); // dunes, ribats
  await expect.poll(() => saved.at(-1) ?? "").toContain("s:P1:set-1");

  // Placed like any stamp, and exported again with its pictures.
  const [again] = await Promise.all([
    page.waitForEvent("download"),
    catalog.getByRole("button", { name: "Export", exact: true }).click(),
  ]);
  const out = unzipSync(readFileSync(await again.path()));
  expect(Object.keys(out).sort()).toEqual([
    "art/1-1.webp",
    "art/1-2.webp",
    "pack.json",
  ]);
  expect(Buffer.from(out["art/1-1.webp"]).equals(art)).toBe(true);
  await catalog.locator(".mm-stc-tile", { hasText: "Ribat 1" }).click();
  await expect(current(page)).toHaveText("Ribat 1");
});
