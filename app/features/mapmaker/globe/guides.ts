/**
 * Where a map meets the globe it will be printed as — pure geometry, shared
 * by the editor's globe guides (cut lines and polar zones drawn over the
 * map), its live 3D preview and the hand-off to the print studio, so all
 * three agree with the gores the studio prints.
 *
 * The studio's conventions (features/studio):
 *  - The globe is made from a 2:1 equirectangular image; a map of another
 *    shape is either kept in proportion on its sea ("contain") or stretched
 *    over the whole sphere (domain/fit.ts).
 *  - u = 0…1 across that image is longitude −180°…180°; v = 0…1 down it is
 *    latitude 90°…−90°.
 *  - Gore i covers u from i / gores + offset / 360 to the next (the render
 *    worker), so the cut lines are at those u, wrapped into 0…1.
 *
 * Each gore is printed `cos(latitude)` as wide as at the equator: towards
 * the poles a map's detail is squeezed sideways, and at the poles every
 * gore meets in a point. Text placed there, or across a cut line, comes out
 * squeezed or split on the printed globe.
 */
import { fitRect, needsFit } from "../../studio/domain/fit";

export type GlobeFit = "contain" | "stretch";

/** How the map is printed as a globe (saved with the map). */
export interface MMGlobe {
  /** Number of gores, even, 6–72 (as the print studio allows). */
  gores: number;
  /** Where the first cut line is, degrees of longitude (−180…180). */
  offset: number;
  /** A map that isn't 2:1: kept in proportion on its sea, or stretched. */
  fit: GlobeFit;
}

export const DEFAULT_MM_GLOBE: MMGlobe = {
  gores: 12,
  offset: 0,
  fit: "contain",
};
export const MIN_GORES = 6;
export const MAX_GORES = 72;

/** A valid globe setting, or undefined (imported maps are untrusted). */
export function validGlobe(v: unknown): MMGlobe | undefined {
  if (!v || typeof v !== "object") return undefined;
  const g = v as Record<string, unknown>;
  return typeof g.gores === "number" &&
    Number.isInteger(g.gores) &&
    g.gores >= MIN_GORES &&
    g.gores <= MAX_GORES &&
    g.gores % 2 === 0 &&
    typeof g.offset === "number" &&
    Number.isFinite(g.offset) &&
    g.offset >= -180 &&
    g.offset <= 180 &&
    (g.fit === "contain" || g.fit === "stretch")
    ? { gores: g.gores, offset: g.offset, fit: g.fit }
    : undefined;
}

/** The project's globe settings, or the defaults. */
export function globeOf(project: { globe?: MMGlobe }): MMGlobe {
  return project.globe ?? DEFAULT_MM_GLOBE;
}

/** Where the map sits in the globe's 2:1 image, as fractions of it. */
export interface Placement {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

export function placement(
  width: number,
  height: number,
  fit: GlobeFit,
): Placement {
  if (!needsFit(width, height)) return { u0: 0, u1: 1, v0: 0, v1: 1 };
  const r = fitRect(width, height, fit);
  return {
    u0: r.map.x / r.canvas.width,
    u1: (r.map.x + r.map.width) / r.canvas.width,
    v0: r.map.y / r.canvas.height,
    v1: (r.map.y + r.map.height) / r.canvas.height,
  };
}

/** Map fraction (0…1 across the map) → globe u, and back. */
export const mapToU = (x: number, p: Placement) => p.u0 + x * (p.u1 - p.u0);
export const uToMap = (u: number, p: Placement) => (u - p.u0) / (p.u1 - p.u0);
export const mapToV = (y: number, p: Placement) => p.v0 + y * (p.v1 - p.v0);
export const vToMap = (v: number, p: Placement) => (v - p.v0) / (p.v1 - p.v0);

/** Latitude (degrees) at globe v, and back. */
export const latitudeAt = (v: number) => 90 - v * 180;
export const vAt = (latitude: number) => (90 - latitude) / 180;

const frac = (n: number) => n - Math.floor(n);
const EDGE = 1e-9;

/**
 * The cut lines that cross the map, left to right, as fractions of the map
 * width (0…1). A line at the map's very edge counts (a 2:1 map's first cut
 * is its left edge): it is still a cut.
 */
export function seams(p: Placement, globe: MMGlobe): number[] {
  const out: number[] = [];
  for (let i = 0; i < globe.gores; i++) {
    const x = uToMap(frac(i / globe.gores + globe.offset / 360), p);
    if (x >= -EDGE && x <= 1 + EDGE) out.push(Math.min(1, Math.max(0, x)));
  }
  return out.sort((a, b) => a - b);
}

/**
 * The middle of each gore that crosses the map, as fractions of the map
 * width, with the gore's number (1-based, as the studio labels them).
 */
export function goreCentres(
  p: Placement,
  globe: MMGlobe,
): { x: number; n: number }[] {
  const out: { x: number; n: number }[] = [];
  for (let i = 0; i < globe.gores; i++) {
    const x = uToMap(frac((i + 0.5) / globe.gores + globe.offset / 360), p);
    if (x >= 0 && x <= 1) out.push({ x, n: i + 1 });
  }
  return out.sort((a, b) => a.x - b.x);
}

/**
 * Polar zones, where printed detail shrinks the most: "squeezed" past 60°
 * (half as wide or less), "pole" past 75° (a quarter or less, and close to
 * where every gore meets). Fractions of the map height; only the parts the
 * map reaches.
 */
export const SQUEEZED_LATITUDE = 60;
export const POLE_LATITUDE = 75;

export interface PolarZone {
  /** Top and bottom, fractions of the map height (top < bottom). */
  y0: number;
  y1: number;
  level: "squeezed" | "pole";
  hemisphere: "north" | "south";
}

export function polarZones(p: Placement): PolarZone[] {
  const zones: PolarZone[] = [];
  const add = (
    latTop: number,
    latBottom: number,
    level: PolarZone["level"],
    hemisphere: PolarZone["hemisphere"],
  ) => {
    const y0 = Math.max(0, vToMap(vAt(latTop), p)),
      y1 = Math.min(1, vToMap(vAt(latBottom), p));
    if (y1 - y0 > EDGE) zones.push({ y0, y1, level, hemisphere });
  };
  add(90, POLE_LATITUDE, "pole", "north");
  add(POLE_LATITUDE, SQUEEZED_LATITUDE, "squeezed", "north");
  add(-SQUEEZED_LATITUDE, -POLE_LATITUDE, "squeezed", "south");
  add(-POLE_LATITUDE, -90, "pole", "south");
  return zones;
}

/** How wide printed detail is at a map height (fraction), against the equator (1). */
export function printedWidth(y: number, p: Placement): number {
  const lat = latitudeAt(mapToV(y, p));
  return Math.max(0, Math.cos((lat * Math.PI) / 180));
}

/** A box on the map, as fractions of the map (x across, y down). */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type GlobeIssue = "seam" | "pole" | "squeezed";

/**
 * What printing as a globe does to a box (a text's outline): split by a cut
 * line it crosses, or squeezed near a pole. The worst first; none = fine.
 * A box only touching a cut line (within `margin` of the map width) isn't
 * split by it.
 */
export function boxIssues(
  box: Box,
  cuts: number[],
  zones: PolarZone[],
  margin = 0.002,
): GlobeIssue[] {
  const issues: GlobeIssue[] = [];
  if (cuts.some((x) => x > box.x0 + margin && x < box.x1 - margin))
    issues.push("seam");
  const overlaps = (z: PolarZone) => box.y1 > z.y0 && box.y0 < z.y1;
  if (zones.some((z) => z.level === "pole" && overlaps(z))) issues.push("pole");
  else if (zones.some((z) => z.level === "squeezed" && overlaps(z)))
    issues.push("squeezed");
  return issues;
}

/**
 * The nearest offset (degrees) that moves every cut line off the given
 * boxes, if one exists: tries offsets one gore apart in small steps and
 * keeps the one closest to the current setting. A narrow map that doesn't
 * go all the way around may be helped by it; null when nothing frees them
 * all.
 */
export function offsetAvoiding(
  boxes: Box[],
  p: Placement,
  globe: MMGlobe,
  step = 0.5,
): number | null {
  if (!boxes.length) return null;
  const span = 360 / globe.gores;
  for (let d = 0; d <= span / 2 + EDGE; d += step) {
    for (const sign of d === 0 ? [1] : [1, -1]) {
      const offset = wrapDegrees(globe.offset + sign * d),
        cuts = seams(p, { ...globe, offset });
      if (boxes.every((b) => !boxIssues(b, cuts, []).includes("seam")))
        return Math.round(offset * 10) / 10;
    }
  }
  return null;
}

/** Degrees wrapped into −180…180. */
export function wrapDegrees(d: number): number {
  const w = ((((d + 180) % 360) + 360) % 360) - 180;
  return w === -180 && d > 0 ? 180 : w;
}

/**
 * A point of the globe's image (u, v: 0…1, as the 3D preview's texture
 * coordinates) → the map point there, as fractions of the map, or null
 * where the map doesn't reach (its sea).
 */
export function mapPointAt(
  u: number,
  v: number,
  p: Placement,
): { x: number; y: number } | null {
  const x = uToMap(u, p),
    y = vToMap(v, p);
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
}
