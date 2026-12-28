/**
 * What the smart brushes make of a stroke: a forest along it, a mountain
 * range on it, or a town inside it. The same stroke, settings and seed make
 * the same result; a new seed makes another arrangement.
 *
 * Everything here is measured in map widths on both axes (y runs from 0 to
 * the map's height ÷ width); stamps and lines come out in map fractions.
 * No canvas: what is water comes from `Ground` (./ground).
 */
import { gradientNoise, fbm, mulberry32, smoothstep } from "../brush/noise";
import { fitTrail, simplify, smoothTrail, type Vec } from "../lines/geometry";
import { lineSet } from "../lines/catalog";
import {
  builtinLineStyles,
  factoryLook as lineFactory,
  stampFromSet,
} from "../lines/state";
import { stampSet } from "../stamps/catalog";
import { stampExtent } from "../stamps/geometry";
import { factoryLook, initialStampState, makeStamp } from "../stamps/state";
import type { MMLine, MMStamp } from "../types";
import {
  usable,
  type CitySettings,
  type ForestSettings,
  type Mix,
  type MountainSettings,
} from "./state";

/** The map under the brush. Points and radii in map widths. */
export interface Ground {
  aspect: number;
  /** Water (or nothing at all) at a point. */
  wet: (x: number, y: number) => boolean;
  /** A river, a road, a wall or a building within `r` of a point. */
  taken: (x: number, y: number, r: number) => boolean;
}
export interface Made {
  /** Drawn under the stamps: streets, then walls. */
  lines: MMLine[];
  stamps: MMStamp[];
}
/** One stroke never makes more than this many stamps. */
export const MAX_MADE = 1000;

/** Stamp geometry works in pixels (at least one): a map this wide. */
const PX = 10_000;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---- shared parts -----------------------------------------------------------------------------
function chooser(mix: Mix, rand: () => number) {
  const total = mix.reduce((n, i) => n + i.weight, 0);
  return () => {
    let at = rand() * total;
    for (const i of mix) if ((at -= i.weight) < 0) return i.set;
    return mix[mix.length - 1].set;
  };
}
/** The usual width of a mix's stamps. */
function widthOf(mix: Mix) {
  const total = mix.reduce((n, i) => n + i.weight, 0);
  return mix.reduce(
    (n, i) => n + ((stampSet(i.set)?.size ?? 0) * i.weight) / total,
    0,
  );
}
interface Piece {
  stamp: MMStamp;
  w: number;
  h: number;
}
/** Makes stamps `k` times their set's own size, standing on their base. */
function maker(rand: () => number) {
  const tool = initialStampState();
  return (id: string, k: number): Piece | null => {
    const set = stampSet(id);
    if (!set) return null;
    const look = factoryLook(set),
      stamp = makeStamp(
        {
          ...tool,
          set: id,
          randomVariant: true,
          randomFlip: set.randomFlip,
          rotationJitter: set.rotationJitter,
          look: { ...look, size: look.size * k, pivot: "base" },
        },
        { x: 0, y: 0 },
        rand,
      );
    if (!stamp) return null;
    const { w, h } = stampExtent(stamp, PX);
    return { stamp, w: w / PX, h: h / PX };
  };
}
/** Puts a piece's foot at a point; null where it can't stand. */
function stand(p: Piece, x: number, y: number, g: Ground): MMStamp | null {
  if (x < 0 || x > 1 || y < 0 || y > g.aspect) return null;
  // Its foot is on dry land, and its picture covers no river or road.
  if (
    g.wet(x, y) ||
    g.wet(x - p.w * 0.35, y) ||
    g.wet(x + p.w * 0.35, y) ||
    g.taken(x, y - p.h * 0.1, p.w * 0.32) ||
    g.taken(x, y - p.h * 0.5, p.w * 0.28) ||
    g.taken(x, y - p.h * 0.85, p.w * 0.12)
  )
    return null;
  return { ...p.stamp, x, y: y / g.aspect };
}

function segDist(px: number, py: number, a: Vec, b: Vec) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = dx * dx + dy * dy,
    t = len ? clamp(((px - a.x) * dx + (py - a.y) * dy) / len, 0, 1) : 0;
  return Math.hypot(px - a.x - dx * t, py - a.y - dy * t);
}
export function trailDist(px: number, py: number, trail: Vec[]) {
  let best = Math.hypot(px - trail[0].x, py - trail[0].y);
  for (let i = 1; i < trail.length; i++)
    best = Math.min(best, segDist(px, py, trail[i - 1], trail[i]));
  return best;
}
const lengthOf = (t: Vec[]) => {
  let n = 0;
  for (let i = 1; i < t.length; i++)
    n += Math.hypot(t[i].x - t[i - 1].x, t[i].y - t[i - 1].y);
  return n;
};
/** `n` points evenly spaced along a trail. */
function evenly(t: Vec[], n: number): Vec[] {
  const total = lengthOf(t);
  if (t.length < 2 || !total) return [t[0]];
  const out: Vec[] = [];
  let i = 1,
    before = 0;
  for (let k = 0; k < n; k++) {
    const at = (total * k) / (n - 1);
    let len = Math.hypot(t[i].x - t[i - 1].x, t[i].y - t[i - 1].y);
    while (before + len < at && i < t.length - 1) {
      before += len;
      i++;
      len = Math.hypot(t[i].x - t[i - 1].x, t[i].y - t[i - 1].y);
    }
    const u = len ? clamp((at - before) / len, 0, 1) : 0;
    out.push({
      x: lerp(t[i - 1].x, t[i].x, u),
      y: lerp(t[i - 1].y, t[i].y, u),
    });
  }
  return out;
}
function boxOf(pts: Vec[], by = 0) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0: x0 - by, y0: y0 - by, x1: x1 + by, y1: y1 + by };
}

// ---- forest -----------------------------------------------------------------------------------
export function growForest(
  stroke: Vec[],
  s: ForestSettings,
  g: Ground,
  seed: number,
  room = MAX_MADE,
): Made {
  const trees = usable(s.trees),
    none: Made = { lines: [], stamps: [] },
    max = Math.min(room, MAX_MADE);
  if (!stroke.length || !trees.length || max <= 0) return none;
  const rand = mulberry32(seed),
    pick = chooser(trees, rand),
    make = maker(rand),
    R = s.area / 2,
    trail = simplify(stroke, R * 0.04),
    raw = boxOf(trail, R * 1.25),
    box = {
      x0: Math.max(0, raw.x0),
      y0: Math.max(0, raw.y0),
      x1: Math.min(1, raw.x1),
      y1: Math.min(g.aspect, raw.y1),
    };
  // Rows of trees, closer together downwards: they stand behind each other.
  const ROW = 0.6,
    covered = Math.min(
      Math.max(0, box.x1 - box.x0) * Math.max(0, box.y1 - box.y0),
      (lengthOf(trail) + R * 1.6) * R * 2.2,
    ),
    step = Math.max(
      widthOf(trees) * s.size * lerp(1.25, 0.42, s.density),
      // A huge forest is spaced out rather than cut off.
      Math.sqrt(covered / ROW / max),
      0.002,
    ),
    row = step * ROW;
  const spots: { x: number; y: number; k: number }[] = [];
  for (let j = Math.floor(box.y0 / row); j * row <= box.y1; j++)
    for (let i = Math.floor(box.x0 / step); i * step <= box.x1; i++) {
      const x = (i + (j & 1) / 2 + (rand() - 0.5) * 0.8) * step,
        y = (j + (rand() - 0.5) * 0.8) * row,
        chance = rand(),
        far = trailDist(x, y, trail);
      if (far > R * 1.25) continue;
      // Inside by this much, along an edge that wanders.
      const inside =
        R - far + gradientNoise(x / (R * 0.6), y / (R * 0.6), seed) * R * 0.22;
      if (inside <= 0) continue;
      const depth = smoothstep(0, R * 0.65, inside),
        ground = fbm(x / (R * 0.55), y / (R * 0.55), seed + 77, 2) * 0.5 + 0.5,
        thick =
          smoothstep(s.patchy * 0.45, s.patchy * 0.45 + 0.25, ground) *
          lerp(1 - s.patchy * 0.5, 1, depth);
      if (chance > lerp(1, thick, Math.min(1, s.patchy * 2))) continue;
      spots.push({ x, y, k: lerp(1 - s.edge * 0.65, 1, depth) });
    }
  const stamps: MMStamp[] = [];
  for (const { x, y, k } of spots) {
    if (stamps.length >= max) break;
    const p = make(pick(), s.size * k),
      o = p && stand(p, x, y, g);
    if (o) stamps.push(o);
  }
  return { lines: [], stamps };
}

// ---- mountains --------------------------------------------------------------------------------
export function raiseMountains(
  stroke: Vec[],
  s: MountainSettings,
  g: Ground,
  seed: number,
  room = MAX_MADE,
): Made {
  const peaks = usable(s.peaks),
    hills = usable(s.hills),
    max = Math.min(room, MAX_MADE),
    stamps: MMStamp[] = [],
    placed: { x: number; y: number; w: number; h: number }[] = [];
  if (!stroke.length || !peaks.length || max <= 0) return { lines: [], stamps };
  const rand = mulberry32(seed),
    peak = chooser(peaks, rand),
    make = maker(rand),
    wide = widthOf(peaks) * s.size,
    gap = lerp(1.25, 0.6, s.density);
  let spine = evenly(stroke, 80);
  spine = smoothTrail(spine, 6);
  // A click, or a stroke shorter than a mountain: a small massif.
  if (lengthOf(spine) < wide) {
    const { x, y } = spine[0];
    spine = evenly(
      [
        { x: x - wide * 0.7, y },
        { x: x + wide * 0.7, y },
      ],
      20,
    );
  }
  const L = lengthOf(spine);
  /** The point `t` along the spine, `off` to its side. */
  const at = (t: number, off: number): Vec => {
    const f = clamp(t / L, 0, 1) * (spine.length - 1),
      i = Math.min(spine.length - 2, Math.floor(f)),
      a = spine[i],
      b = spine[i + 1],
      d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return {
      x: lerp(a.x, b.x, f - i) - ((b.y - a.y) / d) * off,
      y: lerp(a.y, b.y, f - i) + ((b.x - a.x) / d) * off,
    };
  };
  /** Tall in the middle of the range, lower towards its ends. */
  const height = (t: number) =>
    lerp(0.5, 1, Math.pow(Math.sin(Math.PI * clamp(t / L, 0.02, 0.98)), 0.65));
  const put = (set: string, k: number, p: Vec, close: number) => {
    if (stamps.length >= max) return;
    const m = make(set, k);
    if (!m) return;
    // Its picture is centred on the spot, so the range lies on the stroke.
    const y = p.y + m.h * 0.4;
    for (const o of placed) {
      const dx = Math.abs(o.x - p.x),
        dy = o.y - y;
      if (
        (dx < (o.w + m.w) * 0.5 * close &&
          Math.abs(dy) < Math.min(o.h, m.h) * 0.3) ||
        // Lost behind a taller one.
        (dx < o.w * 0.25 && dy > 0 && dy + m.h < o.h * 0.95)
      )
        return;
    }
    const o = stand(m, p.x, y, g);
    if (!o) return;
    stamps.push(o);
    placed.push({ x: p.x, y, w: m.w, h: m.h });
  };
  // The main peaks, on the stroke.
  for (let t = wide * 0.3 * rand(); t <= L;) {
    const k = height(t) * lerp(0.85, 1.15, rand());
    put(peak(), s.size * k, at(t, (rand() - 0.5) * s.breadth * 0.2), 0.36);
    t += wide * k * gap * 0.72 * lerp(0.85, 1.15, rand());
  }
  // Lower mountains on both sides of them.
  for (const side of [-1, 1])
    for (let t = wide * rand(); t <= L;) {
      const k = height(t) * lerp(0.42, 0.62, rand());
      put(
        peak(),
        s.size * k,
        at(t, side * s.breadth * lerp(0.18, 0.33, rand())),
        0.5,
      );
      t += wide * k * gap * lerp(1.1, 1.7, rand());
    }
  // Hills around the edge and past both ends.
  if (hills.length && s.foothills > 0) {
    const hill = chooser(hills, rand),
      low = widthOf(hills) * s.size;
    for (const side of [-1, 1])
      for (let t = -low * 0.7; t <= L + low * 0.7;) {
        const k = lerp(0.35, 0.62, rand()),
          p = at(t, side * s.breadth * lerp(0.36, 0.5, rand()));
        const over = t < 0 ? t : t > L ? t - L : 0,
          a = at(clamp(t, 0, L), 0),
          b = at(clamp(t, 0, L) + (t > L / 2 ? -1 : 1) * L * 0.05, 0),
          d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        if (over) {
          p.x = lerp(p.x, a.x, 0.6) + ((a.x - b.x) / d) * Math.abs(over);
          p.y = lerp(p.y, a.y, 0.6) + ((a.y - b.y) / d) * Math.abs(over);
        }
        if (rand() < s.foothills) put(hill(), s.size * k, p, 0.55);
        t += low * k * lerp(0.8, 1.5, rand());
      }
  }
  return { lines: [], stamps };
}

// ---- town -------------------------------------------------------------------------------------
function within(x: number, y: number, poly: Vec[]) {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (
      a.y > y !== b.y > y &&
      x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
    )
      odd = !odd;
  }
  return odd;
}
/** How far a ray from a point inside goes before it leaves the area. */
function reach(c: Vec, angle: number, poly: Vec[]) {
  const dx = Math.cos(angle),
    dy = Math.sin(angle);
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      ex = b.x - a.x,
      ey = b.y - a.y,
      det = ex * dy - ey * dx;
    if (Math.abs(det) < 1e-12) continue;
    const t = (ex * (a.y - c.y) - ey * (a.x - c.x)) / det,
      u = (dx * (a.y - c.y) - dy * (a.x - c.x)) / det;
    if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t);
  }
  return best;
}

export function buildCity(
  outline: Vec[],
  s: CitySettings,
  g: Ground,
  seed: number,
  room = MAX_MADE,
): Made {
  const buildings = usable(s.buildings),
    made: Made = { lines: [], stamps: [] },
    rand = mulberry32(seed),
    make = maker(rand);
  if (outline.length < 3 || !buildings.length) return made;
  // The drawn outline, tidied up and closed.
  const loop = evenly([...outline, outline[0]], 97).slice(0, 96),
    n = loop.length;
  if (n < 3) return made;
  let area = loop;
  for (let k = 0; k < 3; k++)
    area = area.map((p, i) => {
      const a = area[(i + n - 1) % n],
        b = area[(i + 1) % n];
      return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 };
    });
  const ring = [...area, area[0]],
    edge = (x: number, y: number) => trailDist(x, y, ring),
    box = boxOf(area);
  // Its centre: the spot farthest from the walls.
  let centre = { x: 0, y: 0 },
    deep = 0;
  for (let i = 1; i < 24; i++)
    for (let j = 1; j < 24; j++) {
      const x = lerp(box.x0, box.x1, i / 24),
        y = lerp(box.y0, box.y1, j / 24);
      if (!within(x, y, area) || g.wet(x, y)) continue;
      const d = edge(x, y);
      if (d > deep) {
        deep = d;
        centre = { x, y };
      }
    }
  const wide = widthOf(buildings) * s.size;
  if (deep < wide * 0.6) return made;
  const max = Math.min(room, MAX_MADE);

  // ---- streets: from the centre to the gates, and one around it
  const width = clamp(wide * 0.2, 0.0012, 0.006),
    streets: { path: Vec[]; closed: boolean }[] = [],
    gates: Vec[] = [];
  const dry = (path: Vec[]) => path.every((p) => !g.wet(p.x, p.y));
  if (s.streets > 0) {
    const count = Math.round(lerp(2, 7, s.streets)),
      turn = rand() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = turn + ((i + (rand() - 0.5) * 0.3) / count) * Math.PI * 2,
        far = reach(centre, a, area);
      if (!Number.isFinite(far)) continue;
      // A slight bend, straight again at both ends.
      const bend = (rand() - 0.5) * 0.16 * far,
        path = Array.from({ length: 13 }, (_, k) => {
          const u = k / 12,
            off = Math.sin(u * Math.PI) * bend;
          return {
            x: centre.x + Math.cos(a) * far * u - Math.sin(a) * off,
            y: centre.y + Math.sin(a) * far * u + Math.cos(a) * off,
          };
        });
      if (!dry(path)) continue;
      streets.push({ path, closed: false });
      gates.push(path[12]);
    }
    if (s.streets >= 0.3 && deep > wide * 2.6) {
      const far = Array.from({ length: 36 }, (_, i) =>
          reach(centre, (i / 36) * Math.PI * 2, area),
        ),
        path = far.map((_, i) => {
          let sum = 0;
          for (let k = -3; k <= 3; k++) sum += far[(i + k + 36) % 36];
          const r = Math.min((sum / 7) * 0.56, far[i] * 0.8),
            a = (i / 36) * Math.PI * 2;
          return {
            x: centre.x + Math.cos(a) * r,
            y: centre.y + Math.sin(a) * r,
          };
        });
      if (dry(path)) streets.push({ path, closed: true });
    }
  }
  const lineOf = (path: Vec[], closed: boolean) => ({
    id: crypto.randomUUID(),
    kind: "line" as const,
    closed,
    nodes: fitTrail(
      path.map((p) => ({ x: p.x * 2000, y: p.y * 2000 })),
      2000,
      2000 * g.aspect,
      0.2,
      closed,
    ),
  });
  const paved = builtinLineStyles().find((l) => l.id === "p:pavedRoad")!;
  for (const { path, closed } of streets)
    made.lines.push({
      ...lineOf(path, closed),
      ...paved.look,
      stroke: { ...paved.look.stroke, width, casing: width * 0.2 },
      styleId: paved.id,
    });
  const wall = s.walls ? lineSet("lb:castleWall") : undefined,
    thick = wall ? clamp(wide * 0.42, 0.004, 0.016) : 0;
  if (wall)
    made.lines.push({
      ...lineOf(area, true),
      ...lineFactory(),
      mode: "stamp",
      stamp: {
        ...stampFromSet(wall),
        size: thick,
        corners: "continuous",
        seed: seed % 1e6,
      },
      styleId: null,
    });

  // ---- buildings: each keeps its whole picture clear of streets and walls
  const paths = streets.map((v) =>
      v.closed ? [...v.path, v.path[0]] : v.path,
    ),
    placed: { x: number; y: number; w: number; h: number }[] = [];
  /** Centres a piece's picture on a point, if there is room for it. */
  const put = (p: Piece | null, x: number, y: number, close: number) => {
    if (!p || made.stamps.length >= max) return;
    if (!within(x, y, area) || edge(x, y) < p.w * 0.42 + thick / 2) return;
    if (paths.some((t) => trailDist(x, y, t) < p.w * 0.36 + width / 2)) return;
    for (const o of placed)
      if (
        Math.hypot(
          (o.x - x) / ((o.w + p.w) / 2),
          (o.y - y) / ((o.h + p.h) * 0.36),
        ) < close
      )
        return;
    const o = stand(p, x, y + p.h / 2, g);
    if (!o) return;
    made.stamps.push(o);
    placed.push({ x, y, w: p.w, h: p.h });
  };
  const landmark = s.landmark && usable([{ set: s.landmark, weight: 1 }])[0];
  if (landmark && max > 0) {
    // As big as the town can take, on the square where the streets meet.
    const own = stampSet(landmark.set)!.size * s.size,
      p = make(landmark.set, s.size * Math.min(1.7, (deep * 1.1) / own)),
      o = p && stand(p, centre.x, centre.y + p.h * 0.5, g);
    if (p && o) {
      made.stamps.push(o);
      placed.push({ x: centre.x, y: centre.y, w: p.w * 1.1, h: p.h * 1.2 });
    }
  }
  if (wall)
    for (const at of gates) {
      const set = usable([{ set: "id-gates", weight: 1 }])[0],
        p =
          set &&
          make(set.set, clamp((thick * 2.6) / stampSet(set.set)!.size, 0.2, 2)),
        o = p && stand(p, at.x, at.y + p.h * 0.4, g);
      if (p && o && made.stamps.length < max) {
        made.stamps.push(o);
        placed.push({ x: at.x, y: at.y, w: p.w, h: p.h });
      }
    }
  const pick = chooser(buildings, rand),
    close = lerp(1.15, 0.72, s.density),
    /** Larger towards the centre. */
    size = (x: number, y: number) =>
      s.size *
      lerp(0.8, 1.1, clamp(edge(x, y) / deep, 0, 1)) *
      lerp(0.92, 1.08, rand());
  // Along the streets first, facing them on both sides…
  for (const path of paths) {
    const steps = evenly(
      path,
      Math.max(2, Math.ceil(lengthOf(path) / (wide * 0.35))),
    );
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1],
        b = steps[i],
        d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      for (const side of [-1, 1]) {
        const off = side * (width / 2 + wide * lerp(0.42, 0.52, rand())),
          x = b.x - ((b.y - a.y) / d) * off,
          y = b.y + ((b.x - a.x) / d) * off;
        put(make(pick(), size(x, y)), x, y, close);
      }
    }
  }
  // …then the ground between them.
  const step = Math.max(
    wide * lerp(0.8, 0.45, s.density),
    Math.sqrt(((box.x1 - box.x0) * (box.y1 - box.y0)) / 6000),
  );
  for (let y = box.y0; y <= box.y1; y += step * 0.6)
    for (let x = box.x0; x <= box.x1; x += step) {
      const px = x + (rand() - 0.5) * step * 0.7,
        py = y + (rand() - 0.5) * step * 0.4;
      // Fewer towards the edge of a sparse town.
      if (rand() > s.density + 0.3 + 0.7 * (edge(px, py) / deep)) continue;
      put(make(pick(), size(px, py)), px, py, close);
    }
  return made;
}
