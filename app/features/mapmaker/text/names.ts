/**
 * Names on the map as an atlas shows them: each text has a *rank* (continent
 * and ocean, country, region, city, village), the map shows more ranks the
 * closer it is seen, and where two names would overlap only the more
 * important one is drawn.
 *
 * Texts are sized in fractions of the map, so what overlaps is the same at
 * every zoom: only the ranks shown depend on it. Prints and exports show
 * every rank (they are the map at its closest), with the same overlaps
 * settled the same way. Pure functions, no canvas.
 */
import type { MMNames, MMProject, MMText, NameRank } from "../types";
import { stampCenter, stampExtent } from "../stamps/geometry";
import { textGeometry } from "./geometry";
import { shiftText } from "./objects";

/** 0: always shown, whatever overlaps. 1 (first) … 5 (last). */
export const NAME_RANKS: NameRank[] = [0, 1, 2, 3, 4, 5];
export const DEFAULT_NAMES: MMNames = {
  byZoom: false,
  avoid: false,
  detail: 1,
};
/** Zooms (1 = the whole map in view) from which the map's first, second…
 * rank in use is shown. A map with no continents starts at its countries. */
const FROM_ZOOM = [0, 1.2, 1.8, 2.5, 3.3];

const STYLE_RANK: Record<string, NameRank> = {
  cartouche: 0,
  legend: 0,
  continent: 1,
  ocean: 1,
  sea: 1,
  empire: 1,
  country: 2,
  kingdomTitle: 2,
  region: 3,
  mountains: 3,
  capital: 3,
  island: 3,
  forest: 3,
  city: 4,
  river: 4,
  village: 5,
  note: 5,
};
/** The rank a text has unless it is given one: its style's, else its size's. */
export function autoRank(o: Pick<MMText, "styleId" | "size">): NameRank {
  const byStyle = o.styleId?.startsWith("t:")
    ? STYLE_RANK[o.styleId.slice(2)]
    : undefined;
  if (byStyle !== undefined) return byStyle;
  return o.size >= 0.05
    ? 1
    : o.size >= 0.03
      ? 2
      : o.size >= 0.02
        ? 3
        : o.size >= 0.014
          ? 4
          : 5;
}
export const rankOf = (o: MMText): NameRank => o.rank ?? autoRank(o);

/** The last rank shown at a zoom, given the ranks the map uses. */
export function lastRankAt(
  zoom: number,
  detail: number,
  used: Iterable<NameRank>,
): NameRank {
  const ranks = [...new Set(used)].filter((r) => r > 0).sort();
  let last: NameRank = 0;
  ranks.forEach((r, i) => {
    if (zoom * detail >= FROM_ZOOM[i] - 1e-6) last = r;
  });
  return last;
}

// ---- the ground a text covers -----------------------------------------------------------------
/** Boxes [x0, y0, x1, y1, …], both axes in map widths. */
type Boxes = number[];
interface Ground {
  boxes: Boxes;
  /** Around them all. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** How finely letters are boxed, and the air kept around them, in em. */
const CELL = 0.6,
  AIR = 0.12;

const grounds = new WeakMap<MMText, { geo: unknown; ground: Ground }>();
/** The boxes a text's letters fill: a curved or widely spaced name leaves
 * the space between its letters free for smaller ones. */
export function textGround(o: MMText, aspect: number): Ground {
  const geo = textGeometry(o, aspect),
    hit = grounds.get(o);
  if (hit?.geo === geo) return hit.ground;
  const cells = new Map<string, [number, number, number, number]>();
  const cover = (x: number, y: number) => {
    const key = `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`,
      c = cells.get(key);
    if (!c) cells.set(key, [x, y, x, y]);
    else {
      c[0] = Math.min(c[0], x);
      c[1] = Math.min(c[1], y);
      c[2] = Math.max(c[2], x);
      c[3] = Math.max(c[3], y);
    }
  };
  /** Along a straight piece, so long ones leave no hole. */
  const along = (ax: number, ay: number, bx: number, by: number) => {
    const n = Math.min(
      200,
      Math.ceil(Math.hypot(bx - ax, by - ay) / (CELL / 2)),
    );
    for (let i = 1; i <= n; i++)
      cover(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n);
  };
  const { ops, web, bounds } = geo;
  let px = 0,
    py = 0;
  for (let i = 0; i < ops.length;) {
    const op = ops[i],
      n = op === 2 ? 2 : op === 3 ? 3 : op === 4 ? 0 : 1;
    if (n) {
      const x = ops[i + n * 2 - 1],
        y = ops[i + n * 2];
      cover(x, y);
      if (op) along(px, py, x, y);
      px = x;
      py = y;
    }
    i += 1 + n * 2;
  }
  for (const w of web) {
    const [, , , , e, f] = w.m;
    along(e, f - 0.4, e + 1, f - 0.4);
    cover(e, f - 0.85);
    cover(e + 1, f + 0.1);
  }
  if (!cells.size) along(bounds.x0, bounds.y0, bounds.x1, bounds.y1);
  // From em around the anchor into map widths, turned with the text.
  const onPath = o.curveMode === "path" && !!o.path,
    a = onPath ? 0 : (o.rotation * Math.PI) / 180,
    cos = Math.cos(a),
    sin = Math.sin(a),
    ox = onPath ? 0 : o.x,
    oy = onPath ? 0 : o.y * aspect,
    boxes: Boxes = [];
  for (const c of cells.values()) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const [x, y] of [
      [c[0], c[1]],
      [c[2], c[1]],
      [c[0], c[3]],
      [c[2], c[3]],
    ]) {
      const X = ox + (x * cos - y * sin) * o.size,
        Y = oy + (x * sin + y * cos) * o.size;
      x0 = Math.min(x0, X);
      y0 = Math.min(y0, Y);
      x1 = Math.max(x1, X);
      y1 = Math.max(y1, Y);
    }
    const air = AIR * o.size;
    boxes.push(x0 - air, y0 - air, x1 + air, y1 + air);
  }
  const ground = around(boxes);
  grounds.set(o, { geo, ground });
  return ground;
}
function around(boxes: Boxes): Ground {
  const g: Ground = {
    boxes,
    x0: Infinity,
    y0: Infinity,
    x1: -Infinity,
    y1: -Infinity,
  };
  for (let i = 0; i < boxes.length; i += 4) {
    g.x0 = Math.min(g.x0, boxes[i]);
    g.y0 = Math.min(g.y0, boxes[i + 1]);
    g.x1 = Math.max(g.x1, boxes[i + 2]);
    g.y1 = Math.max(g.y1, boxes[i + 3]);
  }
  return g;
}
const moved = (g: Ground, dx: number, dy: number): Ground => ({
  boxes: g.boxes.map((v, i) => v + (i % 2 ? dy : dx)),
  x0: g.x0 + dx,
  y0: g.y0 + dy,
  x1: g.x1 + dx,
  y1: g.y1 + dy,
});
function overlap(a: Ground, b: Ground) {
  if (a.x0 >= b.x1 || b.x0 >= a.x1 || a.y0 >= b.y1 || b.y0 >= a.y1)
    return false;
  const p = a.boxes,
    q = b.boxes;
  for (let i = 0; i < p.length; i += 4) {
    if (
      p[i] >= b.x1 ||
      p[i + 2] <= b.x0 ||
      p[i + 1] >= b.y1 ||
      p[i + 3] <= b.y0
    )
      continue;
    for (let j = 0; j < q.length; j += 4)
      if (
        p[i] < q[j + 2] &&
        q[j] < p[i + 2] &&
        p[i + 1] < q[j + 3] &&
        q[j + 1] < p[i + 3]
      )
        return true;
  }
  return false;
}

/** The ground taken so far, found by place: thousands of names stay quick. */
class Taken {
  private tiles = new Map<number, Ground[]>();
  private each(g: Ground, fn: (key: number) => boolean | void) {
    const at = (v: number) => Math.max(-20, Math.min(80, Math.floor(v * 24)));
    for (let x = at(g.x0); x <= at(g.x1); x++)
      for (let y = at(g.y0); y <= at(g.y1); y++)
        if (fn(x * 1000 + y)) return true;
    return false;
  }
  add(g: Ground) {
    this.each(g, (k) => {
      const list = this.tiles.get(k);
      if (list) list.push(g);
      else this.tiles.set(k, [g]);
    });
  }
  hits(g: Ground) {
    return this.each(
      g,
      (k) => this.tiles.get(k)?.some((o) => overlap(g, o)) ?? false,
    );
  }
}

// ---- which names are drawn --------------------------------------------------------------------
/** The texts that can be seen at all, most important first: by rank, then
 * size, then the one drawn on top. (Layers as drawn: see withFolders.) */
function inOrder(layers: MMProject["layers"]) {
  const list: { o: MMText; free: boolean; i: number }[] = [];
  for (const l of layers) {
    if (!l.visible) continue;
    for (const o of l.objects)
      if (o.kind === "text" && !o.hidden && o.text.trim())
        list.push({ o, free: !l.locked && !o.locked, i: list.length });
  }
  return list.sort(
    (a, b) => rankOf(a.o) - rankOf(b.o) || b.o.size - a.o.size || b.i - a.i,
  );
}

function settle(layers: MMProject["layers"], aspect: number) {
  const taken = new Taken(),
    lost: { o: MMText; free: boolean }[] = [];
  for (const n of inOrder(layers)) {
    const g = textGround(n.o, aspect);
    if (rankOf(n.o) !== 0 && taken.hits(g)) lost.push(n);
    else taken.add(g);
  }
  return { taken, lost };
}
/** The names that give way to a more important one they overlap. */
export function overlappedNames(
  layers: MMProject["layers"],
  aspect: number,
): Set<string> {
  return new Set(settle(layers, aspect).lost.map((n) => n.o.id));
}

/** The names not shown at a zoom because they are of a later rank. */
export function namesBeyond(
  layers: MMProject["layers"],
  zoom: number,
  detail: number,
): Set<string> {
  const list = inOrder(layers),
    last = lastRankAt(
      zoom,
      detail,
      list.map((n) => rankOf(n.o)),
    );
  return new Set(list.filter((n) => rankOf(n.o) > last).map((n) => n.o.id));
}

// ---- finding room -----------------------------------------------------------------------------
/** Directions tried for a name, the usual places round a town first. */
const AROUND = [0, 180, 90, 270, 45, 315, 135, 225].map(
  (d) => (d * Math.PI) / 180,
);
/**
 * Moves names that overlap a more important one to free ground close by: a
 * name on a path slides along it, any other goes round its stamp or its
 * place. Names that fit stay where they are. `left`: found no room.
 */
export function arrangeNames(
  layers: MMProject["layers"],
  aspect: number,
): { moves: Map<string, Partial<MMText>>; left: number } {
  const { taken, lost } = settle(layers, aspect),
    moves = new Map<string, Partial<MMText>>(),
    stamps = new Map<string, Ground>(),
    pictures = new Taken();
  for (const l of layers) {
    if (!l.visible) continue;
    for (const o of l.objects) {
      if (o.kind !== "stamp" || o.hidden) continue;
      const { w, h } = stampExtent(o, 1000),
        c = stampCenter(o, 1000, 1000 * aspect),
        // The picture's corners are mostly empty: its middle four fifths.
        x = (w * 0.4) / 1000,
        y = (h * 0.4) / 1000,
        g = around([
          c.x / 1000 - x,
          c.y / 1000 - y,
          c.x / 1000 + x,
          c.y / 1000 + y,
        ]);
      stamps.set(o.id, g);
      pictures.add(g);
    }
  }
  const inside = (g: Ground) =>
    g.x0 >= 0 && g.y0 >= 0 && g.x1 <= 1 && g.y1 <= aspect;
  let left = 0;
  for (const { o, free } of lost) {
    let best: { cost: number; ground: Ground; patch: Partial<MMText> } | null =
      null;
    const offer = (cost: number, ground: Ground, patch: Partial<MMText>) => {
      if (best && cost >= best.cost) return;
      if (!inside(ground) || taken.hits(ground)) return;
      if (pictures.hits(ground)) cost += 4;
      if (!best || cost < best.cost) best = { cost, ground, patch };
    };
    if (free && o.curveMode === "path" && o.path) {
      for (let step = 1; step <= 8; step++)
        for (const way of [1, -1]) {
          const offset = o.path.offset + way * step * 0.05;
          if (Math.abs(offset) > 0.45) continue;
          const patch = { path: { ...o.path, offset } };
          offer(step, textGround({ ...o, ...patch }, aspect), patch);
        }
    } else if (free) {
      const g = textGround(o, aspect),
        w = (g.x1 - g.x0) / 2,
        h = (g.y1 - g.y0) / 2,
        cx = (g.x0 + g.x1) / 2,
        cy = (g.y0 + g.y1) / 2,
        stamp = o.attach ? stamps.get(o.attach.to) : undefined;
      const to = (x: number, y: number, cost: number) =>
        offer(cost, moved(g, x - cx, y - cy), {
          ...shiftText(o, x - cx, (y - cy) / aspect),
        });
      if (stamp) {
        // Right beside the stamp, on each side of it.
        const sx = (stamp.x0 + stamp.x1) / 2,
          sy = (stamp.y0 + stamp.y1) / 2,
          rw = (stamp.x1 - stamp.x0) / 2 + w + o.size * 0.15,
          rh = (stamp.y1 - stamp.y0) / 2 + h + o.size * 0.15;
        AROUND.forEach((a, i) =>
          to(
            sx + Math.sign(Math.round(Math.cos(a) * 10)) * rw,
            sy + Math.sign(Math.round(Math.sin(a) * 10)) * rh,
            i * 0.1,
          ),
        );
      }
      for (let ring = 1; ring <= 8; ring++)
        for (const a of AROUND)
          to(
            cx + Math.cos(a) * ring * Math.max(h, w * 0.35),
            cy + Math.sin(a) * ring * h * 0.8,
            ring,
          );
    }
    // (TypeScript doesn't see `offer` set it.)
    const found = best as {
      ground: Ground;
      patch: Partial<MMText>;
    } | null;
    if (found) {
      taken.add(found.ground);
      moves.set(o.id, found.patch);
    } else left++;
  }
  return { moves, left };
}
