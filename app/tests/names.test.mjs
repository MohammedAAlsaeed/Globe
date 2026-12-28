// Names on the map (features/mapmaker/text/names): ranks, what shows at a
// zoom, which overlapping names give way, and finding room for them.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadFile,
  loadHarfBuzz,
  setFontFetcher,
} from "../features/mapmaker/text/fontStore.ts";
import { neededFiles } from "../features/mapmaker/text/shape.ts";
import {
  arrangeNames,
  autoRank,
  lastRankAt,
  namesBeyond,
  overlappedNames,
  textGround,
} from "../features/mapmaker/text/names.ts";
import {
  BUILTIN_TEXT_STYLES,
  FACTORY_TEXT_LOOK,
} from "../features/mapmaker/text/state.ts";
import { validText } from "../features/mapmaker/text/validate.ts";
import { followStamps } from "../features/mapmaker/text/objects.ts";
import { textAr, textEn } from "../lib/locales/text.ts";

const pub = fileURLToPath(new URL("../public", import.meta.url));
setFontFetcher(async (p) => {
  const b = readFileSync(join(pub, p));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
});
await loadHarfBuzz();
for (let i = 0; i < 3; i++)
  await Promise.all(
    neededFiles("Riyadh", FACTORY_TEXT_LOOK).files.map((f) => loadFile(f)),
  );

let n = 0;
const text = (over = {}) => ({
  ...FACTORY_TEXT_LOOK,
  id: `t${n++}`,
  kind: "text",
  text: "Riyadh",
  x: 0.5,
  y: 0.5,
  rotation: 0,
  boxWidth: null,
  ...over,
});
const layers = (...objects) => [
  { id: "l", name: "l", visible: true, locked: false, opacity: 1, objects },
];

test("a name's rank: given, from its style, or from its size", () => {
  assert.equal(autoRank({ styleId: "t:ocean", size: 0.001 }), 1);
  assert.equal(autoRank({ styleId: "t:village", size: 0.4 }), 5);
  assert.equal(autoRank({ styleId: null, size: 0.06 }), 1);
  assert.equal(autoRank({ styleId: "01library", size: 0.012 }), 5);
  assert.ok(validText(text({ rank: 5 })));
  assert.ok(!validText(text({ rank: 6 })));
  assert.ok(!validText(text({ rank: 1.5 })));
  for (const s of BUILTIN_TEXT_STYLES)
    for (const words of [textEn, textAr])
      assert.ok(words[s.labelKey], s.labelKey);
});

test("zooming in shows one more rank at a time, from the first in use", () => {
  const used = [1, 2, 4, 5];
  assert.deepEqual(
    [0.5, 1, 1.2, 1.8, 2.5, 4].map((z) => lastRankAt(z, 1, used)),
    [1, 1, 2, 4, 5, 5],
  );
  // No continents: the countries show from the start.
  assert.equal(lastRankAt(1, 1, [2, 4]), 2);
  // "Show more, sooner": everything with the whole map in view.
  assert.equal(lastRankAt(1, 4, [1, 2, 3, 4, 5]), 5);
  const title = text({ rank: 0 }),
    sea = text({ rank: 1 }),
    village = text({ rank: 5 });
  assert.deepEqual(
    [...namesBeyond(layers(title, sea, village), 1, 1)],
    [village.id],
  );
});

test("of overlapping names the more important one stays", () => {
  const village = text({ rank: 5, size: 0.05 }),
    country = text({ rank: 2 }),
    far = text({ rank: 5, y: 0.9 }),
    title = text({ rank: 0 });
  assert.deepEqual(
    [...overlappedNames(layers(country, village, far), 0.75)],
    [village.id],
  );
  // The bigger one, at the same rank.
  const big = text({ rank: 4, size: 0.04 }),
    small = text({ rank: 4 });
  assert.deepEqual([...overlappedNames(layers(small, big), 1)], [small.id]);
  // "Always shown" is, and takes its ground first.
  assert.deepEqual(
    [...overlappedNames(layers(country, title), 1)],
    [country.id],
  );
  // Hidden names and layers take no ground.
  const off = { ...layers(country)[0], id: "off", visible: false };
  assert.equal(overlappedNames([off, ...layers(village)], 1).size, 0);
  assert.equal(
    overlappedNames(layers({ ...country, hidden: true }, village), 1).size,
    0,
  );
});

test("a turned name covers where it is drawn", () => {
  const flat = textGround(text(), 0.5),
    up = textGround(text({ rotation: 90 }), 0.5);
  assert.ok(flat.x1 - flat.x0 > flat.y1 - flat.y0);
  assert.ok(up.y1 - up.y0 > up.x1 - up.x0);
  // Heights are in map widths: y 0.5 of a map half as tall is 0.25.
  assert.ok(flat.y0 < 0.25 && flat.y1 > 0.25);
});

test("finding room moves only the names that overlap, and none overlap after", () => {
  const stamp = {
    id: "castle",
    kind: "stamp",
    asset: "b:none:0",
    x: 0.5,
    y: 0.47,
    size: 0.04,
    rotation: 0,
  };
  const country = text({ rank: 2 }),
    city = text({
      rank: 4,
      attach: { to: "castle", dx: 0, dy: 0.03 },
    }),
    fixed = text({ rank: 5, locked: true }),
    river = text({
      rank: 4,
      curveMode: "path",
      path: {
        nodes: [
          { x: 0.1, y: 0.5 },
          { x: 0.9, y: 0.5 },
        ],
        reverse: false,
        align: "center",
        offset: 0,
        side: "above",
        baseline: 0,
        smooth: true,
      },
    });
  const before = layers(stamp, country, city, fixed, river);
  const { moves, left } = arrangeNames(before, 0.75);
  assert.equal(left, 1); // the locked one
  assert.ok(!moves.has(country.id) && !moves.has(fixed.id));
  assert.deepEqual(Object.keys(moves.get(river.id)), ["path"]);
  const map = (ls) => ({ layers: ls }),
    after = followStamps(
      map(before),
      map([
        {
          ...before[0],
          objects: before[0].objects.map((o) => ({ ...o, ...moves.get(o.id) })),
        },
      ]),
    );
  assert.deepEqual([...overlappedNames(after.layers, 0.75)], [fixed.id]);
  // Still the castle's name, from its new place, and close to it.
  const placed = after.layers[0].objects.find((o) => o.id === city.id);
  assert.equal(placed.attach.to, "castle");
  assert.ok(Math.abs(placed.x - placed.attach.dx - stamp.x) < 1e-9);
  assert.ok(Math.hypot(placed.x - stamp.x, placed.y - stamp.y) < 0.15);
});

test("thousands of names are settled quickly", () => {
  const many = Array.from({ length: 3000 }, (_, i) =>
    text({
      rank: 1 + (i % 5),
      size: 0.01,
      x: (i * 0.618) % 1,
      y: (i * 0.414) % 1,
    }),
  );
  overlappedNames(layers(...many), 0.75);
  const from = performance.now();
  overlappedNames(layers(...many), 0.75);
  assert.ok(performance.now() - from < 500);
});
