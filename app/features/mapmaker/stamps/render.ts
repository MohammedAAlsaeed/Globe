/**
 * Turns stamps into pixels: rasters for the canvas (cached and shared by
 * every placement with the same look), catalog thumbnails, and shadows.
 *
 * Vector art is redrawn at whatever size is needed — the canvas at the
 * current zoom, a print at full resolution — so stamps stay sharp at any
 * size; pictures are scaled down to it, never up. Rasters are cached per
 * power-of-two width, so a forest of a hundred pines at the same zoom
 * shares one small canvas.
 *
 * Pictures (the Idrisi collection, uploaded stamps) are downloaded when
 * first drawn: `preloadStamps` fetches them ahead, and an export waits for
 * all of a map's with `stampsDrawn`.
 */
import { fillSource } from "../brush/engine";
import {
  filterHex,
  filterRgb,
  hasFilters,
  hexToRgb,
  rgbToHex,
  isUploadedTexture,
  texturesVersion,
} from "../brush/textures";
import type { MMLayer, MMStamp, ShadowSettings } from "../types";
import type { ArtPart, VectorArt } from "./art";
import { setOfAsset, stampAsset, type StampAsset } from "./catalog";
import { stampCenter, stampExtent } from "./geometry";
import { loadCorsImage } from "@/lib/corsImage";

/** What decides a stamp's pixels (not where or how big it is placed). */
export type StampColors = Pick<
  MMStamp,
  "asset" | "ink" | "fill" | "hue" | "saturation" | "brightness" | "contrast"
>;

const mix = (a: string, b: string, t: number) => {
  const x = hexToRgb(a),
    y = hexToRgb(b);
  return rgbToHex([
    x[0] + (y[0] - x[0]) * t,
    x[1] + (y[1] - x[1]) * t,
    x[2] + (y[2] - x[2]) * t,
  ]);
};
/** The paint for each part role, from the stamp's two (filtered) colors. */
function palette(ink: string, fill: string | null) {
  return {
    ink,
    solid: ink,
    fill,
    shade: fill && mix(fill, ink, 0.38),
    light: fill && mix(fill, "#ffffff", 0.55),
  } as Record<ArtPart["role"], string | null>;
}

const paths = new Map<string, Path2D>();
const path2d = (d: string) => {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
};

/** Draws vector art scaled to `scale` px per art unit, at the origin. */
export function drawArt(
  ctx: CanvasRenderingContext2D,
  art: VectorArt,
  ink: string,
  fill: string | null,
  scale: number,
) {
  const colors = palette(ink, fill);
  ctx.save();
  ctx.scale(scale, scale);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const part of art.parts) {
    const color = colors[part.role];
    if (!color) continue;
    if (part.role === "ink") {
      ctx.strokeStyle = color;
      ctx.lineWidth = part.width ?? 1.6;
      ctx.stroke(path2d(part.d));
    } else {
      ctx.fillStyle = color;
      ctx.fill(path2d(part.d));
    }
  }
  ctx.restore();
}

// ---- pictures: loaded once, then scaled and filtered on demand -------------------
type ImageEntry = {
  img: HTMLImageElement | null;
  /** When it failed to load (it is asked for again after a while). */
  failed: number | null;
  waiters: Set<() => void>;
};
const images = new Map<string, ImageEntry>();
const RETRY_MS = 15_000;
/** The loaded image of an asset (null while loading; `onLoad` is called
 * once it arrives, or fails). */
function imageOf(
  a: Extract<StampAsset, { kind: "image" }>,
  onLoad?: () => void,
) {
  let e = images.get(a.key);
  if (!e || (e.failed && Date.now() - e.failed > RETRY_MS)) {
    const entry: ImageEntry = { img: null, failed: null, waiters: new Set() };
    images.set(a.key, (e = entry));
    const settle = () => {
      entry.waiters.forEach((w) => w());
      entry.waiters.clear();
    };
    // CORS, with a retry past a cached non-CORS copy (lib/corsImage.ts).
    loadCorsImage(a.url).then(
      (img) => {
        entry.img = img;
        settle();
      },
      () => {
        entry.failed = Date.now();
        settle();
      },
    );
  }
  if (!e.img && !e.failed && onLoad) e.waiters.add(onLoad);
  return e.img;
}

type ImageAsset = Extract<StampAsset, { kind: "image" }>;
const imageAssets = (keys: Iterable<string>) =>
  [...new Set(keys)]
    .map(stampAsset)
    .filter((a): a is ImageAsset => a?.kind === "image");
/** Starts downloading these stamps' pictures (a set about to be placed). */
export function preloadStamps(keys: Iterable<string>) {
  for (const a of imageAssets(keys)) imageOf(a);
}
const OFFLINE = "stampsOffline";
/** Whether an export stopped because the app's own stamps couldn't load. */
export const isStampsOffline = (e: unknown) =>
  e instanceof Error && e.message === OFFLINE;
/**
 * Resolves once every stamp and stamp line shown on these layers has its
 * picture on the canvas (an export waits for this). Ones that failed before
 * are asked for again. An uploaded picture that is gone is passed over (it
 * is missing on screen too); one of the app's own is only missing when the
 * connection is, so that throws (isStampsOffline) instead of letting a map
 * be exported without it.
 */
export async function stampsDrawn(layers: MMLayer[]) {
  const list = imageAssets(
      layers
        .filter((l) => l.visible)
        .flatMap((l) => l.objects)
        .flatMap((o) => {
          if (o.hidden) return [];
          if (o.kind === "stamp") return [o.asset];
          if (o.kind !== "line" || o.mode !== "stamp") return [];
          const { seg, start, end, corner } = o.stamp.parts;
          return [...seg, start, end, corner].filter((k): k is string => !!k);
        }),
    ),
    missing = list.filter((a) => !images.get(a.key)?.img);
  if (!missing.length) return;
  await Promise.all(
    missing.map((a) => {
      if (images.get(a.key)?.failed) images.delete(a.key);
      return new Promise<void>((done) => {
        if (imageOf(a, done)) done();
      });
    }),
  );
  if (missing.some((a) => a.local && !images.get(a.key)?.img))
    throw new Error(OFFLINE);
  // The canvas swaps its placeholders for them on its next render.
  await new Promise((r) => setTimeout(r, 60));
}

// ---- rasters ----------------------------------------------------------------------
const MAX_RASTERS = 600;
const rasters = new Map<string, HTMLCanvasElement>();
const bucket = (px: number) =>
  Math.min(8192, Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(1, px)))));

function remember(key: string, c: HTMLCanvasElement) {
  rasters.set(key, c);
  if (rasters.size > MAX_RASTERS) rasters.delete(rasters.keys().next().value!);
  return c;
}

/** A cached raster, marked as recently used (those are kept longest). */
function recent(key: string) {
  const hit = rasters.get(key);
  if (hit) {
    rasters.delete(key);
    rasters.set(key, hit);
  }
  return hit;
}

/**
 * The stamp's picture, at least `px` wide — or a picture's own width, if
 * that is less (null while an image is still loading — `onReady` is then called once it can be drawn).
 */
export function stampRaster(
  o: StampColors,
  px: number,
  onReady?: () => void,
): HTMLCanvasElement | null {
  const asset = stampAsset(o.asset);
  if (!asset) return null;
  const f = {
    hue: o.hue,
    saturation: o.saturation,
    brightness: o.brightness,
    contrast: o.contrast,
  };
  if (asset.kind === "image") {
    const img = imageOf(asset, onReady);
    if (!img) return null;
    const w = Math.min(bucket(px), fullWidth(img)),
      key = `${o.asset}|${f.hue}|${f.saturation}|${f.brightness}|${f.contrast}|${w}`,
      hit = recent(key);
    if (hit) return hit;
    // Scaled once, then recoloured: every tone starts from the same pixels.
    const plainKey = `${o.asset}|0|0|0|0|${w}`,
      plain = recent(plainKey) ?? remember(plainKey, scaledImage(img, w));
    return hasFilters(f) ? remember(key, filtered(plain, f)) : plain;
  }
  const w = bucket(px),
    key = `${o.asset}|${o.ink}|${o.fill}|${f.hue}|${f.saturation}|${f.brightness}|${f.contrast}|${w}`,
    hit = recent(key);
  if (hit) return hit;
  const art = asset.art(),
    c = document.createElement("canvas");
  c.width = w;
  c.height = Math.max(1, Math.round((w * art.h) / art.w));
  drawArt(
    c.getContext("2d")!,
    art,
    filterHex(o.ink, f),
    o.fill && filterHex(o.fill, f),
    w / art.w,
  );
  return remember(key, c);
}

/** The widest an image is drawn: its own size, at most 2048 px a side. */
const fullWidth = (img: HTMLImageElement) =>
  Math.max(
    1,
    Math.round(
      img.naturalWidth *
        Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight)),
    ),
  );
/** An image `w` px wide, halved step by step so small stamps stay clean
 * (one big step skips pixels, and fine detail shimmers). */
function scaledImage(img: HTMLImageElement, w: number) {
  const ratio = img.naturalHeight / Math.max(1, img.naturalWidth);
  let from: HTMLImageElement | HTMLCanvasElement = img,
    size = img.naturalWidth;
  for (;;) {
    size = Math.max(w, Math.ceil(size / 2));
    const c = document.createElement("canvas");
    c.width = size;
    c.height = Math.max(1, Math.round(size * ratio));
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(from, 0, 0, c.width, c.height);
    if (size <= w) return c;
    from = c;
  }
}
/** A copy of a scaled image with the color filters applied. */
function filtered(
  plain: HTMLCanvasElement,
  f: { hue: number; saturation: number; brightness: number; contrast: number },
) {
  const c = document.createElement("canvas");
  c.width = plain.width;
  c.height = plain.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(plain, 0, 0);
  try {
    const data = ctx.getImageData(0, 0, c.width, c.height),
      d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const [r, g, b] = filterRgb(d[i], d[i + 1], d[i + 2], f);
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
    }
    ctx.putImageData(data, 0, 0);
  } catch {
    // A cross-origin image without CORS can't be read: draw it unfiltered.
  }
  return c;
}

// ---- clip masks and blending ---------------------------------------------------------
const clipped = new WeakMap<
  MMStamp,
  { key: string; canvas: HTMLCanvasElement }
>();
/**
 * What a stamp draws: its picture, or — clip "texture" — its shape filled
 * with the texture, the picture's lines and shading multiplied on top. The
 * texture is anchored to the map (W × H = the map in stage px), so stamps
 * side by side share one continuous surface.
 */
export function stampPicture(
  o: MMStamp,
  px: number,
  W: number,
  H: number,
  onReady?: () => void,
): HTMLCanvasElement | null {
  const base = stampRaster(o, px, onReady);
  if (!base || o.clip !== "texture" || !o.clipSource) return base;
  // An uploaded texture may arrive later: draw again then.
  const key = `${base.width}|${W}|${H}|${isUploadedTexture(o.clipSource.texture) ? texturesVersion() : 0}`,
    hit = clipped.get(o);
  if (hit?.key === key) return hit.canvas;
  const c = document.createElement("canvas");
  c.width = base.width;
  c.height = base.height;
  const ctx = c.getContext("2d")!,
    { w, h } = stampExtent(o, W),
    center = stampCenter(o, W, H);
  ctx.drawImage(base, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.save();
  // The raster has the art's proportions; the stamp may be stretched.
  ctx.scale(c.width / w, c.height / h);
  fillSource(ctx, o.clipSource, W, center.x - w / 2, center.y - h / 2, w, h);
  ctx.restore();
  ctx.globalCompositeOperation = "multiply";
  ctx.drawImage(base, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(base, 0, 0);
  clipped.set(o, { key, canvas: c });
  return c;
}

/** How a stamp is composited in its layer: an eraser cuts, otherwise its
 * blend mode — unless the layer blends as a whole. */
export function stampCompositeOp(
  o: Pick<MMStamp, "clip" | "blend">,
  layer: Pick<MMLayer, "blend">,
): GlobalCompositeOperation | undefined {
  if (o.clip === "erase") return "destination-out";
  if (layer.blend && layer.blend !== "normal") return undefined;
  return o.blend && o.blend !== "normal" ? o.blend : undefined;
}

// ---- thumbnails ----------------------------------------------------------------------
const thumbs = new Map<string, string>();
/** A small picture of an asset in its set's colors, for the catalog: a PNG
 * data URL, or the app's own preview file for its painted stamps. */
export function stampThumb(
  assetKey: string,
  ink?: string,
  fill?: string | null,
  onReady?: () => void,
  size = 128,
) {
  const own = stampAsset(assetKey);
  if (own?.kind === "image" && own.local) return own.thumbUrl ?? own.url;
  const set = setOfAsset(assetKey),
    i = ink ?? set?.ink ?? "#3a2e22",
    f = fill === undefined ? (set?.fill ?? null) : fill,
    key = `${assetKey}|${i}|${f}|${size}`;
  const hit = thumbs.get(key);
  if (hit) return hit;
  const r = stampRaster(
    {
      asset: assetKey,
      ink: i,
      fill: f,
      hue: 0,
      saturation: 0,
      brightness: 0,
      contrast: 0,
    },
    size,
    onReady,
  );
  if (!r) return null;
  const url = r.toDataURL("image/png");
  thumbs.set(key, url);
  return url;
}

// ---- shadows ---------------------------------------------------------------------------
/** The soft ground shadow of built-in sets, and of layers by default. */
export const DEFAULT_SHADOW: ShadowSettings = {
  color: "#1c140b",
  opacity: 0.35,
  blur: 0.06,
  angle: 50,
  distance: 0.05,
};
/** The shadow a stamp actually gets (null: none). */
export function resolveShadow(
  o: Pick<MMStamp, "asset" | "shadow" | "customShadow">,
  layer: Pick<MMLayer, "stampShadow">,
): ShadowSettings | null {
  switch (o.shadow) {
    case "none":
      return null;
    case "custom":
      return o.customShadow ?? DEFAULT_SHADOW;
    case "layer":
      return layer.stampShadow ?? DEFAULT_SHADOW;
    default:
      return setOfAsset(o.asset)?.shadow ? DEFAULT_SHADOW : null;
  }
}
