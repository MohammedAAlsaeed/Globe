/**
 * The built-in templates drawn from a seed: a fantasy world, a walled city
 * and an antique (portolan-style) chart. Like the Earth, every coast,
 * river, street, wall, stamp and name is an ordinary object the person can
 * change, erase or build on — a starting point, not a picture.
 *
 * They take the size and shape chosen in "Create a map" and lay themselves
 * out for it (a portrait city, a wide fantasy world). The same seed always
 * builds the same map (the card thumbnails use a fixed one); a new map gets
 * a fresh seed, so no two start the same.
 *
 * Pure (no DOM): the same functions run in the editor and in the tests.
 */
import { createProject, createLayer } from "../domain";
import { coastStyle } from "../brush/coastStyles";
import { DEFAULT_SOURCE } from "../brush/presets";
import type {
  AspectPreset,
  LandSettings,
  MMLand,
  MMLayer,
  MMLine,
  MMObject,
  MMProject,
  MMStamp,
  MMText,
  NaturalEdge,
  ResolutionTier,
} from "../types";
import {
  labelLook,
  land,
  line,
  lineLook,
  lineStyle,
  stamp,
  text,
  type Pt,
} from "./parts";

export const BUILTIN_TEMPLATES = ["fantasy", "city", "antique"] as const;
export type BuiltinTemplate = (typeof BUILTIN_TEMPLATES)[number];
export const isBuiltinTemplate = (id: string): id is BuiltinTemplate =>
  (BUILTIN_TEMPLATES as readonly string[]).includes(id);

/** The layers a template makes, bottom to top (names in the UI language). */
export const TEMPLATE_LAYERS = [
  "water",
  "decor",
  "land",
  "terrain",
  "roads",
  "places",
  "names",
] as const;
export type TemplateLayer = (typeof TEMPLATE_LAYERS)[number];

export interface TemplateOptions {
  name: string;
  resolutionTier: ResolutionTier;
  aspect: AspectPreset;
  cols: number;
  rows: number;
  /** Language of the names on the map. */
  lang: "ar" | "en";
  /** Same seed, same map. Unset: a new one. */
  seed?: number;
  layerNames: Record<TemplateLayer, string>;
}

/** The fixed seed of the card thumbnails (and the tests). */
export const THUMB_SEED = 20261205;

export function buildTemplateProject(
  id: BuiltinTemplate,
  o: TemplateOptions,
): MMProject {
  const base = createProject(o),
    seed = (o.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0,
    ctx: Ctx = {
      rnd: mulberry32(seed),
      A: base.height / base.width,
      lang: o.lang,
    };
  const built =
    id === "city" ? city(ctx) : id === "antique" ? antique(ctx) : fantasy(ctx);
  const named = (k: TemplateLayer, objects: MMObject[]): MMLayer => ({
    ...createLayer(
      o.layerNames[k],
      k === "water" || k === "land" ? k : "custom",
    ),
    objects,
  });
  const layers: MMLayer[] = [];
  for (const k of TEMPLATE_LAYERS) {
    const objects = built.objects[k] ?? [];
    if (k === "land")
      layers.push({
        ...named("land", objects),
        coast: built.coast,
        land: built.land,
      });
    else if (k === "water" || objects.length) layers.push(named(k, objects));
  }
  return {
    ...base,
    name: o.name.trim() || base.name,
    background: built.background,
    layers,
  };
}

// ---- shared -------------------------------------------------------------------------------
interface Ctx {
  rnd: () => number;
  /** Map height / width: distances are measured in map widths. */
  A: number;
  lang: "ar" | "en";
}
interface Built {
  background: string;
  coast: MMLayer["coast"];
  land: LandSettings;
  objects: Partial<Record<TemplateLayer, MMObject[]>>;
}

/** Small, fast, seedable (public domain). */
export function mulberry32(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (r: () => number, a: number, b: number) => a + (b - a) * r();
const pick = <T>(r: () => number, list: readonly T[]) =>
  list[Math.floor(r() * list.length) % list.length];
const clamp = (v: number, a = 0.01, b = 0.99) => Math.max(a, Math.min(b, v));

/** Distance between two map points, in map widths. */
const dist = (c: Ctx, a: Pt, b: Pt) => Math.hypot(a.x - b.x, (a.y - b.y) * c.A);

/** A point `d` map widths from `p` at angle `a`. */
const toward = (c: Ctx, p: Pt, a: number, d: number): Pt => ({
  x: p.x + Math.cos(a) * d,
  y: p.y + (Math.sin(a) * d) / c.A,
});

/** A rounded, wobbly outline: an island, a continent, a lake. */
function blob(c: Ctx, at: Pt, r: number, wobble = 0.35, n = 64): Pt[] {
  const waves = [2, 3, 4, 5, 7].map((k) => ({
    k,
    a: (wobble * c.rnd()) / Math.sqrt(k),
    p: c.rnd() * Math.PI * 2,
  }));
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    let f = 1;
    for (const w of waves) f += w.a * Math.sin(w.k * t + w.p);
    const q = toward(c, at, t, r * Math.max(0.35, f));
    out.push({ x: clamp(q.x), y: clamp(q.y) });
  }
  return out;
}

/** Ray casting, in map fractions. */
export function insidePolygon(p: Pt, poly: Pt[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

/** Distance from a point to a polyline, in map widths. */
function distToLine(c: Ctx, p: Pt, pts: Pt[]) {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = { x: pts[i].x, y: pts[i].y * c.A },
      b = { x: pts[i + 1].x, y: pts[i + 1].y * c.A },
      q = { x: p.x, y: p.y * c.A },
      dx = b.x - a.x,
      dy = b.y - a.y,
      len = dx * dx + dy * dy || 1,
      t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / len));
    best = Math.min(best, Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy));
  }
  return best;
}

/** Random points that keep apart (`gap`, map widths) and pass `ok`. */
function scatter(
  c: Ctx,
  count: number,
  gap: number,
  ok: (p: Pt) => boolean,
  area: { x0: number; x1: number; y0: number; y1: number } = {
    x0: 0.03,
    x1: 0.97,
    y0: 0.03,
    y1: 0.97,
  },
  taken: Pt[] = [],
): Pt[] {
  const out: Pt[] = [];
  for (let tries = 0; out.length < count && tries < count * 60; tries++) {
    const p = {
      x: between(c.rnd, area.x0, area.x1),
      y: between(c.rnd, area.y0, area.y1),
    };
    if (!ok(p)) continue;
    if ([...taken, ...out].some((q) => dist(c, p, q) < gap)) continue;
    out.push(p);
  }
  return out;
}

/** Lower on the map is drawn in front (side-view art overlaps properly). */
const byDepth = (list: MMStamp[]) => [...list].sort((a, b) => a.y - b.y);

/** A name, in the map's language. */
type Name = { en: string; ar: string };
const say = (c: Ctx, n: Name) => (c.lang === "ar" ? n.ar : n.en);

/** Names drawn without repeats. */
function namer(c: Ctx, list: readonly Name[]) {
  const left = [...list];
  return () => {
    const i = Math.floor(c.rnd() * left.length) % Math.max(1, left.length);
    return say(c, left.splice(i, 1)[0] ?? list[0]);
  };
}

const NATURAL: NaturalEdge = { roughness: 0.55, detail: 0.7 };

// ---- a fantasy world ----------------------------------------------------------------------
const REALMS: Name[] = [
  { en: "Eldoria", ar: "إلدوريا" },
  { en: "Varnhold", ar: "فارنهولد" },
  { en: "Qamarin", ar: "قمرين" },
  { en: "Sundrel", ar: "سندريل" },
  { en: "Azhara", ar: "أزهارا" },
];
const SEAS: Name[] = [
  { en: "Sea of Glass", ar: "بحر الزجاج" },
  { en: "Amber Sea", ar: "بحر الكهرمان" },
  { en: "The Quiet Deep", ar: "العمق الساكن" },
  { en: "Sea of Storms", ar: "بحر العواصف" },
  { en: "Pearl Bay", ar: "خليج اللؤلؤ" },
];
const TOWNS: Name[] = [
  { en: "Highwatch", ar: "المرقب" },
  { en: "Brightwater", ar: "عين صافية" },
  { en: "Oakhaven", ar: "ملاذ البلوط" },
  { en: "Saltmere", ar: "الملاحة" },
  { en: "Dunmoor", ar: "التلّ الأخضر" },
  { en: "Stonebridge", ar: "جسر الحجر" },
  { en: "Mirrorfen", ar: "المرآة" },
];
const RANGES: Name[] = [
  { en: "Spine of the World", ar: "عمود العالم" },
  { en: "Ashen Peaks", ar: "قمم الرماد" },
  { en: "Thunder Mountains", ar: "جبال الرعد" },
];

/** The land's outlines and where the rest may go. */
interface Lands {
  shapes: Pt[][];
  lakes: Pt[][];
  objects: MMLand[];
  onLand: (p: Pt) => boolean;
}
function continents(
  c: Ctx,
  spots: { at: Pt; r: number }[],
  islands: number,
): Lands {
  const scale = Math.min(1, c.A / 0.62),
    shapes = spots.map((s) => blob(c, s.at, s.r * scale)),
    inAny = (p: Pt) => shapes.some((s) => insidePolygon(p, s));
  const isles = scatter(
    c,
    islands,
    0.07,
    (p) => !inAny(p) && shapes.every((s) => distToLine(c, p, s) > 0.05),
    { x0: 0.08, x1: 0.92, y0: 0.1, y1: 0.9 },
  );
  for (const p of isles)
    shapes.push(blob(c, p, between(c.rnd, 0.012, 0.028) * scale, 0.5, 32));
  // A lake in the largest land.
  const main = shapes[0],
    lakeAt = scatter(
      c,
      1,
      0,
      (p) => insidePolygon(p, main) && distToLine(c, p, main) > 0.07,
      {
        x0: 0.1,
        x1: 0.9,
        y0: 0.1,
        y1: 0.9,
      },
    )[0],
    lakes = lakeAt ? [blob(c, lakeAt, 0.025 * scale, 0.3, 32)] : [];
  const objects = [
    ...shapes.map((s) => land(s, false, NATURAL)),
    ...lakes.map((s) => land(s, true, NATURAL)),
  ];
  const onLand = (p: Pt) =>
    shapes.some((s) => insidePolygon(p, s)) &&
    !lakes.some((s) => insidePolygon(p, s));
  return { shapes, lakes, objects, onLand };
}

/** How far `p` is inside the land (0 at the coast), in map widths. */
const depth = (c: Ctx, L: Lands, p: Pt) =>
  L.onLand(p)
    ? Math.min(...L.shapes.concat(L.lakes).map((s) => distToLine(c, p, s)))
    : 0;

/** From `from`, away from `centre`, wandering, until the sea. */
function riverFrom(c: Ctx, L: Lands, from: Pt, centre: Pt): Pt[] {
  let a = Math.atan2((from.y - centre.y) * c.A, from.x - centre.x);
  const pts = [from];
  let p = from;
  for (let i = 0; i < 40; i++) {
    a += between(c.rnd, -0.45, 0.45);
    p = toward(c, p, a, 0.018);
    pts.push({ x: clamp(p.x), y: clamp(p.y) });
    if (!L.onLand(p)) break;
  }
  return pts;
}

function fantasy(c: Ctx): Built {
  const L = continents(
    c,
    [
      { at: { x: 0.38, y: 0.52 }, r: 0.2 },
      { at: { x: 0.8, y: 0.3 }, r: 0.1 },
      { at: { x: 0.78, y: 0.76 }, r: 0.075 },
    ],
    6,
  );
  const main = L.shapes[0],
    centre = { x: 0.38, y: 0.52 },
    deep = (p: Pt, d: number) => depth(c, L, p) > d;

  // A mountain range across the main land, snow on the highest.
  const ridgeAngle = between(c.rnd, -0.6, 0.6),
    ridge: Pt[] = [];
  for (let t = -0.15; t <= 0.15; t += 0.022) {
    const p = toward(c, centre, ridgeAngle, t),
      q = toward(c, p, ridgeAngle + Math.PI / 2, between(c.rnd, -0.018, 0.018));
    if (deep(q, 0.03)) ridge.push(q);
  }
  const mountains = ridge.map((p, i) =>
    stamp(
      i % 4 === 2 ? "id-snowPeaks" : i % 2 ? "id-sharpPeaks" : "id-peaks",
      Math.floor(c.rnd() * 4),
      p.x,
      p.y,
      between(c.rnd, 0.55, 0.8),
      { flipX: c.rnd() < 0.5 },
    ),
  );
  const nearRidge = (p: Pt) => ridge.some((q) => dist(c, p, q) < 0.04);

  // Woods: a few clusters of broadleaf and pine.
  const trees: MMStamp[] = [];
  const groves = scatter(c, 4, 0.12, (p) => deep(p, 0.04) && !nearRidge(p));
  groves.forEach((g, gi) => {
    for (const p of scatter(
      c,
      12,
      0.012,
      (q) => deep(q, 0.015) && !nearRidge(q) && dist(c, q, g) < 0.06,
      { x0: g.x - 0.08, x1: g.x + 0.08, y0: g.y - 0.1, y1: g.y + 0.1 },
    ))
      trees.push(
        stamp(
          gi % 2 ? "id-pineWoods" : "id-groves",
          Math.floor(c.rnd() * 4),
          p.x,
          p.y,
          0.6,
        ),
      );
  });
  const busy = [...ridge, ...trees.map((t) => ({ x: t.x, y: t.y }))];

  // A capital and its towns, joined by roads; rivers to the sea.
  const sites = scatter(
    c,
    5,
    0.11,
    (p) => deep(p, 0.025) && busy.every((q) => dist(c, p, q) > 0.03),
  );
  const townName = namer(c, TOWNS),
    places: (MMStamp | MMText)[] = [],
    names: MMText[] = [];
  sites.forEach((p, i) => {
    const capital = i === 0,
      s = stamp(
        capital ? "id-castles" : "id-villages",
        i,
        p.x,
        p.y,
        capital ? 0.8 : 0.7,
      ),
      dy = capital ? 0.03 : 0.024,
      label: MMText = {
        ...text(
          townName(),
          p.x,
          p.y + dy / c.A,
          labelLook(
            capital ? "capital" : "city",
            capital ? 0.016 : 0.012,
            c.lang,
          ),
          capital ? "t:capital" : "t:city",
        ),
        attach: { to: s.id, dx: 0, dy: dy / c.A },
      };
    places.push(s, label);
  });
  const roads: MMLine[] = [];
  const road = lineStyle("tradeRoute");
  for (let i = 1; i < sites.length; i++) {
    const a = sites[0],
      b = sites[i],
      mid = toward(
        c,
        { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        Math.atan2((b.y - a.y) * c.A, b.x - a.x) + Math.PI / 2,
        between(c.rnd, -0.03, 0.03),
      );
    if (L.onLand(mid))
      roads.push(line([a, mid, b], road, "p:tradeRoute", { smooth: true }));
  }
  const riverLook = lineStyle("river"),
    rivers = ridge
      .filter((_, i) => i % 3 === 1)
      .slice(0, 3)
      .map((p) =>
        line(riverFrom(c, L, p, centre), riverLook, "p:river", {
          smooth: true,
        }),
      )
      .filter((r) => r.nodes.length > 3);

  // The sea: ships, waves, a whirlpool and a compass.
  const sea = (p: Pt) =>
    !L.onLand(p) && L.shapes.every((s) => distToLine(c, p, s) > 0.035);
  const water: MMStamp[] = [
    ...scatter(c, 3, 0.15, sea).map((p, i) =>
      stamp("id-ships", i, p.x, p.y, 0.8, { flipX: c.rnd() < 0.5 }),
    ),
    ...scatter(c, 6, 0.1, sea).map((p, i) =>
      stamp("waves", i, p.x, p.y, 1.1, { rotation: between(c.rnd, -10, 10) }),
    ),
    ...scatter(c, 1, 0, sea).map((p) => stamp("whirlpool", 0, p.x, p.y)),
  ];
  const corner = scatter(c, 1, 0, sea, {
    x0: 0.82,
    x1: 0.94,
    y0: 0.06,
    y1: 0.2,
  })[0];
  if (corner)
    water.push(
      stamp("classic-compass", 0, corner.x, corner.y, 1.4, {
        ink: "#2a2118",
        fill: "#efe2c2",
      }),
    );

  // Names: the realm, its seas and its mountains.
  const realm = namer(c, REALMS),
    seaName = namer(c, SEAS);
  names.push(
    text(
      realm(),
      centre.x,
      centre.y - 0.07 / c.A,
      labelLook("empire", 0.032, c.lang, { letterSpacing: 0.35 }),
      "t:empire",
    ),
  );
  for (const p of scatter(
    c,
    2,
    0.3,
    (q) => sea(q) && distToLine(c, q, main) > 0.07,
  ))
    names.push(
      text(seaName(), p.x, p.y, labelLook("ocean", 0.02, c.lang), "t:ocean"),
    );
  if (ridge.length > 2) {
    const mid = ridge[Math.floor(ridge.length / 2)];
    names.push(
      text(
        say(c, pick(c.rnd, RANGES)),
        mid.x,
        mid.y + 0.045 / c.A,
        labelLook("mountains", 0.013, c.lang),
        "t:mountains",
        (ridgeAngle * 180) / Math.PI,
      ),
    );
  }

  return {
    background: "#2c5678",
    coast: coastStyle("classic"),
    land: { base: { ...DEFAULT_SOURCE, type: "texture", texture: "grass" } },
    objects: {
      land: L.objects,
      terrain: byDepth([...mountains, ...trees]),
      roads: [...rivers, ...roads],
      places: [...water, ...places],
      names,
    },
  };
}

// ---- a walled city ------------------------------------------------------------------------
const QUARTERS: Name[] = [
  { en: "Old Market", ar: "السوق القديم" },
  { en: "Scholars' Quarter", ar: "حيّ العلماء" },
  { en: "River Gate", ar: "باب النهر" },
  { en: "The Gardens", ar: "البساتين" },
  { en: "Weavers' Row", ar: "حيّ النسّاجين" },
  { en: "Citadel Hill", ar: "تلّ القلعة" },
];
const CITIES: Name[] = [
  { en: "Madinat al-Nur", ar: "مدينة النور" },
  { en: "Qasr al-Bahr", ar: "قصر البحر" },
  { en: "Dar as-Salam", ar: "دار السلام" },
];
const RIVERS: Name[] = [
  { en: "River Zahra", ar: "نهر الزهراء" },
  { en: "Silver River", ar: "النهر الفضّي" },
];

function city(c: Ctx): Built {
  const R = 0.22 * Math.min(1, c.A / 0.75),
    C = { x: 0.5, y: 0.4 },
    // The river: along the bottom, a gentle curve.
    phase = c.rnd() * Math.PI * 2,
    riverY = (x: number) => 0.82 + 0.03 * Math.sin(x * Math.PI * 2.2 + phase),
    half = 0.03 / c.A,
    bank = (s: number) => {
      const pts: Pt[] = [];
      for (let i = 0; i <= 40; i++) {
        const x = i / 40;
        pts.push({ x, y: clamp(riverY(x) + s * half, 0, 1) });
      }
      return pts;
    },
    inRiver = (p: Pt) => Math.abs(p.y - riverY(p.x)) < half + 0.012 / c.A;
  const ground = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    riverShape = [...bank(-1), ...bank(1).reverse()];

  // The wall: an irregular ring, towers at its corners.
  const corners = 11,
    turn0 = c.rnd() * Math.PI * 2,
    wall: Pt[] = [];
  for (let i = 0; i < corners; i++)
    wall.push(
      toward(
        c,
        C,
        turn0 + (i / corners) * Math.PI * 2,
        R * between(c.rnd, 0.9, 1.05),
      ),
    );
  const insideWall = (p: Pt) => insidePolygon(p, wall);

  // Streets: four main ones from the square out through the gates, on into
  // the country; a ring inside the wall.
  const streets: MMLine[] = [],
    lanes: Pt[][] = [],
    paved = lineStyle("pavedRoad"),
    lane = {
      ...paved,
      stroke: { ...paved.stroke, width: 0.0032, casing: 0.0008 },
    },
    dirt = lineStyle("dirtRoad"),
    bridges: MMStamp[] = [];
  const square = 0.035;
  for (let k = 0; k < 4; k++) {
    const a = turn0 + Math.PI / corners + (k * Math.PI) / 2,
      out: Pt[] = [];
    for (let d = square; d <= 1.2; d += 0.04) {
      const p = toward(c, C, a + Math.sin(d * 9) * 0.04, d);
      out.push(p);
      if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) break;
    }
    const clipped = out.map((p) => ({
        x: clamp(p.x, 0, 1),
        y: clamp(p.y, 0, 1),
      })),
      inner = clipped.filter((p) => dist(c, p, C) <= R * 1.05),
      outer = clipped.filter((p) => dist(c, p, C) >= R * 0.9);
    lanes.push(clipped);
    if (inner.length > 1)
      streets.push(line(inner, paved, "p:pavedRoad", { smooth: true }));
    if (outer.length > 1) {
      streets.push(line(outer, dirt, "p:dirtRoad", { smooth: true }));
      // A bridge where the road meets the river.
      for (let i = 0; i + 1 < outer.length; i++) {
        const s0 = outer[i].y - riverY(outer[i].x),
          s1 = outer[i + 1].y - riverY(outer[i + 1].x);
        if (s0 < 0 !== s1 < 0) {
          const t = s0 / (s0 - s1),
            x = outer[i].x + (outer[i + 1].x - outer[i].x) * t;
          bridges.push(stamp("classic-bridge", 0, x, riverY(x), 0.7));
          break;
        }
      }
    }
  }
  const ring: Pt[] = [];
  for (let i = 0; i < 24; i++)
    ring.push(toward(c, C, (i / 24) * Math.PI * 2, R * 0.58));
  streets.push(line(ring, lane, "p:pavedRoad", { closed: true, smooth: true }));
  lanes.push([...ring, ring[0]]);
  for (let k = 0; k < 4; k++) {
    const a = turn0 + Math.PI / corners + Math.PI / 4 + (k * Math.PI) / 2,
      pts = [toward(c, C, a, R * 0.58), toward(c, C, a + 0.05, R * 0.95)];
    streets.push(line(pts, lane, "p:pavedRoad"));
    lanes.push(pts);
  }
  const offStreet = (p: Pt, gap: number) =>
    lanes.every((l) => distToLine(c, p, l) > gap);

  // Houses fill the blocks; the mosque and the market keep the square.
  const landmarks = [
    stamp("id-mosques", 0, C.x + 0.05, C.y - 0.04 / c.A, 0.7),
    stamp("id-forts", 1, wall[0].x, wall[0].y, 0.75),
  ];
  const houses = scatter(
    c,
    170,
    0.017,
    (p) =>
      insideWall(p) &&
      offStreet(p, 0.011) &&
      dist(c, p, C) > square + 0.01 &&
      distToLine(c, p, [...wall, wall[0]]) > 0.012 &&
      landmarks.every((l) => dist(c, p, l) > 0.035),
  ).map((p, i) =>
    stamp(i % 4 ? "id-houses" : "id-cottages", i, p.x, p.y, 0.6, {
      rotation: between(c.rnd, -8, 8),
    }),
  );
  const towers = wall.slice(1).map((p) => stamp("id-towers", 1, p.x, p.y, 0.7));

  // The country outside: orchards, farms, a windmill, boats on the river.
  const country = (p: Pt) =>
    !insideWall(p) &&
    dist(c, p, C) > R * 1.12 &&
    !inRiver(p) &&
    offStreet(p, 0.02);
  const orchards = scatter(c, 60, 0.022, country).map((p, i) =>
    stamp("id-olives", i, p.x, p.y, 0.6),
  );
  const farms = scatter(c, 6, 0.08, country, undefined, orchards).map((p, i) =>
    stamp(
      i % 3 === 0 ? "classic-windmill" : "id-cottages",
      i,
      p.x,
      p.y,
      i % 3 === 0 ? 0.5 : 0.8,
    ),
  );
  const boats = scatter(
    c,
    3,
    0.18,
    (p) => Math.abs(p.y - riverY(p.x)) < half * 0.4,
    { x0: 0.05, x1: 0.95, y0: 0.7, y1: 0.95 },
  ).map((p, i) => stamp("boat", i, p.x, p.y, 0.6, { flipX: i % 2 === 1 }));

  // Names: the city, its quarters, its river.
  const quarter = namer(c, QUARTERS),
    names: MMText[] = [
      text(
        say(c, pick(c.rnd, CITIES)),
        0.5,
        0.06,
        labelLook("cartouche", 0.03, c.lang),
        "t:cartouche",
      ),
      text(
        say(c, pick(c.rnd, RIVERS)),
        0.22,
        riverY(0.22),
        labelLook("river", 0.012, c.lang),
        "t:river",
        (Math.atan2((riverY(0.23) - riverY(0.21)) * c.A, 0.02) * 180) / Math.PI,
      ),
    ];
  for (let k = 0; k < 4; k++) {
    const a =
        turn0 + Math.PI / corners + Math.PI / 4 + (k * Math.PI) / 2 + 0.35,
      p = toward(c, C, a, R * 0.78);
    names.push(
      text(
        quarter(),
        p.x,
        p.y,
        labelLook("village", 0.0105, c.lang),
        "t:village",
      ),
    );
  }

  return {
    background: "#4f7d96",
    coast: { ...coastStyle("minimal"), enabled: true },
    land: { base: { ...DEFAULT_SOURCE, type: "texture", texture: "meadow" } },
    objects: {
      land: [
        land(ground, false),
        land(riverShape, true, { roughness: 0.3, detail: 0.5 }),
      ],
      roads: [
        ...streets,
        line(wall, lineStyle("castleWall"), "p:castleWall", { closed: true }),
      ],
      places: byDepth([
        ...orchards,
        ...farms,
        ...houses,
        ...landmarks,
        ...towers,
        ...bridges,
        ...boats,
      ]),
      names,
    },
  };
}

// ---- an antique chart ---------------------------------------------------------------------
const OLD_SEAS: Name[] = [
  { en: "Mare Tenebrosum", ar: "بحر الظلمات" },
  { en: "Mare Magnum", ar: "البحر الأعظم" },
  { en: "Sinus Aureus", ar: "الخليج الذهبي" },
];
const OLD_LANDS: Name[] = [
  { en: "Terra Incognita", ar: "أرض مجهولة" },
  { en: "Regnum Austrinum", ar: "مملكة الجنوب" },
  { en: "Insulae Fortunatae", ar: "الجزائر الخالدات" },
];
const OLD_TITLES: Name[] = [
  { en: "A New Chart of the Known Seas", ar: "صورة البحار المعروفة" },
  { en: "Tabula Navigationis", ar: "لوح الملاحة" },
];

function antique(c: Ctx): Built {
  const L = continents(
    c,
    [
      { at: { x: 0.28, y: 0.42 }, r: 0.16 },
      { at: { x: 0.74, y: 0.62 }, r: 0.14 },
    ],
    7,
  );
  const ink = "#4a3420",
    rhumb = lineLook({ color: "#6b4a2b", width: 0.0005 }, 0.5),
    wind = lineLook({ color: "#8e3b2a", width: 0.0008 }, 0.6),
    decor: MMObject[] = [];

  // Rhumb lines from two compass roses, out to the frame.
  const roses = [
    { x: 0.5, y: 0.5 },
    ...scatter(
      c,
      1,
      0.3,
      (p) => !L.onLand(p),
      { x0: 0.12, x1: 0.88, y0: 0.15, y1: 0.85 },
      [{ x: 0.5, y: 0.5 }],
    ),
  ];
  for (const r of roses)
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2,
        end = edgeHit(c, r, a);
      decor.push(line([r, end], k % 4 === 0 ? wind : rhumb, null));
    }

  // A double frame.
  const box = (m: number) => {
    const my = m / c.A;
    return [
      { x: m, y: my },
      { x: 1 - m, y: my },
      { x: 1 - m, y: 1 - my },
      { x: m, y: 1 - my },
    ];
  };
  const frame = [
    line(box(0.012), lineLook({ color: ink, width: 0.0022 }, 1), null, {
      closed: true,
    }),
    line(box(0.02), lineLook({ color: ink, width: 0.0007 }, 1), null, {
      closed: true,
    }),
  ];

  // Hills and towns in faded colours, as old ink and wash.
  const faded = {
    saturation: -0.6,
    brightness: 0.06,
    shadow: "none" as const,
  };
  const hills = scatter(c, 18, 0.03, (p) => depth(c, L, p) > 0.025).map(
    (p, i) =>
      stamp(
        i % 3 ? "id-hills" : "id-ranges",
        i,
        p.x,
        p.y,
        i % 3 ? 0.8 : 0.7,
        faded,
      ),
  );
  const towns = scatter(
    c,
    6,
    0.09,
    (p) => depth(c, L, p) > 0.012 && hills.every((h) => dist(c, p, h) > 0.025),
  ).map((p, i) =>
    stamp(i % 2 ? "id-cities" : "id-castles", i, p.x, p.y, 0.6, faded),
  );

  // The sea: ships, a whirlpool, the roses themselves.
  const sea = (p: Pt) =>
    !L.onLand(p) && L.shapes.every((s) => distToLine(c, p, s) > 0.03);
  const marks: MMStamp[] = [
    ...roses.map((r, i) =>
      stamp("classic-compass", 0, r.x, r.y, i ? 1.1 : 1.8, {
        ink,
        fill: "#f1e4c4",
      }),
    ),
    ...scatter(c, 3, 0.18, sea, undefined, roses).map((p, i) =>
      stamp("id-ships", i, p.x, p.y, 0.9, { ...faded, flipX: c.rnd() < 0.5 }),
    ),
    ...scatter(c, 1, 0, sea, undefined, roses).map((p) =>
      stamp("whirlpool", 1, p.x, p.y, 1, { ink: "#6b4a2b" }),
    ),
  ];

  // Names in an old hand.
  const seaName = namer(c, OLD_SEAS),
    landName = namer(c, OLD_LANDS),
    names: MMText[] = [
      text(
        say(c, pick(c.rnd, OLD_TITLES)),
        0.5,
        0.07,
        labelLook("cartouche", 0.026, c.lang),
        "t:cartouche",
      ),
    ];
  for (const p of scatter(
    c,
    2,
    0.3,
    sea,
    { x0: 0.1, x1: 0.9, y0: 0.2, y1: 0.9 },
    roses,
  ))
    names.push(
      text(
        seaName(),
        p.x,
        p.y,
        labelLook("ocean", 0.017, c.lang, { italic: true }),
        "t:ocean",
      ),
    );
  for (const s of L.shapes.slice(0, 2)) {
    const cx = s.reduce((a, p) => a + p.x, 0) / s.length,
      cy = s.reduce((a, p) => a + p.y, 0) / s.length;
    names.push(
      text(landName(), cx, cy, labelLook("gothic", 0.02, c.lang), "t:gothic"),
    );
  }

  return {
    background: "#d9c59b",
    coast: coastStyle("ink"),
    land: {
      base: { ...DEFAULT_SOURCE, type: "texture", texture: "parchment" },
    },
    objects: {
      decor,
      land: L.objects,
      terrain: byDepth(hills),
      places: byDepth([...towns, ...marks]),
      names: [...names, ...frame],
    },
  };
}

/** Where a ray from `p` at angle `a` leaves the map. */
function edgeHit(c: Ctx, p: Pt, a: number): Pt {
  const dx = Math.cos(a),
    dy = Math.sin(a) / c.A;
  let t = Infinity;
  if (dx > 1e-9) t = Math.min(t, (1 - p.x) / dx);
  if (dx < -1e-9) t = Math.min(t, -p.x / dx);
  if (dy > 1e-9) t = Math.min(t, (1 - p.y) / dy);
  if (dy < -1e-9) t = Math.min(t, -p.y / dy);
  return { x: clamp(p.x + dx * t, 0, 1), y: clamp(p.y + dy * t, 0, 1) };
}
