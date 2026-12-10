import Konva from "konva";
import { ensureTextures, texturesSettled } from "../brush/textures";
import { exportGpuLand, snapshotGpuLand } from "../brush/gl/GpuLandLayerNode";
import { renderLandLayer } from "../brush/landLayer";
import { layerSeed } from "../brush/coastStyles";
import { LAND_PENDING_NAME, landImageId } from "../brush/LandLayerNode";
import { renderPaint } from "../brush/engine";
import { STAMP_IMAGE } from "../stamps/StampNode";
import { stampPicture } from "../stamps/render";
import type {
  CoastEffect,
  MMLand,
  MMLayer,
  MMPaint,
  MMProject,
  MMText,
  PaintSource,
} from "../types";
import type { TextureUsage } from "../brush/textureUsage";
import type { MapPart } from "./vectorExport";
import type React from "react";

/**
 * What the map renderers read from the editor: the map, its sizes, and the
 * Konva layers it is drawn on (read when a render runs, not before).
 */
export interface MapRenderSource {
  project: MMProject;
  /** The map's displayed size, in stage pixels. */
  W: number;
  H: number;
  textureUse: TextureUsage;
  landByLayer: Map<
    string,
    { lands: MMLand[]; paints: MMPaint[]; base: PaintSource; fx: CoastEffect }
  >;
  ensureTextFonts: () => Promise<void>;
  layerBlendOf: (node: Konva.Layer) => GlobalCompositeOperation;
  stageRef: React.RefObject<Konva.Stage | null>;
  konvaLayersRef: React.RefObject<Map<string, Konva.Layer>>;
  gridGroupRef: React.RefObject<Konva.Group | null>;
  overlayLayerRef: React.RefObject<Konva.Layer | null>;
  uiLayerRef: React.RefObject<Konva.Layer | null>;
}

export function findNode(stage: Konva.Stage, id: string): Konva.Node | null {
  return stage.findOne((n: Konva.Node) => n.id() === id) ?? null;
}

/** Rasterises just the map at the project's native resolution.
 *  - Editor-only chrome (snap grid, drafts/marquee, brush cursor, selection
 *    Transformer) is hidden for the capture and restored synchronously, so
 *    it never ends up in the print and never flashes on screen.
 *  - Each layer is rendered on its own and then stacked, exactly like the
 *    on-screen layer canvases — so an eraser or a blend mode only ever acts
 *    within its own layer, as it does while editing.
 *  - Land layers are rebuilt at full resolution (in the worker) with every
 *    edit included; paint on other layers is re-rendered at full resolution
 *    too (not upscaled from the screen raster), so textures stay crisp. */
export async function renderMapCanvas(
  src: MapRenderSource,
  stage: Konva.Stage,
  scale = 1,
): Promise<HTMLCanvasElement> {
  const parts = await renderMapParts(src, stage, scale, () => false);
  return (parts[0] as Extract<MapPart, { kind: "raster" }>).canvas;
}
/** The map in parts, bottom to top, for vector exports: pictures of
 *  everything else, split wherever a `vector` text sits between them, and
 *  those texts (see export/vectorExport). With no vector texts, one picture. */
export async function renderMapParts(
  src: MapRenderSource,
  stage: Konva.Stage,
  scale: number,
  vector: (o: MMText) => boolean,
): Promise<MapPart[]> {
  // The project's own pixel size × scale (W/H are rounded display sizes).
  // Land, paint and stamps are re-rendered at that size, never upscaled.
  const outW = Math.max(1, Math.round(src.project.width * scale)),
    outH = Math.max(1, Math.round(src.project.height * scale)),
    ratio = outW / src.W;
  // Texts are vector outlines, drawn afresh at the output size — once their fonts are in.
  await src.ensureTextFonts();
  // Uploaded textures this map uses, all here (not their stand-ins).
  await ensureTextures(src.textureUse.used);
  await texturesSettled();
  // Full-resolution land layers first (async), then the synchronous capture.
  const landImages = new Map<string, HTMLCanvasElement | null>();
  for (const layer of src.project.layers) {
    const land = layer.visible ? src.landByLayer.get(layer.id) : undefined;
    if (!land) continue;
    const gpu = exportGpuLand(layer.id, outW, outH);
    if (gpu !== undefined) {
      landImages.set(layer.id, gpu);
      continue;
    }
    const img = await renderLandLayer(
      {
        layerId: layer.id,
        ...land,
        seed: layerSeed(layer.id),
        wrap: !!src.project.seamless,
      },
      outW,
      outH,
    );
    landImages.set(layer.id, img?.image ?? null);
  }
  const chrome = [
    src.gridGroupRef.current,
    src.overlayLayerRef.current,
    src.uiLayerRef.current,
  ].filter((n): n is Konva.Group | Konva.Layer => !!n);
  const wasVisible = chrome.map((n) => n.visible());
  // Swap screen rasters for print-resolution ones (restored afterwards).
  const swapped: { node: Konva.Node; attrs: Konva.NodeConfig }[] = [];
  const swap = (node: Konva.Node, attrs: Konva.NodeConfig) => {
    swapped.push({
      node,
      attrs: Object.fromEntries(
        Object.keys(attrs).map((k) => [k, node.getAttr(k)]),
      ),
    });
    node.setAttrs(attrs);
  };
  // Not-yet-merged land edits: the full-res images already contain them.
  for (const n of stage.find((x: Konva.Node) => x.name() === LAND_PENDING_NAME))
    swap(n, { visible: false });
  // Stamps: their art redrawn at print size (uploaded images are already full size).
  for (const layer of src.project.layers) {
    if (!layer.visible) continue;
    for (const o of layer.objects) {
      if (o.kind !== "stamp") continue;
      const node = (findNode(stage, o.id) as Konva.Group | null)?.findOne(
          `.${STAMP_IMAGE}`,
        ),
        hi = node ? stampPicture(o, o.size * outW, outW, outH) : null;
      if (node && hi) swap(node, { image: hi });
    }
  }
  for (const layer of src.project.layers) {
    if (!layer.visible) continue;
    if (landImages.has(layer.id)) {
      const node = findNode(stage, landImageId(layer.id)),
        img = landImages.get(layer.id) ?? null;
      if (node)
        swap(node, {
          image: img ?? undefined,
          visible: !!img,
          x: 0,
          y: 0,
          width: src.W,
          height: src.H,
        });
      continue;
    }
    for (const o of layer.objects) {
      if (o.kind !== "paint") continue;
      const node = findNode(stage, o.id),
        hi = node ? renderPaint(o, outW, outH) : null;
      if (!node || !hi) continue;
      swap(node, {
        image: hi.canvas,
        x: hi.x / ratio,
        y: hi.y / ratio,
        width: hi.canvas.width / ratio,
        height: hi.canvas.height / ratio,
      });
    }
  }
  chrome.forEach((n) => n.visible(false));
  // Visibility changed while splitting a layer (restored afterwards).
  const shown = new Map<Konva.Node, boolean>();
  const show = (n: Konva.Node, v: boolean) => {
    if (!shown.has(n)) shown.set(n, n.visible());
    n.visible(v && shown.get(n)!);
  };
  try {
    const parts: MapPart[] = [];
    let chunk: HTMLCanvasElement | null = null;
    const draw = (layer: Konva.Layer) => {
      if (!chunk) {
        chunk = document.createElement("canvas");
        chunk.width = outW;
        chunk.height = outH;
      }
      const ctx = chunk.getContext("2d")!;
      ctx.globalCompositeOperation = src.layerBlendOf(layer);
      ctx.drawImage(
        layer.toCanvas({
          x: 0,
          y: 0,
          width: src.W,
          height: src.H,
          pixelRatio: ratio,
        }),
        0,
        0,
        outW,
        outH,
      );
    };
    const flush = () => {
      if (chunk) parts.push({ kind: "raster", canvas: chunk });
      chunk = null;
    };
    for (const layer of stage.getLayers()) {
      if (
        !layer.visible() ||
        layer === src.overlayLayerRef.current ||
        layer === src.uiLayerRef.current
      )
        continue;
      let mapLayer: MMLayer | undefined;
      for (const [id, n] of src.konvaLayersRef.current)
        if (n === layer) mapLayer = src.project.layers.find((l) => l.id === id);
      const objects = mapLayer?.objects.filter((o) => !o.hidden) ?? [];
      // A masked layer stays one picture: its mask clips its texts too.
      const masked = objects.some(
        (o) => o.kind === "shape" && o.fill.type === "mask",
      );
      const isVector = objects.map(
        (o) => !masked && o.kind === "text" && vector(o),
      );
      if (!mapLayer || !isVector.some(Boolean)) {
        draw(layer);
        continue;
      }
      // Split the layer at its vector texts: each run of other objects is
      // its own picture (the layer's land and textures go with the first).
      const nodes = objects.map((o) => findNode(stage, o.id));
      const base = layer
        .getChildren()
        .filter(
          (c) =>
            !nodes.some(
              (n) =>
                n &&
                (n === c ||
                  (c instanceof Konva.Container && c.isAncestorOf(n))),
            ),
        );
      let from = 0,
        run = 0;
      const drawRun = (to: number) => {
        if (from === to && run > 0) return;
        for (const c of base) show(c, run === 0);
        nodes.forEach(
          (n, i) => n && show(n, !isVector[i] && i >= from && i < to),
        );
        draw(layer);
        run++;
      };
      objects.forEach((o, i) => {
        if (!isVector[i]) return;
        drawRun(i);
        flush();
        parts.push({
          kind: "text",
          o: o as MMText,
          opacity: layer.opacity(),
        });
        from = i + 1;
      });
      drawRun(objects.length);
      for (const c of base) show(c, true);
      nodes.forEach((n) => n && show(n, true));
    }
    flush();
    if (!parts.length || parts[0].kind !== "raster") {
      const blank = document.createElement("canvas");
      blank.width = outW;
      blank.height = outH;
      parts.unshift({ kind: "raster", canvas: blank });
    }
    return parts;
  } finally {
    for (const [n, v] of shown) n.visible(v);
    chrome.forEach((n, i) => n.visible(wasVisible[i]));
    for (const { node, attrs } of swapped.reverse()) node.setAttrs(attrs);
  }
}

/** The map as drawn on screen, at most `maxWidth` wide (never upscaled),
 *  without the editor's chrome: the gallery preview and the live globe. */
export async function captureMapCanvas(
  src: MapRenderSource,
  maxWidth: number,
): Promise<HTMLCanvasElement | null> {
  const stage = src.stageRef.current;
  if (!stage || src.W <= 0) return null;
  await src.ensureTextFonts();
  const chrome = [
    src.gridGroupRef.current,
    src.overlayLayerRef.current,
    src.uiLayerRef.current,
  ].filter((n): n is Konva.Group | Konva.Layer => !!n);
  const wasVisible = chrome.map((n) => n.visible());
  chrome.forEach((n) => n.visible(false));
  // GPU land layers show only what's on screen: the whole layer, small.
  const k = Math.min(src.project.width / src.W, maxWidth / src.W),
    restore: (() => void)[] = [];
  for (const layer of src.project.layers) {
    if (!layer.visible || layer.role !== "land") continue;
    const node = findNode(stage, landImageId(layer.id)) as Konva.Image | null,
      snap = node
        ? snapshotGpuLand(
            layer.id,
            Math.max(1, Math.round(src.W * k)),
            Math.max(1, Math.round(src.H * k)),
          )
        : undefined;
    if (!node || snap === undefined) continue;
    const old = node.getAttrs(),
      keep = {
        image: old.image,
        x: node.x(),
        y: node.y(),
        width: node.width(),
        height: node.height(),
        visible: node.visible(),
      };
    node.setAttrs({
      image: snap ?? undefined,
      x: 0,
      y: 0,
      width: src.W,
      height: src.H,
      visible: !!snap,
    });
    restore.push(() => node.setAttrs(keep));
  }
  let canvas: HTMLCanvasElement;
  try {
    canvas = stage.toCanvas({
      x: 0,
      y: 0,
      width: src.W,
      height: src.H,
      pixelRatio: k,
    });
  } finally {
    chrome.forEach((n, i) => n.visible(wasVisible[i]));
    restore.forEach((f) => f());
  }
  return canvas;
}
