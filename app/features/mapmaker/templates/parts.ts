/**
 * The pieces templates build maps from: ordinary land, lines, texts and
 * stamps, exactly as the editor's own tools would make them, so everything
 * a template draws can be changed, erased or built on. Pure (no DOM): the
 * same code runs in the editor and in the tests.
 */
import { DEFAULT_LAND_TOOL } from "../brush/land";
import { builtinLineStyles } from "../lines/state";
import { smoothHandles } from "../lines/geometry";
import { BUILTIN_TEXT_STYLES, FACTORY_TEXT_LOOK } from "../text/state";
import { BUILTIN_SETS } from "../stamps/builtin";
import { builtinKey } from "../stamps/catalog";
import { IDRISI_SETS } from "../stamps/idrisi";
import type {
  LineColorStroke,
  LineLook,
  LineNode,
  MMLand,
  MMLine,
  MMStamp,
  MMText,
  NaturalEdge,
  TextLook,
} from "../types";

export type Pt = { x: number; y: number };

/** Map fractions are kept to 5 decimals: exact enough, and small files. */
export const q5 = (v: number) => Math.round(v * 1e5) / 1e5;

// ---- lines ------------------------------------------------------------------------------
/** A plain colour line, starting from the built-in river style. */
export function lineLook(
  stroke: Partial<LineColorStroke>,
  opacity: number,
): LineLook {
  const base =
    builtinLineStyles().find((s) => s.id === "p:river")?.look ??
    builtinLineStyles()[0].look;
  return {
    ...base,
    mode: "color",
    stroke: { ...base.stroke, blur: 0, casing: 0, ...stroke },
    opacity,
  };
}

/** A built-in line style's look (`p:<id>`), e.g. "pavedRoad", "castleWall". */
export function lineStyle(id: string): LineLook {
  const s = builtinLineStyles().find((x) => x.id === `p:${id}`);
  return s?.look ?? lineLook({}, 1);
}

export function line(
  pts: Pt[],
  look: LineLook,
  styleId: string | null,
  o: { name?: string; closed?: boolean; smooth?: boolean } = {},
): MMLine {
  const closed = o.closed ?? false,
    n = pts.length,
    at = (i: number) =>
      closed ? pts[(i + n) % n] : i < 0 || i >= n ? null : pts[i];
  const r5 = (v: { x: number; y: number }) => ({ x: q5(v.x), y: q5(v.y) });
  return {
    id: crypto.randomUUID(),
    kind: "line",
    closed,
    nodes: pts.map((p, i): LineNode => {
      if (!o.smooth) return { x: q5(p.x), y: q5(p.y) };
      const h = smoothHandles(at(i - 1), p, at(i + 1));
      return {
        x: q5(p.x),
        y: q5(p.y),
        t: "smooth",
        hi: r5(h.hi),
        ho: r5(h.ho),
      };
    }),
    ...look,
    styleId,
    ...(o.name ? { name: o.name } : {}),
  };
}

// ---- land -------------------------------------------------------------------------------
/** A land polygon (or, with `erase`, water cut out of the land). `edge`
 * gives it the Land tool's natural, hand-drawn outline. */
export function land(
  points: Pt[],
  erase: boolean,
  edge: NaturalEdge | null = null,
): MMLand {
  return {
    id: crypto.randomUUID(),
    kind: "land",
    mode: "polygon",
    erase,
    points: points.map((p) => ({ x: q5(p.x), y: q5(p.y) })),
    edge: edge ?? DEFAULT_LAND_TOOL.edge,
    rough: !!edge,
    seed: newSeedFrom(points),
  };
}
/** A seed from the shape itself: the same map is built the same way. */
function newSeedFrom(points: Pt[]) {
  let h = 2166136261;
  for (const p of points.slice(0, 8))
    h = Math.imul(h ^ Math.round((p.x + p.y * 7) * 1e5), 16777619);
  return (h >>> 0) % 1_000_000;
}

// ---- texts ------------------------------------------------------------------------------
export function textStyle(id: string): TextLook {
  return (
    BUILTIN_TEXT_STYLES.find((s) => s.id === `t:${id}`)?.look ??
    FACTORY_TEXT_LOOK
  );
}

/** A name's look: the built-in style at a given size. Arabic keeps its
 * letters joined (no letter spacing, no capitals). */
export function labelLook(
  styleId: string,
  size: number,
  lang: "ar" | "en",
  patch: Partial<TextLook> = {},
): TextLook {
  const s = textStyle(styleId),
    look: TextLook = {
      ...s,
      ...patch,
      size,
      lang,
      curveMode: patch.curveMode ?? "straight",
      curve: patch.curve ?? 0,
    };
  if (lang === "ar") {
    look.letterSpacing = 0;
    look.caps = false;
  }
  return look;
}

export function text(
  words: string,
  x: number,
  y: number,
  look: TextLook,
  styleId: string,
  rotation = 0,
): MMText {
  return {
    id: crypto.randomUUID(),
    kind: "text",
    text: words,
    x: q5(x),
    y: q5(y),
    rotation,
    boxWidth: null,
    ...look,
    styleId,
  };
}

// ---- stamps -----------------------------------------------------------------------------
/** A built-in stamp (`set` from stamps/idrisi — "id-…" — or, for what that
 * collection lacks, stamps/builtin or "classic-<icon>") with its set's own look, `scale` × its default size. */
export function stamp(
  set: string,
  variant: number,
  x: number,
  y: number,
  scale = 1,
  patch: Partial<MMStamp> = {},
): MMStamp {
  const drawn = BUILTIN_SETS.find((b) => b.id === set),
    s = drawn ?? IDRISI_SETS.find((b) => b.id === set),
    classic = set.startsWith("classic-");
  return {
    id: crypto.randomUUID(),
    kind: "stamp",
    asset: builtinKey(set, s ? variant % s.variants : 0),
    x: q5(x),
    y: q5(y),
    size: q5((s?.size ?? (classic ? 0.05 : 0.04)) * scale),
    rotation: 0,
    flipX: false,
    flipY: false,
    ink: drawn?.ink ?? "#3a2e22",
    fill: drawn ? drawn.fill : null,
    opacity: 1,
    hue: 0,
    saturation: 0,
    brightness: 0,
    contrast: 0,
    shadow: s?.shadow ? "default" : "none",
    pivot: s?.pivot ?? "center",
    ...patch,
  };
}
