// Stamp Tool logic that needs no canvas: the catalog, placement (single
// and scattered), and converting older maps' icons into stamps.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import {
  allSets,
  builtinKey,
  searchSets,
  stampAsset,
  stampSet,
} from "../features/mapmaker/stamps/catalog.ts";
import {
  Scatter,
  initialStampState,
  makeStamp,
  selectSet,
} from "../features/mapmaker/stamps/state.ts";
import {
  BUILTIN_SETS,
  CLASSIC_SETS,
} from "../features/mapmaker/stamps/builtin.ts";
import {
  IDRISI_GROUPS,
  IDRISI_REPLACES,
  IDRISI_SETS,
} from "../features/mapmaker/stamps/idrisi.ts";
import { stampsAr, stampsEn } from "../lib/locales/stamps.ts";
import { migrateProject } from "../features/mapmaker/stamps/migrate.ts";
import { mulberry32 } from "../features/mapmaker/brush/noise.ts";

/** A lossy WebP's size in pixels, with alpha (VP8X header). */
function webpSize(file) {
  const b = readFileSync(file);
  assert.equal(b.toString("latin1", 8, 16), "WEBPVP8X", file);
  assert.ok(b[20] & 0x10, `${file} has no transparency`);
  return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
}
const publicFile = (url) => new URL(`../public${url}`, import.meta.url);

test("the Idrisi collection: 192 pictures, each with its file and preview", () => {
  const urls = new Set();
  for (const s of IDRISI_SETS) {
    const set = stampSet(s.id);
    assert.equal(set.vector, false);
    assert.ok(IDRISI_GROUPS.includes(s.group), s.id);
    assert.ok(set.size >= 0.01 && set.size <= 0.1, s.id);
    const widths = set.assets.map((key) => {
      const a = stampAsset(key);
      assert.equal(a.kind, "image");
      assert.deepEqual(webpSize(publicFile(a.url)), [a.w, a.h], key);
      const [w, h] = webpSize(publicFile(a.thumbUrl));
      assert.ok(Math.max(w, h) <= 160, key);
      // Keys fit what maps and line styles may hold (validation.ts, the API).
      assert.match(key, /^b:[\w-]{1,40}:\d{1,3}$/);
      urls.add(a.url).add(a.thumbUrl);
      return a.w;
    });
    // One width per set: all its variants are drawn at the same scale.
    assert.equal(new Set(widths).size, 1, s.id);
  }
  assert.equal(urls.size, 192 * 2);
  // Nothing is shipped that no stamp uses.
  assert.equal(readdirSync(publicFile("/stamps/idrisi-v1")).length, 192 * 2);
  assert.ok(existsSync(publicFile("/_headers")));
});

test("built-in stamps are named in English and Arabic", () => {
  const keys = [
    ...allSets().map((s) => s.labelKey),
    ...IDRISI_GROUPS.map((g) => `stcGroup_${g}`),
    ...IDRISI_SETS.flatMap((s) => s.tags.map((x) => `stTag_${x}`)),
  ].filter((k) => /^st(amp_|Id_|cGroup_|Tag_)/.test(k));
  for (const k of keys) {
    assert.ok(stampsEn[k], `${k} (en)`);
    assert.match(stampsAr[k] ?? "", /[\u0600-\u06ff]/, `${k} (ar)`);
  }
  for (const lang of [stampsEn, stampsAr]) {
    const names = IDRISI_SETS.map((s) => lang[s.labelKey]);
    assert.equal(new Set(names).size, names.length, "a name used twice");
  }
});

test("replaced sets leave the catalog, and still draw in maps", () => {
  const listed = new Set(allSets().map((s) => s.id));
  for (const [old, next] of Object.entries(IDRISI_REPLACES)) {
    assert.ok(!listed.has(old), old);
    assert.ok(listed.has(next), next);
    assert.equal(stampSet(old).replacedBy, next);
    assert.equal(stampAsset(builtinKey(old, 0)).kind, "vector");
  }
  // What the collection has no picture for is still offered.
  assert.deepEqual([...listed].filter((id) => !id.startsWith("id-")).sort(), [
    "boat",
    "classic-bridge",
    "classic-compass",
    "classic-farm",
    "classic-lake",
    "classic-mine",
    "classic-ruins",
    "classic-star",
    "classic-windmill",
    "waves",
    "whirlpool",
  ]);
});

test("the tool as last used moves on from a replaced set", async () => {
  const { loadStampState, factoryLook } =
    await import("../features/mapmaker/stamps/state.ts");
  const saved = {
    ...selectSet(initialStampState(), stampSet("castle"), 2),
    spread: 2,
  };
  const had = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => JSON.stringify(saved) },
  });
  try {
    const s = loadStampState();
    assert.equal(s.set, "id-castles");
    assert.deepEqual(s.look, factoryLook(stampSet("id-castles")));
    assert.equal(s.spread, 2);
  } finally {
    if (had) Object.defineProperty(globalThis, "localStorage", had);
    else delete globalThis.localStorage;
  }
});

test("pictures come in few tones, so a forest shares its rasters", () => {
  const rand = mulberry32(5),
    tones = (id) => {
      const s = {
        ...selectSet(initialStampState(), stampSet(id)),
        toneJitter: 1,
      };
      return new Set(
        Array.from({ length: 300 }, () => {
          const o = makeStamp(s, { x: 0.5, y: 0.5 }, rand);
          return `${o.hue}|${o.brightness}`;
        }),
      ).size;
    };
  assert.ok(tones("id-pines") <= 25);
  assert.ok(tones("id-pines") > 5);
});

test("every drawn variant is a tight, non-empty picture", () => {
  for (const { id } of [...BUILTIN_SETS, ...CLASSIC_SETS]) {
    const set = stampSet(id);
    assert.ok(set.assets.length >= 1, set.id);
    for (const key of set.assets) {
      const a = stampAsset(key);
      assert.equal(a.kind, "vector");
      const art = a.art();
      assert.ok(art.w > 0 && art.h > 0 && art.parts.length > 0, key);
      for (const p of art.parts) assert.match(p.d, /^M/, key);
    }
  }
});

test("variants of a set are different drawings, and stable", () => {
  const [a, b] = stampSet("pine").assets.map((k) => stampAsset(k).art());
  assert.notDeepEqual(a.parts, b.parts);
  assert.deepEqual(stampAsset(builtinKey("pine", 0)).art(), a);
});

test("search finds sets by name first, then by tag", () => {
  const label = (s) => s.id;
  const found = searchSets("pine", label, "all").map((s) => s.id);
  assert.equal(found[0], "id-pines");
  assert.ok(found.includes("id-snowPeaks")); // "alpine"
  assert.ok(!found.includes("pine")); // replaced
  assert.deepEqual(
    searchSets("", label, "water").map((s) => s.category),
    searchSets("", label, "water").map(() => "water"),
  );
});

test("a placed stamp takes the tool's look and stays in range", () => {
  const s = {
    ...selectSet(initialStampState(), stampSet("tree")),
    sizeJitter: 1,
    rotationJitter: 30,
    toneJitter: 1,
  };
  const rand = mulberry32(7);
  for (let i = 0; i < 200; i++) {
    const st = makeStamp(s, { x: 0.5, y: 0.5 }, rand);
    assert.ok(stampSet("tree").assets.includes(st.asset));
    assert.ok(
      st.size >= s.look.size * 0.5 - 1e-9 &&
        st.size <= s.look.size * 1.5 + 1e-9,
    );
    assert.ok(Math.abs(st.rotation) <= 30);
    assert.ok(Math.abs(st.hue) <= 14 && Math.abs(st.brightness) <= 0.12 + 1e-9);
    assert.equal(st.ink, s.look.ink);
  }
});

test("a chosen variant is used when variants aren't random", () => {
  const s = {
    ...selectSet(initialStampState(), stampSet("house"), 3),
    randomVariant: false,
  };
  assert.equal(
    makeStamp(s, { x: 0, y: 0 }, Math.random).asset,
    builtinKey("house", 3),
  );
});

test("scattering drops one stamp per spacing along the stroke", () => {
  const s = { ...initialStampState(), spacing: 1, spread: 0 };
  const W = 1000,
    step = s.look.size * W; // one stamp width
  const sc = new Scatter(s, W, 500, 1);
  const placed = [...sc.feed(0, 250)];
  for (let x = 10; x <= step * 5; x += 10) placed.push(...sc.feed(x, 250));
  assert.equal(placed.length, 6); // the start + one every stamp width
  placed.forEach((p, i) =>
    assert.ok(Math.abs(p.x * W - i * step) < 1e-6, `stamp ${i} at ${p.x * W}`),
  );
  assert.ok(placed.every((p) => p.y === 0.5));
});

test("scattering starts with the stamp the preview showed", () => {
  const s = initialStampState(),
    shown = makeStamp(s, { x: 0.25, y: 0.5 }, () => 0.9),
    sc = new Scatter(s, 1000, 500, 1, shown);
  assert.deepEqual(sc.feed(250, 250), [shown]);
  // The rest are drawn as before, one per spacing.
  const more = sc.feed(250 + s.spacing * s.look.size * 1000 * 1.5, 250);
  assert.equal(more.length, 1);
  assert.notEqual(more[0].id, shown.id);
});

test("older maps' icons open as Classic stamps", () => {
  const icon = {
    id: "i1",
    kind: "icon",
    icon: "castle",
    x: 0.2,
    y: 0.3,
    rotation: 15,
    scale: 2,
    color: "#112233",
  };
  const project = { layers: [{ id: "l", objects: [icon] }] };
  const out = migrateProject(project);
  const st = out.layers[0].objects[0];
  assert.equal(st.kind, "stamp");
  assert.equal(st.asset, "b:classic-castle:0");
  assert.ok(Math.abs(st.size - 0.1) < 1e-12);
  assert.equal(st.ink, "#112233");
  assert.equal(st.fill, null);
  assert.equal(st.rotation, 15);
  assert.ok(stampAsset(st.asset));
  const clean = { layers: [{ id: "l", objects: [st] }] };
  assert.equal(migrateProject(clean), clean);
});

test("each set remembers its own look; placement settings are shared", async () => {
  const { factoryLook, scaleOf } =
    await import("../features/mapmaker/stamps/state.ts");
  let s = selectSet(initialStampState(), stampSet("tree"));
  s = {
    ...s,
    spread: 2,
    look: { ...s.look, size: s.look.size * 1.5, rotation: 30 },
  };
  s = selectSet(s, stampSet("castle"));
  assert.deepEqual(s.look, factoryLook(stampSet("castle"))); // first time: its own defaults
  assert.equal(s.spread, 2); // shared
  s = { ...s, look: { ...s.look, ink: "#123456" } };
  s = selectSet(s, stampSet("tree"));
  assert.equal(s.look.rotation, 30);
  assert.ok(Math.abs(scaleOf(s.look.size, stampSet("tree")) - 1.5) < 1e-9);
  s = selectSet(s, stampSet("castle"));
  assert.equal(s.look.ink, "#123456");
  assert.equal(factoryLook(stampSet("rock")).pivot, "center");
  assert.equal(factoryLook(stampSet("pine")).pivot, "base");
});

test("changing the anchor point doesn't move the stamp", async () => {
  const { repivot, stampCenter, stampExtent } =
    await import("../features/mapmaker/stamps/geometry.ts");
  const W = 1000,
    H = 800;
  const st = makeStamp(
    { ...selectSet(initialStampState(), stampSet("pine")), sizeJitter: 0 },
    { x: 0.4, y: 0.6 },
    mulberry32(3),
  );
  for (const rotation of [0, 37, -120]) {
    for (const flipY of [false, true]) {
      const o = { ...st, rotation, flipY, pivot: "base" };
      const c = stampCenter(o, W, H);
      const moved = { ...o, ...repivot(o, "center", W, H) };
      const c2 = stampCenter(moved, W, H);
      assert.ok(Math.hypot(c.x - c2.x, c.y - c2.y) < 1e-6);
      assert.ok(
        Math.abs(moved.x * W - c.x) < 1e-6 &&
          Math.abs(moved.y * H - c.y) < 1e-6,
      );
      const back = { ...moved, ...repivot(moved, "base", W, H) };
      assert.ok(
        Math.abs(back.x - o.x) < 1e-12 && Math.abs(back.y - o.y) < 1e-12,
      );
    }
  }
  // Upright, the center is half the height above the base.
  const { h } = stampExtent(st, W);
  const c = stampCenter(
    { ...st, rotation: 0, flipY: false, pivot: "base" },
    W,
    H,
  );
  assert.ok(Math.abs(c.y - (st.y * H - h / 2)) < 1e-9);
});
