import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_MM_GLOBE,
  boxIssues,
  goreCentres,
  mapPointAt,
  offsetAvoiding,
  placement,
  polarZones,
  printedWidth,
  seams,
  validGlobe,
  wrapDegrees,
} from "../features/mapmaker/globe/guides.ts";
import { validateProject } from "../features/mapmaker/validation.ts";
import { createProject } from "../features/mapmaker/domain.ts";

const close = (a, b, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const world = placement(2048, 1024, "contain");

test("a 2:1 map covers the whole globe", () => {
  assert.deepEqual(world, { u0: 0, u1: 1, v0: 0, v1: 1 });
  // Even when it would be stretched: it already fits.
  assert.deepEqual(placement(2000, 1000, "stretch"), world);
});

test("cut lines are where the print studio cuts its gores", () => {
  // Gore i starts at u = i / gores + offset / 360 (studio render worker).
  const cuts = seams(world, { ...DEFAULT_MM_GLOBE, gores: 12 });
  assert.equal(cuts.length, 12);
  cuts.forEach((x, i) => close(x, i / 12));
  // An offset turns them all, wrapping round the map's edge.
  const turned = seams(world, { ...DEFAULT_MM_GLOBE, gores: 4, offset: 45 });
  assert.deepEqual(
    turned.map((x) => Math.round(x * 1000) / 1000),
    [0.125, 0.375, 0.625, 0.875],
  );
  // Gores are numbered at their middles, 1-based like the studio's.
  const centres = goreCentres(world, { ...DEFAULT_MM_GLOBE, gores: 4 });
  assert.deepEqual(
    centres.map((c) => [c.n, c.x]),
    [
      [1, 0.125],
      [2, 0.375],
      [3, 0.625],
      [4, 0.875],
    ],
  );
});

test("a narrow map kept in proportion only meets the cut lines it reaches", () => {
  // 1:1 map: half the way round, centred (longitudes −90…90).
  const p = placement(1000, 1000, "contain");
  close(p.u0, 0.25);
  close(p.u1, 0.75);
  assert.deepEqual([p.v0, p.v1], [0, 1]);
  const cuts = seams(p, { ...DEFAULT_MM_GLOBE, gores: 8 });
  // u = 0.25, 0.375, 0.5, 0.625, 0.75 → the map's edges and three inside.
  assert.deepEqual(
    cuts.map((x) => Math.round(x * 1000) / 1000),
    [0, 0.25, 0.5, 0.75, 1],
  );
  // Stretched, it goes all the way round: every cut crosses it.
  const stretched = placement(1000, 1000, "stretch");
  assert.equal(seams(stretched, { ...DEFAULT_MM_GLOBE, gores: 8 }).length, 8);
});

test("polar zones start at 60° and 75°", () => {
  const zones = polarZones(world);
  assert.deepEqual(
    zones.map((z) => [z.hemisphere, z.level]),
    [
      ["north", "pole"],
      ["north", "squeezed"],
      ["south", "squeezed"],
      ["south", "pole"],
    ],
  );
  close(zones[0].y0, 0);
  close(zones[0].y1, 15 / 180);
  close(zones[1].y1, 30 / 180);
  close(zones[3].y1, 1);
  // Printed detail: full at the equator, half at 60°, none at the poles.
  close(printedWidth(0.5, world), 1);
  close(printedWidth(30 / 180, world), 0.5);
  close(printedWidth(0, world), 0, 1e-12);
});

test("a wide map kept in proportion never reaches the poles", () => {
  // 4:1: all the way round, between about 45°N and 45°S.
  const p = placement(4000, 1000, "contain");
  assert.deepEqual([p.u0, p.u1], [0, 1]);
  close(p.v0, 0.25);
  close(p.v1, 0.75);
  assert.deepEqual(polarZones(p), []);
});

test("texts are checked against cut lines and the poles", () => {
  const cuts = seams(world, DEFAULT_MM_GLOBE),
    zones = polarZones(world),
    at = (x0, x1, y0, y1) => ({ x0, x1, y0, y1 });
  // Middle of a gore, near the equator: fine.
  assert.deepEqual(boxIssues(at(0.1, 0.15, 0.45, 0.5), cuts, zones), []);
  // Across the cut at 1/12.
  assert.deepEqual(boxIssues(at(0.05, 0.12, 0.45, 0.5), cuts, zones), ["seam"]);
  // Only touching it: not split.
  assert.deepEqual(boxIssues(at(1 / 12, 0.12, 0.45, 0.5), cuts, zones), []);
  // Near a pole, and both.
  assert.deepEqual(boxIssues(at(0.1, 0.15, 0.12, 0.14), cuts, zones), [
    "squeezed",
  ]);
  assert.deepEqual(boxIssues(at(0.05, 0.12, 0.01, 0.03), cuts, zones), [
    "seam",
    "pole",
  ]);
});

test("an offset can be found that frees split texts", () => {
  const split = [{ x0: 0.07, x1: 0.1, y0: 0.4, y1: 0.45 }];
  const offset = offsetAvoiding(split, world, DEFAULT_MM_GLOBE);
  assert.notEqual(offset, null);
  const cuts = seams(world, { ...DEFAULT_MM_GLOBE, offset });
  assert.deepEqual(boxIssues(split[0], cuts, []), []);
  // The nearest such offset: under half a gore away.
  assert.ok(Math.abs(offset) <= 15);
  // A text wider than a gore can't be freed.
  assert.equal(
    offsetAvoiding(
      [{ x0: 0.1, x1: 0.3, y0: 0.4, y1: 0.45 }],
      world,
      DEFAULT_MM_GLOBE,
    ),
    null,
  );
  close(wrapDegrees(190), -170);
  close(wrapDegrees(-190), 170);
  close(wrapDegrees(180), 180);
});

test("a point picked on the globe is found on the map", () => {
  assert.deepEqual(mapPointAt(0.5, 0.5, world), { x: 0.5, y: 0.5 });
  const narrow = placement(1000, 1000, "contain");
  assert.deepEqual(mapPointAt(0.5, 0.25, narrow), { x: 0.5, y: 0.25 });
  // The sea around a contained map isn't the map.
  assert.equal(mapPointAt(0.1, 0.5, narrow), null);
});

test("globe settings are validated like the print studio's limits", () => {
  assert.deepEqual(validGlobe({ gores: 24, offset: -12.5, fit: "stretch" }), {
    gores: 24,
    offset: -12.5,
    fit: "stretch",
  });
  for (const bad of [
    { gores: 13, offset: 0, fit: "contain" },
    { gores: 4, offset: 0, fit: "contain" },
    { gores: 74, offset: 0, fit: "contain" },
    { gores: 12, offset: 200, fit: "contain" },
    { gores: 12, offset: 0, fit: "zoom" },
    { gores: "12", offset: 0, fit: "contain" },
    null,
  ])
    assert.equal(validGlobe(bad), undefined, JSON.stringify(bad));

  // A map file carries its globe; a broken one is refused.
  const project = createProject({
    name: "World",
    resolutionTier: "medium",
    aspect: "landscape",
    cols: 40,
    rows: 30,
  });
  assert.doesNotThrow(() =>
    validateProject({
      ...project,
      globe: { gores: 18, offset: 5, fit: "contain" },
    }),
  );
  assert.throws(() =>
    validateProject({
      ...project,
      globe: { gores: 7, offset: 0, fit: "contain" },
    }),
  );
});
