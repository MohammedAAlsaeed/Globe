/**
 * What the smart brushes keep clear of (see Ground in ./generate): water,
 * rivers, roads, walls and buildings, as the map shows them on any visible
 * layer.
 */
import { flatten } from "../lines/geometry";
import { containsPoint, outline } from "../shapes/geometry";
import { setOfAsset } from "../stamps/catalog";
import { stampCenter, stampExtent } from "../stamps/geometry";
import { textureDef, isBuiltinTexture } from "../brush/textures";
import { renderLand } from "../brush/land";
import { renderPaint } from "../brush/engine";
import type {
  MMLand,
  MMLine,
  MMPaint,
  MMProject,
  MMStamp,
  PaintSource,
} from "../types";
import type { Ground } from "./generate";

/** The scale geometry is worked out at (px of a map this wide). */
const S = 2000;

const watery = (s: PaintSource) =>
  s.type === "texture" &&
  isBuiltinTexture(s.texture) &&
  textureDef(s.texture)?.category === "water";

/** Borders and routes are drawn on the ground, not built on it. */
const solid = (o: MMLine) =>
  o.mode === "stamp" ? true : o.stroke.pattern === "solid";
/** Buildings, and stamps that are water or fire themselves. */
function occupies(o: MMStamp, terrain: boolean) {
  const set = setOfAsset(o.asset);
  if (!set || o.clip === "erase") return false;
  return (
    set.category === "settlements" ||
    set.category === "water" ||
    set.tags.includes("building") ||
    ["id-oases", "id-lava", "id-craters"].includes(set.id) ||
    (terrain && set.category === "terrain")
  );
}

/** Rivers, roads, walls, lakes drawn as shapes, and buildings.
 * `terrain`: mountains count too (a town isn't built on them). */
export function obstacles(
  project: Pick<MMProject, "layers">,
  aspect: number,
  opts: { terrain?: boolean; except?: ReadonlySet<string> } = {},
): Ground["taken"] {
  const tests: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    hit: (x: number, y: number, r: number) => boolean;
  }[] = [];
  for (const l of project.layers) {
    if (!l.visible) continue;
    for (const o of l.objects) {
      if (o.hidden || opts.except?.has(o.id)) continue;
      if (o.kind === "stamp" && occupies(o, !!opts.terrain)) {
        const { w, h } = stampExtent(o, S),
          at = stampCenter(o, S, S * aspect),
          c = { x: at.x / S, y: at.y / S },
          rx = (w * 0.42) / S,
          ry = (h * 0.42) / S;
        tests.push({
          x0: c.x - rx,
          y0: c.y - ry,
          x1: c.x + rx,
          y1: c.y + ry,
          hit: (x, y, r) =>
            Math.hypot((x - c.x) / (rx + r), (y - c.y) / (ry + r)) < 1,
        });
      } else if (o.kind === "line" && solid(o)) {
        const { xy } = flatten(o.nodes, o.closed, S, S * aspect, 1),
          half =
            o.mode === "stamp"
              ? o.stamp.size / 2
              : o.stroke.width / 2 + o.stroke.casing;
        let x0 = Infinity,
          y0 = Infinity,
          x1 = -Infinity,
          y1 = -Infinity;
        for (let i = 0; i < xy.length; i += 2) {
          x0 = Math.min(x0, xy[i] / S);
          x1 = Math.max(x1, xy[i] / S);
          y0 = Math.min(y0, xy[i + 1] / S);
          y1 = Math.max(y1, xy[i + 1] / S);
        }
        tests.push({
          x0: x0 - half,
          y0: y0 - half,
          x1: x1 + half,
          y1: y1 + half,
          hit: (x, y, r) => {
            const px = x * S,
              py = y * S,
              max = ((half + r) * S) ** 2;
            for (let i = 0; i + 3 < xy.length; i += 2) {
              const dx = xy[i + 2] - xy[i],
                dy = xy[i + 3] - xy[i + 1],
                len = dx * dx + dy * dy,
                t = len
                  ? Math.max(
                      0,
                      Math.min(
                        1,
                        ((px - xy[i]) * dx + (py - xy[i + 1]) * dy) / len,
                      ),
                    )
                  : 0,
                ex = px - xy[i] - dx * t,
                ey = py - xy[i + 1] - dy * t;
              if (ex * ex + ey * ey < max) return true;
            }
            return false;
          },
        });
      } else if (
        o.kind === "shape" &&
        ((o.fill.type === "texture" && watery(o.fill.source)) ||
          (o.fill.type === "pattern" && o.fill.pattern === "water"))
      ) {
        const area = outline(o.parts, S, S * aspect);
        tests.push({
          x0: 0,
          y0: 0,
          x1: 1,
          y1: aspect,
          hit: (x, y, r) =>
            [
              [0, 0],
              [r, 0],
              [-r, 0],
              [0, r],
              [0, -r],
            ].some(([dx, dy]) =>
              containsPoint(area, { x: (x + dx) * S, y: (y + dy) * S }),
            ),
        });
      }
    }
  }
  return (x, y, r) =>
    tests.some(
      (t) =>
        x + r > t.x0 &&
        x - r < t.x1 &&
        y + r > t.y0 &&
        y - r < t.y1 &&
        t.hit(x, y, r),
    );
}

/** The width land and painted water are looked at (px). */
const MASK = 640;
/** Where there is water: beyond the land's coast, once a map has land, and
 * where a water texture is painted over it. Draws on a canvas. */
export function waterAt(
  project: Pick<MMProject, "layers">,
  aspect: number,
): Ground["wet"] {
  const W = MASK,
    H = Math.max(1, Math.round(MASK * aspect)),
    canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const draw = (o: MMLand | MMPaint, add: boolean) => {
    const r = o.kind === "land" ? renderLand(o, W, H) : renderPaint(o, W, H);
    if (!r) return;
    ctx.globalCompositeOperation = add ? "source-over" : "destination-out";
    ctx.drawImage(r.canvas, r.x, r.y);
  };
  const visible = project.layers.filter((l) => l.visible),
    lands = (l: (typeof visible)[number]) =>
      l.objects.filter((o): o is MMLand => o.kind === "land" && !o.hidden),
    first = visible.findIndex((l) => lands(l).some((o) => !o.erase));
  // `canvas` is dry ground. No land drawn yet: all of the map is.
  if (first < 0) ctx.fillRect(0, 0, W, H);
  let touched = first >= 0;
  visible.forEach((l, i) => {
    if (i < first) return;
    if (l.role === "land" && lands(l).length) {
      // Each land layer's own holes don't cut the land beneath it.
      const own = document.createElement("canvas");
      own.width = W;
      own.height = H;
      const octx = own.getContext("2d")!;
      for (const o of lands(l)) {
        const r = renderLand(o, W, H);
        if (!r) continue;
        octx.globalCompositeOperation = o.erase
          ? "destination-out"
          : "source-over";
        octx.drawImage(r.canvas, r.x, r.y);
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(own, 0, 0);
    }
    // Water painted over it, and what was painted over that water.
    let lake = false;
    for (const o of l.objects) {
      if (o.kind !== "paint" || o.hidden || o.opacity < 0.4) continue;
      if (!o.erase && watery(o.source)) {
        draw(o, false);
        lake = touched = true;
      } else if (lake && l.role === "land") draw(o, true);
    }
    // Paint outside the coast isn't shown: it makes no land.
    if (lake && l.role === "land") {
      const keep = document.createElement("canvas");
      keep.width = W;
      keep.height = H;
      const kctx = keep.getContext("2d")!;
      for (const under of visible.slice(0, i + 1))
        for (const o of lands(under)) {
          const r = renderLand(o, W, H);
          if (!r) continue;
          kctx.globalCompositeOperation = o.erase
            ? "destination-out"
            : "source-over";
          kctx.drawImage(r.canvas, r.x, r.y);
        }
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(keep, 0, 0);
    }
  });
  if (!touched) return () => false;
  const px = ctx.getImageData(0, 0, W, H).data;
  return (x, y) => {
    const i = Math.floor(x * W),
      j = Math.floor((y / aspect) * H);
    // Past the map's edge the shore goes on as it is.
    const cx = Math.max(0, Math.min(W - 1, i)),
      cy = Math.max(0, Math.min(H - 1, j));
    return px[(cy * W + cx) * 4 + 3] < 128;
  };
}
