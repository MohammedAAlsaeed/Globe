import test from "node:test";
import assert from "node:assert/strict";
import {
  BUILTIN_TEMPLATES,
  THUMB_SEED,
  buildTemplateProject,
  insidePolygon,
  mulberry32,
} from "../features/mapmaker/templates/procedural.ts";
import { stampAsset } from "../features/mapmaker/stamps/catalog.ts";
import { IDRISI_REPLACES } from "../features/mapmaker/stamps/idrisi.ts";
import { validateProject } from "../features/mapmaker/validation.ts";
import { ASPECTS } from "../features/mapmaker/domain.ts";

const layerNames = {
  water: "Water",
  decor: "Decoration",
  land: "Land",
  terrain: "Terrain",
  roads: "Roads",
  places: "Places",
  names: "Names",
};
const build = (id, extra = {}) =>
  buildTemplateProject(id, {
    name: "Test",
    resolutionTier: "medium",
    aspect: "landscape",
    cols: 40,
    rows: 30,
    lang: "en",
    seed: THUMB_SEED,
    layerNames,
    ...extra,
  });
const objects = (p, kind) =>
  p.layers.flatMap((l) => l.objects).filter((o) => !kind || o.kind === kind);

test("every template makes a valid map in every shape", () => {
  for (const id of BUILTIN_TEMPLATES)
    for (const a of ASPECTS) {
      const cols = a.key === "custom" ? 60 : a.cols,
        rows = a.key === "custom" ? 20 : a.rows;
      const p = build(id, { aspect: a.key, cols, rows, seed: 7 });
      assert.doesNotThrow(
        () => validateProject(JSON.parse(JSON.stringify(p))),
        `${id} ${a.key}`,
      );
      // Water at the bottom, land above it, and everything on the map.
      assert.equal(p.layers[0].role, "water");
      assert.ok(p.layers.some((l) => l.role === "land" && l.objects.length));
      for (const o of objects(p)) {
        const pts =
          o.kind === "land" ? o.points : o.kind === "line" ? o.nodes : [o];
        for (const q of pts)
          assert.ok(
            q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1,
            `${id} ${a.key} ${o.kind} at ${q.x},${q.y}`,
          );
      }
    }
});

test("each template is what its card says", () => {
  const fantasy = build("fantasy"),
    city = build("city"),
    antique = build("antique"),
    assets = (p) => objects(p, "stamp").map((s) => s.asset.split(":")[1]);
  // A world: mountains, woods, rivers, a capital and named seas.
  assert.ok(assets(fantasy).filter((a) => /peaks/i.test(a)).length >= 4);
  assert.ok(assets(fantasy).includes("id-castles"));
  assert.ok(objects(fantasy, "line").some((l) => l.styleId === "p:river"));
  assert.ok(objects(fantasy, "text").some((t) => t.styleId === "t:ocean"));
  // A city: a wall, streets, many houses, a river with a bridge.
  assert.ok(objects(city, "line").some((l) => l.styleId === "p:castleWall"));
  assert.ok(
    objects(city, "line").filter((l) => l.styleId === "p:pavedRoad").length >=
      5,
  );
  assert.ok(assets(city).filter((a) => /houses|cottages/.test(a)).length >= 60);
  assert.ok(objects(city, "land").some((l) => l.erase));
  // An antique chart: rhumb lines, compass roses, a frame, inked coasts.
  assert.ok(objects(antique, "line").length >= 32);
  assert.ok(assets(antique).includes("classic-compass"));
  assert.equal(
    antique.layers.find((l) => l.role === "land").coast.style,
    "ink",
  );
});

test("templates use the stamps the catalog offers", () => {
  for (const id of BUILTIN_TEMPLATES)
    for (const o of objects(build(id), "stamp")) {
      const set = o.asset.split(":")[1];
      assert.ok(stampAsset(o.asset), o.asset);
      assert.ok(!IDRISI_REPLACES[set], `${id} uses ${set}`);
    }
});

test("the same seed builds the same map; a new one doesn't", () => {
  const shape = (p) =>
    JSON.stringify(
      objects(p).map((o) => ({ ...o, id: 0, attach: o.attach && 1 })),
    );
  for (const id of BUILTIN_TEMPLATES) {
    assert.equal(shape(build(id)), shape(build(id)), id);
    assert.notEqual(shape(build(id)), shape(build(id, { seed: 99 })), id);
  }
});

test("names follow the map's language", () => {
  const ar = build("fantasy", { lang: "ar" }),
    texts = objects(ar, "text");
  assert.ok(texts.length > 3);
  for (const t of texts) {
    assert.equal(t.lang, "ar");
    assert.match(t.text, /[؀-ۿ]/);
    assert.equal(t.letterSpacing, 0);
  }
  assert.ok(
    objects(build("city"), "text").every((t) => /^[ -~’']+$/.test(t.text)),
  );
});

test("town names stay with their towns", () => {
  const p = build("fantasy"),
    stamps = new Map(objects(p, "stamp").map((s) => [s.id, s]));
  const labels = objects(p, "text").filter((t) => t.attach);
  assert.ok(labels.length >= 3);
  for (const t of labels) assert.ok(stamps.has(t.attach.to));
});

test("geometry helpers", () => {
  const square = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  assert.ok(insidePolygon({ x: 0.5, y: 0.5 }, square));
  assert.ok(!insidePolygon({ x: 1.5, y: 0.5 }, square));
  const a = mulberry32(1),
    b = mulberry32(1);
  for (let i = 0; i < 5; i++) {
    const v = a();
    assert.equal(v, b());
    assert.ok(v >= 0 && v < 1);
  }
});
