// The Stamp tool's smart brushes (features/mapmaker/smart): what a stroke
// becomes, what it keeps clear of, and the settings behind it.
import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_MADE,
  buildCity,
  growForest,
  raiseMountains,
  trailDist,
} from "../features/mapmaker/smart/generate.ts";
import { obstacles } from "../features/mapmaker/smart/ground.ts";
import {
  CITY_MIXES,
  FOREST_MIXES,
  MOUNTAIN_MIXES,
  SMART_DEFAULTS,
  addToMix,
  readSmart,
  usable,
} from "../features/mapmaker/smart/state.ts";
import { setOfAsset, stampSet } from "../features/mapmaker/stamps/catalog.ts";
import { stampCenter } from "../features/mapmaker/stamps/geometry.ts";
import { factoryLook, stampFromSet } from "../features/mapmaker/lines/state.ts";
import { lineSet } from "../features/mapmaker/lines/catalog.ts";
import { validateProject } from "../features/mapmaker/validation.ts";
import { stampsAr, stampsEn } from "../lib/locales/stamps.ts";

const ASPECT = 0.75;
/** The middle of a stamp's picture, in map widths. */
const middle = (o) => {
  const c = stampCenter(o, 2000, 2000 * ASPECT);
  return { x: c.x / 2000, y: c.y / 2000 };
};
const open = { aspect: ASPECT, wet: () => false, taken: () => false };
const { forest, mountains, city } = SMART_DEFAULTS;
const bare = (made) =>
  JSON.stringify([...made.lines, ...made.stamps].map((o) => ({ ...o, id: 0 })));
const line = (from, to, n = 30) =>
  Array.from({ length: n }, (_, i) => ({
    x: from.x + ((to.x - from.x) * i) / (n - 1),
    y: from.y + ((to.y - from.y) * i) / (n - 1),
  }));
const circle = (x, y, r) =>
  Array.from({ length: 60 }, (_, i) => ({
    x: x + Math.cos((i / 60) * Math.PI * 2) * r,
    y: y + Math.sin((i / 60) * Math.PI * 2) * r,
  }));
const across = line({ x: 0.2, y: 0.4 }, { x: 0.8, y: 0.4 });
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const set = (o) => setOfAsset(o.asset).id;

test("every ready-made mix can be placed and has its name in both languages", () => {
  const mixes = [
    ...Object.values(FOREST_MIXES),
    ...Object.values(MOUNTAIN_MIXES).flatMap((m) => [m.peaks, m.hills]),
    ...Object.values(CITY_MIXES).map((m) => m.buildings),
  ];
  for (const m of mixes) assert.equal(usable(m).length, m.length);
  for (const m of Object.values(CITY_MIXES)) assert.ok(stampSet(m.landmark));
  for (const name of [FOREST_MIXES, MOUNTAIN_MIXES, CITY_MIXES].flatMap(
    Object.keys,
  ))
    for (const words of [stampsEn, stampsAr])
      assert.ok(words[`sbMix_${name}`], name);
});

test("the same stroke and seed grow the same forest, another seed another", () => {
  const a = growForest(across, forest, open, 5);
  assert.ok(a.stamps.length > 60);
  assert.equal(bare(a), bare(growForest(across, forest, open, 5)));
  assert.notEqual(bare(a), bare(growForest(across, forest, open, 6)));
  assert.equal(new Set(a.stamps.map((o) => o.id)).size, a.stamps.length);
});

test("a forest: along the stroke, smaller at its edge, in the shares asked for", () => {
  const s = {
    ...forest,
    area: 0.24,
    patchy: 0,
    edge: 1,
    trees: [
      { set: "id-oaks", weight: 75 },
      { set: "id-pines", weight: 25 },
    ],
  };
  const { stamps } = growForest(across, s, open, 9);
  const far = (o) => trailDist(o.x, o.y * ASPECT, across);
  assert.ok(stamps.every((o) => far(o) < s.area / 2 + 0.04));
  const own = (o) => o.size / setOfAsset(o.asset).size;
  const inner = stamps.filter((o) => far(o) < 0.04).map(own),
    outer = stamps.filter((o) => far(o) > 0.105).map(own);
  assert.ok(mean(outer) < mean(inner) * 0.7, `${mean(outer)} ${mean(inner)}`);
  const oaks = stamps.filter((o) => set(o) === "id-oaks").length;
  assert.ok(Math.abs(oaks / stamps.length - 0.75) < 0.1);
  // Denser, and with clearings.
  const count = (over) =>
    growForest(across, { ...s, ...over }, open, 9).stamps.length;
  assert.ok(count({ density: 0.8 }) > count({ density: 0.2 }) * 1.5);
  assert.ok(count({ patchy: 1 }) < count({}) * 0.8);
  // Never more than there is room for.
  assert.ok(count({ area: 0.5, size: 0.2, density: 1 }) <= MAX_MADE);
  assert.equal(growForest(across, s, open, 9, 20).stamps.length <= 20, true);
  assert.equal(growForest(across, s, open, 9, 0).stamps.length, 0);
});

test("rivers, roads and buildings stay clear; borders don't matter", () => {
  const river = {
      ...factoryLook(),
      id: "river",
      kind: "line",
      closed: false,
      nodes: [
        { x: 0.5, y: 0 },
        { x: 0.5, y: 1 },
      ],
    },
    border = {
      ...river,
      id: "border",
      stroke: { ...river.stroke, pattern: "dashdot" },
      nodes: [
        { x: 0.3, y: 0 },
        { x: 0.3, y: 1 },
      ],
    },
    house = {
      id: "house",
      kind: "stamp",
      asset: "b:id-houses:0",
      x: 0.7,
      y: 0.4 / ASPECT,
      size: 0.05,
      rotation: 0,
      pivot: "base",
    },
    layer = (objects, visible = true) => ({
      id: "l",
      name: "l",
      visible,
      locked: false,
      opacity: 1,
      objects,
    }),
    taken = obstacles({ layers: [layer([river, border, house])] }, ASPECT);
  assert.ok(taken(0.5, 0.3, 0.001));
  assert.ok(taken(0.51, 0.3, 0.01));
  assert.ok(!taken(0.53, 0.3, 0.01));
  assert.ok(!taken(0.3, 0.3, 0.01));
  const c = middle(house);
  assert.ok(taken(c.x, c.y, 0));
  assert.ok(
    !obstacles({ layers: [layer([river], false)] }, ASPECT)(0.5, 0.3, 0.01),
  );
  const s = { ...forest, patchy: 0, density: 0.9 };
  const { stamps } = growForest(across, s, { ...open, taken }, 3);
  assert.ok(stamps.length > 40);
  for (const o of stamps) assert.ok(Math.abs(o.x - 0.5) > o.size * 0.25);
  // Mountains stop a town, not a forest.
  const peak = { ...house, asset: "b:id-peaks:0" };
  const at = [c.x, c.y, 0];
  assert.ok(!obstacles({ layers: [layer([peak])] }, ASPECT)(...at));
  assert.ok(
    obstacles({ layers: [layer([peak])] }, ASPECT, { terrain: true })(...at),
  );
  // What a stroke made before doesn't stand in its own way.
  assert.ok(
    !obstacles({ layers: [layer([house])] }, ASPECT, {
      except: new Set(["house"]),
    })(...at),
  );
});

test("nothing stands in water or off the map", () => {
  const wet = (x) => x > 0.5;
  for (const made of [
    growForest(across, forest, { ...open, wet }, 1),
    raiseMountains(across, mountains, { ...open, wet }, 1),
    buildCity(circle(0.5, 0.375, 0.2), city, { ...open, wet }, 1),
  ]) {
    assert.ok(made.stamps.length > 5);
    assert.ok(made.stamps.every((o) => o.x <= 0.5));
  }
  const off = growForest(
    line({ x: -0.1, y: 0 }, { x: 0.3, y: 0 }),
    forest,
    open,
    1,
  );
  assert.ok(off.stamps.every((o) => o.x >= 0 && o.y >= 0));
});

test("a range: highest in the middle, hills around it, on the stroke", () => {
  const { stamps } = raiseMountains(across, mountains, open, 12),
    own = (o) => o.size / setOfAsset(o.asset).size,
    hills = new Set(mountains.hills.map((i) => i.set)),
    peaks = stamps.filter((o) => !hills.has(set(o)));
  assert.ok(peaks.length > 10);
  assert.ok(stamps.length > peaks.length);
  const mid = peaks.filter((o) => Math.abs(o.x - 0.5) < 0.12).map(own),
    ends = peaks.filter((o) => Math.abs(o.x - 0.5) > 0.26).map(own);
  assert.ok(Math.max(...mid) > Math.max(...ends));
  assert.ok(new Set(peaks.map((o) => o.asset)).size > 4);
  for (const o of stamps)
    assert.ok(
      trailDist(o.x, o.y * ASPECT, across) < mountains.breadth / 2 + 0.07,
    );
  assert.ok(
    raiseMountains(across, { ...mountains, foothills: 0 }, open, 12).stamps
      .length < stamps.length,
  );
  // A click makes a few.
  const few = raiseMountains([{ x: 0.5, y: 0.4 }], mountains, open, 2);
  assert.ok(few.stamps.length >= 2 && few.stamps.length < 25);
});

test("a town: walls, streets, a landmark at its heart, houses off the streets", () => {
  const r = 0.16,
    made = buildCity(circle(0.5, 0.375, r), city, open, 4),
    streets = made.lines.filter((l) => l.mode === "color"),
    walls = made.lines.filter((l) => l.mode === "stamp");
  assert.equal(walls.length, 1);
  assert.ok(walls[0].closed);
  assert.ok(streets.length >= 3);
  // Streets under walls under stamps.
  assert.equal(made.lines.at(-1), walls[0]);
  const castle = made.stamps.filter((o) => set(o) === "id-castles");
  assert.equal(castle.length, 1);
  assert.ok(Math.hypot(castle[0].x - 0.5, castle[0].y * ASPECT - 0.375) < 0.09);
  assert.ok(made.stamps.some((o) => set(o) === "id-gates"));
  const houses = made.stamps.filter((o) =>
    ["id-houses", "id-cottages", "id-towers"].includes(set(o)),
  );
  assert.ok(houses.length > 40, `${houses.length}`);
  const clear = obstacles(
    {
      layers: [{ id: "s", visible: true, objects: streets }],
    },
    ASPECT,
  );
  for (const o of houses) {
    const c = middle(o);
    assert.ok(!clear(c.x, c.y, o.size * 0.2));
    assert.ok(Math.hypot(c.x - 0.5, c.y - 0.375) < r);
  }
  const plain = buildCity(
    circle(0.5, 0.375, r),
    { ...city, streets: 0, walls: false, landmark: null },
    open,
    4,
  );
  assert.equal(plain.lines.length, 0);
  assert.ok(plain.stamps.every((o) => set(o) !== "id-gates"));
  // Too small for one house, or no area at all.
  assert.equal(
    buildCity(circle(0.5, 0.4, 0.004), city, open, 4).stamps.length,
    0,
  );
  assert.equal(buildCity(across.slice(0, 2), city, open, 4).stamps.length, 0);
});

test("what the brushes make is a valid map", () => {
  const square = circle(0.5, 0.375, 0.2),
    objects = [
      buildCity(square, city, open, 8),
      growForest(across, forest, open, 8),
      raiseMountains(across, mountains, open, 8),
    ].flatMap((m) => [...m.lines, ...m.stamps]);
  const project = {
    id: "p",
    name: "p",
    width: 2048,
    height: 1536,
    tileCols: 32,
    tileRows: 24,
    resolutionTier: "medium",
    aspect: "landscape",
    createdAt: 1,
    updatedAt: 1,
    background: "#ffffff",
    showGrid: false,
    snapToGrid: false,
    gridSize: 0.05,
    layers: [
      { id: "l", name: "l", visible: true, locked: false, opacity: 1, objects },
    ],
  };
  assert.doesNotThrow(() => validateProject(project));
  assert.ok(lineSet("lb:castleWall") && stampFromSet(lineSet("lb:castleWall")));
});

test("remembered settings are put right, and mixes grow by one set", () => {
  assert.deepEqual(readSmart(null), SMART_DEFAULTS);
  const s = readSmart({
    kind: "city",
    forest: { area: 99, density: "x", trees: [] },
    city: { landmark: null, walls: false, buildings: [{ set: 3 }] },
  });
  assert.equal(s.kind, "city");
  assert.equal(s.forest.area, 0.5);
  assert.equal(s.forest.density, forest.density);
  assert.deepEqual(s.forest.trees, forest.trees);
  assert.equal(s.city.landmark, null);
  assert.deepEqual(s.city.buildings, city.buildings);
  const more = addToMix(forest.trees, "id-palms");
  assert.equal(more.length, forest.trees.length + 1);
  assert.equal(addToMix(more, "id-palms"), more);
});

test("a big stroke is ready quickly", () => {
  const from = performance.now();
  growForest(across, { ...forest, area: 0.5, density: 1 }, open, 1);
  buildCity(circle(0.5, 0.375, 0.35), { ...city, size: 0.3 }, open, 1);
  raiseMountains(across, mountains, open, 1);
  assert.ok(performance.now() - from < 3000);
});
