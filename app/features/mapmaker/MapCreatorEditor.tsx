"use client";
import type React from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useTranslation } from "react-i18next";
import Konva from "konva";
import {
  Stage,
  Layer,
  Rect,
  Line,
  Circle,
  Group,
  Image as KonvaImage,
  Shape,
  Transformer,
} from "react-konva";
import "../../lib/i18n";
import { isHidden, useContentControls } from "./contentControls";
import { Glyph } from "./glyphs";
import { BrushPanel, PAINT_MODES } from "./brush/BrushPanel";
import { LandPanel } from "./brush/LandPanel";
import { PaintNode } from "./brush/PaintNode";
import {
  LAND_PENDING_NAME,
  LandLayerNode,
  landImageId,
  landOnGpu,
} from "./brush/LandLayerNode";
import {
  exportGpuLand,
  liveLand,
  snapshotGpuLand,
} from "./brush/gl/GpuLandLayerNode";
import { LandDraftOutline, landDraft } from "./brush/LandDraftOutline";
import { CoastEffectPanel } from "./brush/CoastEffectPanel";
import { renderLandLayer } from "./brush/landLayer";
import { layerSeed, resolveCoast } from "./brush/coastStyles";
import {
  LiveStroke,
  colorize,
  gridCellAt,
  makeCanvas,
  paintCompositeOp,
  renderPaint,
  type RenderedPaint,
  type StrokeStyle,
} from "./brush/engine";
import {
  DEFAULT_LAND_TOOL,
  LAND_MODES,
  LiveLandStroke,
  landSettings,
  loadLandTool,
  renderLand,
  saveLandTool,
  type LandToolState,
} from "./brush/land";
import { mulberry32, newSeed } from "./brush/noise";
import {
  DEFAULT_SOURCE,
  loadFavorites,
  saveFavorites,
  type FavoriteBrush,
} from "./brush/presets";
import {
  brushBase,
  loadBrushState,
  saveBrushState,
  type BrushState,
} from "./brush/state";
import {
  ensureTextures,
  isUploadedTexture,
  subscribeTextures,
  textureLabel,
  texturesSettled,
} from "./brush/textures";
import {
  loadTextureLibrary,
  syncTextureFavorites,
} from "./brush/textureLibrary";
import { TextureUsageContext, textureUsage } from "./brush/textureUsage";
import { LineShapeNode } from "./lines/LineShape";
import { tracePath } from "./lines/render";
import { LINE_DRAW_MODES, LinePanel } from "./lines/LinePanel";
import { LineNodeEditor } from "./lines/LineNodeEditor";
import {
  baseLook as lineBaseLook,
  builtinLineStyles,
  loadLineTool,
  saveLineTool,
  stampFromSet,
  withSet,
  type LineStyle,
  type LineToolState,
} from "./lines/state";
import {
  fitTrail,
  reverseNodes,
  shiftNodes,
  snapAngle,
  transformNodes,
  type LineNode,
  type Vec,
} from "./lines/geometry";
import { lineAssetKeys, lineSet, lineSetLabel } from "./lines/catalog";
import { useLineLibrary } from "./lines/remote";
import { ShapeMaskNode, ShapeShapeNode } from "./shapes/ShapeNode";
import {
  COMBINE_GLYPH,
  SHAPE_DRAW_MODES,
  ShapePanel,
  type PartRow,
} from "./shapes/ShapePanel";
import {
  ShapeDoorsEditor,
  ShapeGuides,
  ShapePartsEditor,
} from "./shapes/ShapeEditors";
import {
  baseShapeLook,
  builtinShapeStyles,
  freshLook,
  loadShapeTool,
  saveShapeTool,
  SHAPE_COMBINES,
  shapeLookOf,
  type ShapeStyle,
  type ShapeToolState,
} from "./shapes/state";
import { useShapeLibrary } from "./shapes/remote";
import {
  combineParts,
  containsPoint,
  findPath,
  flattenParts,
  isGroup,
  locatePart,
  measure as measureOutline,
  movePart,
  nearestPath,
  outline as shapeOutlineOf,
  partsBox,
  paths as shapePaths,
  primFromDrag,
  primNodes,
  releaseParts,
  replacePart,
  SHAPE_LIMITS,
  shiftShape,
  transformShape,
  withNodes,
  withPrim,
} from "./shapes/geometry";
import { shapeReach } from "./shapes/render";
import {
  createFolder,
  createLayer,
  pushRecent,
  resolutionBadge,
} from "./domain";
import {
  addFolderTo,
  addLayerTo,
  dissolveFolder,
  layerPixelRatio,
  MAX_FOLDERS,
  MAX_LAYERS,
  moveNode,
  moveToBottom,
  normalizeFolders,
  patchFolder,
  removeNode,
  stepNode,
  withFolders,
} from "./layers/folders";
import { LayerTree } from "./layers/LayerTree";
import { useHistory } from "./hooks/useHistory";
import { useWindowKeys } from "./hooks/useWindowKeys";
import { useStoredState } from "./hooks/useStoredState";
import { HistoryPanel } from "./components/HistoryPanel";
import { EditorTour, replayTour } from "./components/EditorTour";
import {
  MenuHint,
  MenuRow,
  MultiSelectionBar,
  ObjectQuickBar,
  Slider,
} from "./components/EditorControls";
import { EditTarget } from "./components/EditTarget";
import { deleteProject, exportProjectToFile, saveProject } from "./storage";
import { useCloudSync } from "./cloud/useCloudSync";
import { CloudStatusBar, ConflictDialog } from "./cloud/CloudControls";
import { RevisionsDialog } from "./cloud/RevisionsDialog";
import { GlobeGuides, GlobePing } from "./globe/GlobeGuides";
import { useGlobePreview } from "./globe/useGlobePreview";

// The live globe (Three.js) loads only when its panel is first opened.
const GlobePanel = dynamic(() => import("./globe/GlobePanel"), {
  ssr: false,
  loading: () => <aside className="mm-globe-panel loading" />,
});
import { UpgradeDialog } from "../account/UpgradeDialog";
import { GUEST_LIMITS } from "../account/types";
import { ExportImageDialog } from "./components/ExportImageDialog";
import {
  IMAGE_FORMATS,
  fileName,
  type ExportSize,
  type ImageFormat,
} from "./export/imageFormats";
import { downloadBlob, encodeMapImage } from "./export/encodeImage";
import {
  encodeSvg,
  encodeVectorPdf,
  isVectorText,
  prepareTextExport,
  type MapPart,
  type TextExportMode,
} from "./export/vectorExport";
import {
  pressed,
  shortcutLabel,
  shortcutLabels,
  useShortcuts,
  type ShortcutId,
} from "./shortcuts";
import { maps } from "../account/api";
import { useAuth } from "../account/AuthProvider";
import { saveHandoff } from "../studio/storage/projects";
import { DEFAULT_DOCUMENT } from "../studio/domain/types";
import type {
  CloudBinding,
  CoastEffect,
  LandMode,
  LayerRole,
  MMBrush,
  MMLand,
  MMLayer,
  MMLine,
  LineLook,
  MMObject,
  MMPaint,
  MMPatch,
  MMProject,
  MMShape,
  PaintMode,
  PaintPoint,
  PaintSource,
  Point,
  MMStamp,
  MMText,
  NameRank,
  ShapeLook,
  ShapeOp,
  ShapePart,
  ShapePath,
  ShapePrim,
  ShapePrimKind,
  TextLook,
} from "./types";
import { ApiError } from "@/lib/api/client";
import { clampToMap, sizeReadout } from "./sizePreview";
import {
  catalogVersion as stampCatalogVersion,
  setOfAsset,
  stampSet,
  subscribeCatalog as subscribeStampCatalog,
} from "./stamps/catalog";
import {
  StampUsageContext,
  stampUsage,
  syncStampFavorites,
} from "./stamps/stampLooks";
import type { StampChoice } from "./stamps/stampCatalog";
import { importPack } from "./stamps/packIO";
import { replaceTargets, type ReplaceScope } from "./stamps/replace";
import { noteRecent, syncCollections } from "./stamps/shelf";
import { clearLibrary, loadLibrary, resolvePlaced } from "./stamps/remote";
import { uploadStamps } from "./stamps/upload";
import {
  applyPressure,
  classifyWheel,
  controls as currentControls,
  pinchState,
  prefersReducedMotion,
  updateControls,
  useControls,
  wheelAction,
  type WheelMemory,
} from "./controls";
import { useViewNavigation } from "./hooks/useViewNavigation";
import { ControlsDialog } from "./components/ControlsSettings";
import { errorMessage } from "../account/ui";
import {
  measureGeorgia,
  migrateObject,
  migrateProject,
} from "./stamps/migrate";
import { MapTextNode } from "./text/TextShape";
import { TextPanel } from "./text/TextPanel";
import {
  buildCity,
  growForest,
  raiseMountains,
  type Ground,
  type Made,
} from "./smart/generate";
import { obstacles, waterAt } from "./smart/ground";
import {
  loadSmart,
  saveSmart,
  SMART_RANGES,
  type SmartKind,
} from "./smart/state";
import {
  arrangeNames,
  autoRank,
  DEFAULT_NAMES,
  namesBeyond,
  overlappedNames,
} from "./text/names";
import { InlineTextEditor } from "./text/InlineTextEditor";
import {
  BUILTIN_TEXT_STYLES,
  DEFAULT_TEXT_PATH,
  baseTextLook,
  loadTextTool,
  lookOfText,
  makeText,
  saveTextTool,
  type TextToolState,
} from "./text/state";
import { useTextLibrary } from "./text/remote";
import { validLook as validTextLook } from "./text/validate";
import {
  attachTo,
  defaultTextPath,
  followStamps,
  pathMiddle,
  remapAttachments,
  shiftText,
  textAlongLine,
  textTitle,
} from "./text/objects";
import { shapeText, neededFiles } from "./text/shape";
import {
  fontsVersion,
  loadFile,
  loadHarfBuzz,
  loadWebFont,
  onFontsChange,
} from "./text/fontStore";
import { flatten } from "./lines/geometry";
import { STAMP_IMAGE, StampNode } from "./stamps/StampNode";
import { StampCovers, type StampCoversHandle } from "./stamps/StampCovers";
import { insertByDepth, settleMoved, stampsInFront } from "./stamps/depth";
import { repivot } from "./stamps/geometry";
import { LayerStampSettings } from "./stamps/LayerStampSettings";
import {
  alignDeltas,
  distributeDeltas,
  pickable,
  shiftPatch,
  withGroups,
  type AlignMode,
  type Rect as Box,
} from "./arrange";
import { StampPanel, setLabel } from "./stamps/StampPanel";
import {
  isStampsOffline,
  resolveShadow,
  stampCompositeOp,
  stampPicture,
  stampsDrawn,
} from "./stamps/render";
import {
  Scatter,
  factoryLook as stampFactoryLook,
  loadStampState,
  lookOf,
  makeStamp,
  saveStampState,
  selectSet,
  type StampLook,
  type StampToolState,
} from "./stamps/state";

type Tool = "select" | "brush" | "land" | "stamp" | "line" | "shape" | "text";
const TOOLS: { key: Tool; labelKey: string }[] = [
  { key: "select", labelKey: "mmToolSelect" },
  { key: "brush", labelKey: "mmToolBrush" },
  { key: "land", labelKey: "mmToolLand" },
  { key: "stamp", labelKey: "mmToolStamp" },
  { key: "line", labelKey: "mmToolLine" },
  { key: "shape", labelKey: "mmToolShape" },
  { key: "text", labelKey: "mmToolText" },
];
const HINT_KEY: Record<Tool, string> = {
  select: "mmShortcutHintSelect",
  brush: "mmShortcutHintBrush",
  land: "mmShortcutHintLand",
  stamp: "mmShortcutHintStamp",
  line: "lnHintPen",
  shape: "shHintRect",
  text: "txHintTool",
};
// ---------------------------------------------------------------------------
// Local, editor-only constants/types. Shared, reusable pieces (the object
// model, resolution/aspect presets, storage, the small toolbar widgets) live
// in ./types.ts, ./domain.ts, ./storage.ts and ./components/EditorControls —
// this file is the editor's own page-level orchestration.
// ---------------------------------------------------------------------------
// -----------------------------------------------------------------------------
// Drawing limits & tuning
// -----------------------------------------------------------------------------
const NO_NAMES: ReadonlySet<string> = new Set();
const MAX_OBJECTS_PER_LAYER = 3000,
  MAX_POLYGON_POINTS = 300,
  /** Clicking within this distance of a polygon's first vertex closes it. */
  REGION_CLOSE_PX = 10,
  /** A click this close to the last vertex is ignored (double-click, jitter). */
  REGION_DUPLICATE_PX = 4,
  /** Display width that stroke softness and texture sizes were tuned at. Both
   * are scaled by `W / EFFECT_REF_WIDTH`, so they stay proportional to the
   * map at every zoom level and in the full-resolution print export. */
  EFFECT_REF_WIDTH = 900;

type StrokeDraft = Omit<MMBrush, "points">;
type ObjUpdater = (
  o: MMObject,
) =>
  | MMPatch
  | Partial<MMStamp>
  | Partial<MMLine>
  | Partial<MMText>
  | Partial<MMShape>;
type StagePoint = { x: number; y: number };
/** Drawing on a land layer: its base texture and its current land coverage
 * (null while it has no land) — texture previews are clipped to the land. */
type LandContext = { base: PaintSource; land: HTMLCanvasElement | null };
/** A Brush or Land gesture in progress: the recipe being built, the free
 * stroke's incremental live rasterizer, and the land layer it's drawn on. */
type DrawSession = {
  obj: MMPaint | MMLand;
  live: LiveStroke | LiveLandStroke | null;
  onLand: LandContext | null;
};
/** Freehand brush/lasso samples closer than this (screen px) are dropped. */
const PAINT_GAP_PX = 1.5,
  LASSO_GAP_PX = 3,
  MAX_PAINT_POINTS = 8000,
  MAX_GRID_CELLS = 4000;
/** Rounds a normalized coordinate for compact, stable storage. */
const q5 = (v: number) => Math.round(v * 1e5) / 1e5;
/** A line node rounded for storage (handles too). */
function roundNode(n: LineNode): LineNode {
  const out: LineNode = { x: q5(n.x), y: q5(n.y) };
  if (n.t) out.t = n.t;
  if (n.hi) out.hi = { x: q5(n.hi.x), y: q5(n.hi.y) };
  if (n.ho) out.ho = { x: q5(n.ho.x), y: q5(n.ho.y) };
  return out;
}
/** A line's look (the fields a style holds). */
function lineLookOf(o: MMLine): LineLook {
  return {
    mode: o.mode,
    stroke: o.stroke,
    stamp: o.stamp,
    opacity: o.opacity,
    ...(o.blend ? { blend: o.blend } : {}),
  };
}
/** Clicking this close (screen px) to a line's end continues it with the Pen. */
const LINE_END_PX = 8;

/** The id of a layer's mask node (see ShapeMask). */
const maskNodeId = (layerId: string) => `mask:${layerId}`;
/** Konva's `#id` selector compares the raw string, so ids must never be
 * CSS-escaped: `CSS.escape` turns a UUID's leading digit into `\3X `, which
 * then never matches (≈10 in 16 objects). A predicate lookup sidesteps
 * selector parsing entirely. */
/** The copied objects, kept per browser so they can be pasted into another map. */
const CLIPBOARD_KEY = "mapmaker-clipboard";
function storedClipboard(): { layerId: string; objs: MMObject[] } | null {
  try {
    const raw = localStorage.getItem(CLIPBOARD_KEY),
      objs = raw ? (JSON.parse(raw) as MMObject[]) : null;
    return Array.isArray(objs) && objs.length ? { layerId: "", objs } : null;
  } catch {
    return null;
  }
}
function findNode(stage: Konva.Stage, id: string): Konva.Node | null {
  return stage.findOne((n: Konva.Node) => n.id() === id) ?? null;
}
function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}
/** How far drawing reaches past each edge of the map, as a fraction of the
 * map: as far as a document's coordinates may go (-1..2, see
 * ./validation.ts). What lies outside the map is kept whole — the map is
 * only the frame it is seen through — so an Edge Shape or an ellipse
 * dragged across the edge keeps its exact shape, cut cleanly by the frame. */
const DRAW_REACH = 1;
/** A normalized coordinate kept within the drawing reach. */
function inReach(v: number) {
  return clamp(v, -DRAW_REACH, 1 + DRAW_REACH);
}
/** A stage point kept within the drawing reach. */
function reachPoint(p: StagePoint, stage: Konva.Stage): StagePoint {
  const w = stage.width(),
    h = stage.height();
  return {
    x: clamp(p.x, -w * DRAW_REACH, w * (1 + DRAW_REACH)),
    y: clamp(p.y, -h * DRAW_REACH, h * (1 + DRAW_REACH)),
  };
}
/** Wraps any angle into [-180, 180) to match the rotation sliders. */
function normalizeAngle(deg: number) {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}
function flattenPoints(points: Point[], w: number, h: number) {
  const out = new Array<number>(points.length * 2);
  for (let i = 0; i < points.length; i++) {
    out[i * 2] = points[i].x * w;
    out[i * 2 + 1] = points[i].y * h;
  }
  return out;
}

/** Applies `fn` to one layer; returns the same project object when nothing
 * changed, so the history reducer records no empty undo step. */
function mapLayer(
  p: MMProject,
  layerId: string,
  fn: (l: MMLayer) => MMLayer,
): MMProject {
  let changed = false;
  const layers = p.layers.map((l) => {
    if (l.id !== layerId) return l;
    const next = fn(l);
    if (next !== l) changed = true;
    return next;
  });
  return changed ? { ...p, layers, updatedAt: Date.now() } : p;
}
/** Patches many objects (in any layers) in one immutable update. Updaters
 * receive the object's *current* value, never a stale render-time copy. */
function applyObjectPatches(
  p: MMProject,
  updaters: Map<string, ObjUpdater>,
): MMProject {
  if (!updaters.size) return p;
  let changed = false;
  const layers = p.layers.map((l) => {
    if (!l.objects.some((o) => updaters.has(o.id))) return l;
    changed = true;
    return {
      ...l,
      objects: l.objects.map((o) => {
        const update = updaters.get(o.id);
        return update ? ({ ...o, ...update(o) } as MMObject) : o;
      }),
    };
  });
  return changed ? { ...p, layers, updatedAt: Date.now() } : p;
}

/** Look of legacy brush strokes (maps from before Brush Tool 2.0). */
function strokeAppearance(o: StrokeDraft, W: number) {
  const width = Math.max(0.5, o.size * W),
    soft = o.softness > 0;
  return {
    stroke: o.color,
    strokeWidth: width,
    opacity: o.opacity,
    tension: 0.4,
    lineCap: "round" as const,
    lineJoin: "round" as const,
    shadowEnabled: soft,
    shadowColor: o.color,
    shadowBlur: o.softness * 30 * (W / EFFECT_REF_WIDTH),
    shadowOpacity: soft ? 0.9 : 0,
    hitStrokeWidth: Math.max(12, width),
    perfectDrawEnabled: false,
  };
}
// =============================================================================
// The standalone map-creator page/editor
// =============================================================================
export function MapCreatorEditor({
  initial,
  onReplaceProject,
}: {
  initial: MMProject;
  /** Opens another version of the map in place of this one (cloud conflicts). */
  onReplaceProject: (project: MMProject) => void;
}) {
  const { t, i18n } = useTranslation(),
    router = useRouter(),
    { user, refresh: refreshUser } = useAuth();
  // What staff hid from the catalogs (fetched once; redraws the panels).
  useContentControls();

  // ---- Project state (undo/redo history) ----------------------------------
  // Maps saved before the Stamp Tool open with their icons as stamps.
  const [migratedInitial] = useState(() =>
    normalizeFolders(migrateProject(initial, measureGeorgia)),
  );
  /** The preview that follows the pointer while placing stamps. */
  const stampGhostRef = useRef<Konva.Group>(null);
  const stampCoversRef = useRef<StampCoversHandle>(null);
  /** Where a stamp was just placed: the next one's preview waits until the
   * pointer leaves it, so it doesn't seem to change what was placed. */
  const stampRestRef = useRef<StagePoint | null>(null);
  const {
    project: doc,
    updateProject,
    undo,
    redo,
    seal,
    canUndo,
    canRedo,
    past: historyPast,
    future: historyFuture,
    jumpTo: jumpToStep,
  } = useHistory(migratedInitial);
  /** The map as drawn and edited: `doc` with each layer hidden, locked and
   * faded by its folders. What is saved, exported as a file or kept in the
   * history is always `doc`. */
  const project = useMemo(() => withFolders(doc), [doc]);
  /** Every change goes through here: texts attached to a stamp follow it.
   * `coalesce` merges changes with the same key into one undo step. */
  const setProject = useCallback(
    (updater: (p: MMProject) => MMProject, coalesce?: string) =>
      updateProject((p) => followStamps(p, updater(p)), coalesce),
    [updateProject],
  );
  /** Each map layer's Konva layer (its own canvas), for layer blend modes. */
  const konvaLayersRef = useRef(new Map<string, Konva.Layer>());
  /** A Konva layer's blend mode, as a canvas composite operation. */
  function layerBlendOf(node: Konva.Layer): GlobalCompositeOperation {
    for (const [id, n] of konvaLayersRef.current)
      if (n === node) {
        const blend = project.layers.find((l) => l.id === id)?.blend;
        return blend && blend !== "normal" ? blend : "source-over";
      }
    return "source-over";
  }

  // ---- UI state: active layer/tool/selection, panels, view ----------------
  const [activeLayerId, setActiveLayerId] = useState(
    initial.layers[initial.layers.length - 1]?.id ?? "",
  );
  /** The folder picked in the Layers tab (new layers go into it). */
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [panelTab, setPanelTab] = useState<"objects" | "layers" | "history">(
    "layers",
  );
  const [objectSearch, setObjectSearch] = useState("");
  const [shortcutsVisible, setShortcutsVisible] = useState(true);
  /** The cloud map this project is saved as (unset: this device only). */
  const [cloud, setCloud] = useState<CloudBinding | undefined>(initial.cloud);
  /** A message over the canvas (e.g. an export the plan doesn't allow). */
  /** A message above the canvas: a problem (export limit) or a confirmation. */
  const [notice, setNotice] = useState<string | null>(null),
    [noticeOk, setNoticeOk] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [zoom, setZoom] = useState(1);
  /** The canvas area's size (the map fits in it at zoom 1). */
  const [view, setView] = useState({ w: 900, h: 600 });
  /** The person's mouse, trackpad, touch and pen settings (see ./controls). */
  const ctl = useControls();
  /** H: a left drag moves the view (for a mouse without a middle button, or a touchscreen). */
  const [handMode, setHandMode] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);

  const [recentColors, setRecentColors] = useState<string[]>([]),
    [stampTool, setStampTool] = useStoredState<StampToolState>(
      loadStampState,
      saveStampState,
    ),
    /** The Stamp tool's smart brushes, and the last stroke made with one. */
    [smart, setSmart] = useStoredState(loadSmart, saveSmart),
    [lastSmart, setLastSmart] = useState<{
      layer: string;
      kind: SmartKind;
      stroke: Point[];
      ids: Set<string>;
    } | null>(null),
    smartTrailRef = useRef<Konva.Line>(null),
    /** Multiple placement in progress: the stamps dropped so far. */
    /** The active layer's objects with the stamps being scattered. */
    [scatterDraft, setScatterDraft] = useState<MMObject[] | null>(null),
    [stampUpload, setStampUpload] = useState<{
      busy: boolean;
      error: string | null;
    }>({ busy: false, error: null }),
    /** The Stamp Catalog: open to pick a stamp, or to replace the selected ones. */
    [stampCatalog, setStampCatalog] = useState<"pick" | "replace" | null>(null),
    /** Bumped after each placement, so the next stamp (and its preview) is a new draw. */
    [stampDraw, setStampDraw] = useState(1);
  // ---- Text Tool state ----
  /** The look the next text gets; remembered per browser. */
  const [textTool, setTextTool] = useStoredState<TextToolState>(
      loadTextTool,
      saveTextTool,
    ),
    /** Typing on the map: the text (null until its first letter makes it) and where. */
    [textEdit, setTextEdit] = useState<{
      id: string | null;
      x: number;
      y: number;
      draft: string;
    } | null>(null),
    /** A text waiting for a click on a stamp to follow. */
    [attachPick, setAttachPick] = useState<string | null>(null),
    /** Reshaping the path under a text. */
    [pathEdit, setPathEdit] = useState<{ id: string; sel: number[] } | null>(
      null,
    ),
    /** Shift held (rotation snaps to 15°). */
    [shiftDown, setShiftDown] = useState(false),
    /** The value shown by the pointer while moving, turning or resizing. */
    [gestureInfo, setGestureInfo] = useState<{
      x: number;
      y: number;
      text: string;
    } | null>(null);
  // ---- Shape Tool state ----
  /** The Shape tool's mode, settings and the look new shapes get; per browser. */
  const [shapeTool, setShapeTool] = useStoredState<ShapeToolState>(
      loadShapeTool,
      saveShapeTool,
    ),
    /** A rectangle / ellipse / polygon / free shape preview is mounted. */
    [shapeDrafting, setShapeDrafting] = useState(false),
    /** Edit Nodes on a shape: which shape, which of its paths, which nodes. */
    [shapeEditState, setShapeEdit] = useState<{
      id: string;
      part: string | null;
      sel: number[];
    } | null>(null),
    /** Doors: the shape whose doors are shown, and the door picked. */
    [doorEdit, setDoorEdit] = useState<{
      id: string;
      portal: string | null;
    } | null>(null);
  // ---- Brush Tool 2.0 state ----
  /** Everything the Brush panel edits; remembered per browser. */
  const [brushState, setBrushState] = useStoredState<BrushState>(
      loadBrushState,
      saveBrushState,
    ),
    [favorites, setFavorites] = useStoredState<FavoriteBrush[]>(
      loadFavorites,
      saveFavorites,
      0,
    ),
    /** True while a paint gesture's live preview node is mounted. */
    [paintPreview, setPaintPreview] = useState(false),
    /** Polygon sub-tool: vertices placed so far (click-by-click). */
    [polyDraft, setPolyDraft] = useState<PaintPoint[] | null>(null),
    [showLayerMenu, setShowLayerMenu] = useState(false);
  /** Everything the Land panel edits; remembered per browser. */
  const [landTool, setLandTool] = useStoredState<LandToolState>(
    loadLandTool,
    saveLandTool,
  );
  // ---- Line Tool state ----
  /** The Line tool's mode, settings and the look new lines get; per browser. */
  // "Save as image" and the plan's export limit (guests: the free plan's).
  const [exportOpen, setExportOpen] = useState(false),
    [exportLimit, setExportLimit] = useState<number | null>(null);
  // The cloud map's history (cloud/RevisionsDialog).
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const exportMaxPx = user?.plan.max_export_px ?? GUEST_LIMITS.max_export_px;
  // The keyboard shortcuts in force (defaults, or the person's own).
  const keys = useShortcuts();
  const [lineTool, setLineTool] = useStoredState<LineToolState>(
      loadLineTool,
      saveLineTool,
    ),
    /** Pen: nodes placed so far (null when no line is being drawn). */
    [penDraft, setPenDraft] = useState<LineNode[] | null>(null),
    /** Free Draw / Pen preview mounted. */
    [lineDrafting, setLineDrafting] = useState(false),
    /** Edit Nodes: the line being reshaped and its selected nodes. */
    [nodeEditState, setNodeEdit] = useState<{
      id: string;
      sel: number[];
    } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null),
    stageRef = useRef<Konva.Stage>(null),
    transformerRef = useRef<Konva.Transformer>(null),
    gridGroupRef = useRef<Konva.Group>(null),
    overlayLayerRef = useRef<Konva.Layer>(null),
    uiLayerRef = useRef<Konva.Layer>(null),
    /** Live line preview (Free Draw trail, Pen rubber band), updated imperatively. */
    lineDraftRef = useRef<Konva.Shape>(null),
    /** Live shape preview (a drag, the Pen, a free outline), updated imperatively. */
    shapeDraftRef = useRef<Konva.Shape>(null),
    /** The outline of a part being drawn (dashed, above the map). */
    shapeDraftGuideRef = useRef<Konva.Shape>(null),
    /** The last pointer-down on a line (double-click → Edit Nodes). */
    lineClickRef = useRef<{ id: string; t: number } | null>(null),
    /** Pen: where the pointer is (stage px), for the rubber band to the next node. */
    penCursorRef = useRef<Vec | null>(null),
    marqueeRectRef = useRef<Konva.Rect>(null),
    /** Aborts the active window-level pointer gesture (stroke/marquee). */
    pointerSessionRef = useRef<(() => void) | null>(null),
    pendingPatchesRef = useRef<Map<string, ObjUpdater> | null>(null),
    /** Current canvas size, readable from long-lived pointer listeners. */
    viewRef = useRef({ w: 0, h: 0 }),
    clipboardRef = useRef<{ layerId: string; objs: MMObject[] } | null>(null),
    stageBoxRef = useRef<HTMLDivElement>(null),
    wheelMemoryRef = useRef<WheelMemory | null>(null),
    editMenuRef = useRef<HTMLDivElement>(null),
    contextMenuRef = useRef<HTMLDivElement>(null),
    /** Brush Tool: the gesture in progress, its preview node, the size cursor. */
    paintSessionRef = useRef<DrawSession | null>(null),
    paintImageRef = useRef<Konva.Image>(null),
    paintFrameRef = useRef(0),
    brushCursorRef = useRef<Konva.Circle>(null),
    /** The size-preview readout (updated imperatively, so a slider drag adds
     * no React renders). */
    sizeReadoutRef = useRef<HTMLDivElement>(null),
    pointerOverCanvasRef = useRef(false),
    sizeFlashRafRef = useRef<number | null>(null),
    sizePreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null),
    prevToolSizeRef = useRef<{ tool: string; size: number } | null>(null),
    layerMenuRef = useRef<HTMLDivElement>(null),
    polySeedRef = useRef(0),
    coastPanelRef = useRef<HTMLDivElement>(null),
    /** Current land coverage of each land layer (from LandLayerNode). */
    landMasksRef = useRef(new Map<string, HTMLCanvasElement>());
  const [spaceHeld, setSpaceHeld] = useState(false),
    [panningActive, setPanningActive] = useState(false),
    [hasClipboard, setHasClipboard] = useState(
      () => typeof window !== "undefined" && !!storedClipboard(),
    ),
    [showEditMenu, setShowEditMenu] = useState(false),
    [marqueeStart, setMarqueeStart] = useState<StagePoint | null>(null),
    [contextMenu, setContextMenu] = useState<{
      x: number;
      y: number;
      targetId: string | null;
    } | null>(null);

  // ---- Derived values (recomputed from state each render, kept out of state itself) ----
  const active =
    project.layers.find((l) => l.id === activeLayerId) ??
    project.layers[project.layers.length - 1];
  /** The active layer's own opacity, without its folders'. */
  const ownOpacity = doc.layers.find((l) => l.id === active?.id)?.opacity ?? 1;
  const activeFolder = doc.folders?.find((f) => f.id === activeFolderId);
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedLayer = project.layers.find((l) =>
    l.objects.some((o) => selectedIdSet.has(o.id)),
  );
  const selectedObjs = selectedLayer
    ? selectedLayer.objects.filter((o) => selectedIdSet.has(o.id))
    : [];
  const selectedObj = selectedObjs.length === 1 ? selectedObjs[0] : undefined;
  /** Selected lines, and the one being reshaped with Edit Nodes. */
  const selectedLines = selectedObjs.filter(
    (o): o is MMLine => o.kind === "line",
  );
  const editedLayer = nodeEditState
    ? project.layers.find((l) =>
        l.objects.some((o) => o.id === nodeEditState.id),
      )
    : undefined;
  const editedLine =
    (editedLayer?.objects.find((o) => o.id === nodeEditState?.id) as
      MMLine | undefined) ?? null;
  const nodeEditing =
    !!editedLine &&
    !!editedLayer &&
    editedLayer.visible &&
    !editedLayer.locked &&
    !editedLine.locked &&
    !editedLine.hidden;
  /** Edit Nodes, while its line still exists, is selected and can be changed. */
  const nodeEdit =
    nodeEditState && nodeEditing && selectedIds.includes(nodeEditState.id)
      ? nodeEditState
      : null;
  /** Selected shapes, the one being reshaped, and the one whose doors are shown. */
  const selectedShapes = selectedObjs.filter(
    (o): o is MMShape => o.kind === "shape",
  );
  const shapeLayerOf = (id: string | undefined) =>
    id
      ? project.layers.find((l) => l.objects.some((o) => o.id === id))
      : undefined;
  const editable = (l: MMLayer | undefined, o: MMObject | undefined) =>
    !!l && !!o && l.visible && !l.locked && !o.locked && !o.hidden;
  const shapeEditLayer = shapeLayerOf(shapeEditState?.id),
    shapeEditObj = shapeEditLayer?.objects.find(
      (o) => o.id === shapeEditState?.id,
    );
  /** Edit Nodes on a shape, while it exists, is selected and can be changed. */
  const shapeEdit =
    shapeEditState &&
    shapeEditObj?.kind === "shape" &&
    editable(shapeEditLayer, shapeEditObj) &&
    selectedIds.includes(shapeEditState.id)
      ? shapeEditState
      : null;
  const editedShape = shapeEdit ? (shapeEditObj as MMShape) : null;
  const doorLayer = shapeLayerOf(doorEdit?.id),
    doorObj = doorLayer?.objects.find((o) => o.id === doorEdit?.id);
  const doorShape =
    doorEdit &&
    tool === "shape" &&
    shapeTool.draw === "doors" &&
    doorObj?.kind === "shape" &&
    editable(doorLayer, doorObj)
      ? doorObj
      : null;
  /** Pen: an existing line being continued (hidden while its draft is shown). */
  const [penTarget, setPenTarget] = useState<{
    id: string;
    atStart: boolean;
  } | null>(null);
  /** Land layers: their land shapes, texture paint, base texture and coast. */
  const landByLayer = useMemo(() => {
    const m = new Map<
      string,
      { lands: MMLand[]; paints: MMPaint[]; base: PaintSource; fx: CoastEffect }
    >();
    for (const l of project.layers) {
      const fx = resolveCoast(l);
      if (!fx) continue;
      m.set(l.id, {
        fx,
        base: landSettings(l).base,
        lands: l.objects.filter(
          (o): o is MMLand => o.kind === "land" && !o.hidden,
        ),
        paints: l.objects.filter(
          (o): o is MMPaint => o.kind === "paint" && !o.hidden,
        ),
      });
    }
    return m;
  }, [project.layers]);
  /** The Land tool's target: the active layer, when it is a land layer. */
  const landTarget = active?.role === "land" ? active : null;
  /** The topmost land layer (what the Land tool switches to). */
  const topLand = [...project.layers].reverse().find((l) => l.role === "land");
  /** Brush & Land share their gestures; this is the active one's sub-tool. */
  const drawMode: PaintMode | LandMode =
    tool === "land" ? landTool.mode : brushState.mode;
  const onLandChange = useCallback(
    (layerId: string, land: HTMLCanvasElement | null) => {
      if (land) landMasksRef.current.set(layerId, land);
      else landMasksRef.current.delete(layerId);
    },
    [],
  );
  /** Layers whose coastline is being rebuilt right now (status bar hint). */
  const [coastBusy, setCoastBusy] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const onCoastBusy = useCallback((layerId: string, busy: boolean) => {
    setCoastBusy((cur) => {
      if (cur.has(layerId) === busy) return cur;
      const next = new Set(cur);
      if (busy) next.add(layerId);
      else next.delete(layerId);
      return next;
    });
  }, []);

  // ---- Effects: language direction, responsive canvas width, autosave,
  // selection Transformer, zoom-to-cursor, Edit-menu outside-click, shortcuts ----
  useEffect(() => {
    document.documentElement.lang = i18n.language;
    document.documentElement.dir = i18n.language === "ar" ? "rtl" : "ltr";
  }, [i18n.language]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () =>
      setView({
        w: Math.max(200, el.clientWidth),
        h: Math.max(160, el.clientHeight),
      });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Every change is also kept on this device (under the cloud map's id once
  // it has one), so work survives going offline or closing the tab. Edits
  // are written after a short pause; a finished cloud save is written at
  // once (so the device copy is never mistaken for newer unsaved work), and
  // anything still waiting is written when the page is left.
  const pendingLocal = useRef<MMProject | null>(null);
  const writeLocal = useCallback(() => {
    const next = pendingLocal.current;
    pendingLocal.current = null;
    if (next) void saveProject(next);
  }, []);
  const lastLocalBinding = useRef(cloud);
  useEffect(() => {
    pendingLocal.current = { ...doc, id: cloud?.id ?? doc.id, cloud };
    const bindingChanged = lastLocalBinding.current !== cloud;
    lastLocalBinding.current = cloud;
    if (bindingChanged) return writeLocal();
    const timer = setTimeout(writeLocal, 700);
    return () => clearTimeout(timer);
  }, [doc, cloud, writeLocal]);
  useEffect(() => {
    window.addEventListener("pagehide", writeLocal);
    return () => {
      window.removeEventListener("pagehide", writeLocal);
      writeLocal();
    };
  }, [writeLocal]);
  // Once uploaded, the device copy lives under the cloud id: drop the old one.
  useEffect(() => {
    if (cloud && cloud.id !== initial.id)
      void deleteProject(initial.id).catch(() => {});
  }, [cloud, initial.id]);

  // Layer blend modes: each layer is its own canvas, so the browser blends it
  // with the canvases beneath (and printing does the same, see renderMapCanvas).
  useEffect(() => {
    for (const l of project.layers) {
      const canvas = konvaLayersRef.current.get(l.id)?.getCanvas()._canvas;
      if (canvas)
        canvas.style.mixBlendMode =
          l.blend && l.blend !== "normal" ? l.blend : "";
    }
    // With very many layers, coarser canvases instead of running out of memory.
    const nodes = konvaLayersRef.current,
      ratio = layerPixelRatio(
        window.devicePixelRatio || 1,
        viewRef.current.w,
        viewRef.current.h,
        nodes.size,
      );
    for (const [id, node] of nodes) {
      const canvas = node.getCanvas(),
        want = id === activeLayerId ? window.devicePixelRatio || 1 : ratio;
      if (Math.abs(canvas.getPixelRatio() - want) < 0.01) continue;
      canvas.setPixelRatio(want);
      node.batchDraw();
    }
  });

  // ---- Textures: the catalog's library, favourites, and this map's own ----
  // (see ./brush/textureLibrary). The list is public; signed in adds "me".
  const signedIn = !!user;
  useEffect(() => {
    if (user === undefined) return;
    void loadTextureLibrary(signedIn);
    void syncTextureFavorites(signedIn);
  }, [signedIn, user]);
  // Recently used looks and every texture in the map, for the panels.
  const textureUse = useMemo(
    () => textureUsage(project.layers),
    [project.layers],
  );
  // Uploaded textures the map uses: their pictures, before they're needed.
  useEffect(() => {
    void ensureTextures(
      [...textureUse.used].filter((id) => isUploadedTexture(id)),
    );
  }, [textureUse.used]);
  // A texture's picture arrived: shapes and other canvas drawings redraw.
  useEffect(() => subscribeTextures(() => stageRef.current?.batchDraw()), []);

  // ---- Stamps from the server's library (see ./stamps/remote) ----
  // Guests see the published official library too; signing in adds their
  // own stamps (a fresh copy replaces the last one).
  useEffect(() => {
    if (user === undefined) return;
    if (user === null) clearLibrary();
    void loadLibrary();
    void syncStampFavorites(!!user);
    void syncCollections(user?.id ?? null);
  }, [user]);
  // This map's stamps: "Recently used" and the catalog's "Used in this map".
  const stampSetsVersion = useSyncExternalStore(
    subscribeStampCatalog,
    stampCatalogVersion,
    stampCatalogVersion,
  );
  const stampUse = useMemo(
    () => stampUsage(project.layers),
    // `stampSetsVersion`: uploaded sets arrived, so their stamps are known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project.layers, stampSetsVersion],
  );
  // Uploaded stamps this map uses, even ones the library no longer lists.
  useEffect(() => {
    if (!user) return;
    const keys = project.layers.flatMap((l) =>
      l.objects.flatMap((o) =>
        o.kind === "stamp"
          ? [o.asset]
          : o.kind === "line" && o.mode === "stamp"
            ? lineAssetKeys(o.stamp.parts)
            : [],
      ),
    );
    void resolvePlaced(keys);
  }, [user, project.layers]);
  /** Uploads pictures to My stamps. Returns the error message (also shown
   * in the panel), or null when it worked. */
  async function uploadOwnStamps(
    files: File[],
    asSet: boolean,
  ): Promise<string | null> {
    setStampUpload({ busy: true, error: null });
    try {
      const setId = await uploadStamps(files, asSet),
        set = setId ? stampSet(setId) : undefined;
      if (set) setStampTool((st) => selectSet(st, set));
      setStampUpload({ busy: false, error: null });
      return null;
    } catch (e) {
      const quota = user?.plan.upload_quota_bytes ?? 0,
        error =
          e instanceof ApiError && e.code === "plan_limit_reached"
            ? t("stUploadLimit", {
                quota: `${Math.round(quota / 1024 / 1024)} MB`,
              })
            : e instanceof Error && e.message === "emptyImage"
              ? t("stUploadEmpty")
              : errorMessage(t, e);
      setStampUpload({ busy: false, error });
      return error;
    } finally {
      void refreshUser();
    }
  }

  // ---- Line styles and line art from the server (see ./lines/remote) ----
  const describeLineError = useCallback(
    (e: unknown) =>
      e instanceof ApiError && e.code === "plan_limit_reached"
        ? t(e.body.limit === "line_styles" ? "lnStyleLimit" : "stUploadLimit", {
            max: e.body.max,
            quota: `${Math.round((user?.plan.upload_quota_bytes ?? 0) / 1024 / 1024)} MB`,
          })
        : errorMessage(t, e),
    [t, user],
  );
  const lineLib = useLineLibrary(user, describeLineError);
  const libraryStyles: LineStyle[] = useMemo(
    () => [...lineLib.own, ...lineLib.official],
    [lineLib.own, lineLib.official],
  );
  // ---- Shape styles from the server (see ./shapes/remote) ----
  const describeShapeError = useCallback(
    (e: unknown) =>
      e instanceof ApiError && e.code === "plan_limit_reached"
        ? t("shStyleLimit", { max: e.body.max })
        : errorMessage(t, e),
    [t],
  );
  const shapeLib = useShapeLibrary(user, describeShapeError);
  const shapeLibraryStyles: ShapeStyle[] = useMemo(
    () => [...shapeLib.own, ...shapeLib.official],
    [shapeLib.own, shapeLib.official],
  );

  // ---- Cloud saving (see ./cloud/useCloudSync) ----
  const sync = useCloudSync({
    project: doc,
    binding: cloud,
    setBinding: setCloud,
    user,
    onSignedOut: () => void refreshUser(),
    onReplaceProject,
    onRename: (name) =>
      setProject((p) => ({ ...p, name, updatedAt: Date.now() })),
    captureThumbnail,
    copySuffix: t("mmCopySuffix"),
  });

  /** Opens an earlier revision in place of the map, as an edit on top of
   * the current revision: the cloud save stores it as a new revision, so
   * the version it replaces stays in the history. The map keeps its name
   * (renaming isn't part of a map's history). */
  const restoreRevision = useCallback(
    async (revision: number) => {
      if (!cloud) return;
      const document = await maps.revision(cloud.id, revision);
      onReplaceProject({
        ...document,
        id: project.id,
        name: project.name,
        cloud,
        updatedAt: Date.now(),
      });
    },
    [cloud, project.id, project.name, onReplaceProject],
  );

  // Where the stage sits, for land layers that compose only what's on screen.
  const stageView = useMemo(
    () => ({ container: containerRef, box: stageBoxRef }),
    [],
  );

  // Zoom 1 fits the whole map in the view, with a margin.
  const fitScale = Math.max(
      0.01,
      Math.min((view.w - 48) / project.width, (view.h - 48) / project.height),
    ),
    displayScale = fitScale * zoom,
    W = Math.round(project.width * displayScale),
    H = Math.round(project.height * displayScale),
    tileW = W / project.tileCols,
    tileH = H / project.tileRows;

  // ---- Names: which are shown at this zoom (./text/names) ----
  const names = project.names ?? DEFAULT_NAMES;
  // Letters change size when their font arrives, and with them what overlaps.
  const fonts = useSyncExternalStore(onFontsChange, fontsVersion, () => 0);
  const namesOver = useMemo(
    () =>
      names.avoid
        ? overlappedNames(project.layers, project.height / project.width)
        : NO_NAMES,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [names.avoid, project.layers, project.height, project.width, fonts],
  );
  const namesFar = useMemo(
    () =>
      names.byZoom ? namesBeyond(project.layers, zoom, names.detail) : NO_NAMES,
    [names.byZoom, names.detail, project.layers, zoom],
  );
  /** A name that isn't drawn now. The selected ones always are. */
  const nameUnseen = (id: string) =>
    (namesOver.has(id) || namesFar.has(id)) && !selectedIdSet.has(id);

  // ---- The globe (./globe): where the map's gores are cut, and checks ----
  const {
    view: globeView,
    setView: setGlobeView,
    issues: globeIssues,
    ping: globePing,
    setPing: setGlobePing,
    globe,
    place: globePlace,
    active: globeActive,
    setGlobe,
    suggestedOffset: globeSuggestedOffset,
  } = useGlobePreview({ project, setProject, stageRef, W, H });

  useLayoutEffect(() => {
    viewRef.current = { w: W, h: H };
  }, [W, H]);
  // Never leave window-level pointer listeners behind on unmount.
  useEffect(() => {
    const session = pointerSessionRef;
    return () => session.current?.();
  }, []);

  // Objects on a hidden or locked layer stay selected but get no handles.
  // Paint and land strokes are raster-like, never transformed — like Inkarnate.
  const selectionEditable =
    !!selectedLayer && selectedLayer.visible && !selectedLayer.locked;
  useEffect(() => {
    const tr = transformerRef.current,
      stage = stageRef.current;
    if (!tr || !stage) return;
    const handleIds = selectedObjs
      .filter(
        (o) =>
          o.kind !== "paint" && o.kind !== "land" && !o.locked && !o.hidden,
      )
      .map((o) => o.id);
    const handles =
      (tool === "select" ||
        (tool === "text" && selectedObjs.every((o) => o.kind === "text"))) &&
      selectionEditable &&
      !nodeEdit &&
      !shapeEdit &&
      !pathEdit &&
      !textEdit;
    const nodes = handles
      ? handleIds
          .map((id) => findNode(stage, id))
          .filter((n): n is Konva.Node => !!n)
      : [];
    tr.nodes(nodes);
    // Lines and shapes are sized by their own W / H attributes (no x / y
    // change tells the Transformer they moved when the zoom changed).
    tr.forceUpdate();
    tr.getLayer()?.batchDraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    W,
    H,
    tool,
    selectedIds,
    project,
    selectionEditable,
    nodeEdit,
    shapeEdit,
    pathEdit,
    textEdit,
  ]);

  // Shift snaps rotation to 15° steps while turning with the handle.
  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === "Shift" && setShiftDown(true),
      up = (e: KeyboardEvent) => e.key === "Shift" && setShiftDown(false),
      blur = () => setShiftDown(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
  // Pen: redraw the in-progress line whenever a node is added.
  useEffect(() => {
    if (penDraft)
      requestAnimationFrame(() =>
        showPenPreview(penDraft, penCursorRef.current),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [penDraft, W, H, lineTool.look]);
  useEffect(() => {
    if (!showLayerMenu) return;
    const onDown = (e: PointerEvent) => {
      if (
        layerMenuRef.current &&
        !layerMenuRef.current.contains(e.target as Node)
      )
        setShowLayerMenu(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [showLayerMenu]);
  // Remove land, Polygon: outline the area the draft will open as water.
  useEffect(() => {
    if (!polyDraft || tool !== "land" || !landTool.erase) return;
    landDraft.set(
      polyDraft.length >= 3
        ? (buildDraft("polygon", polyDraft, polySeedRef.current) as MMLand)
        : null,
    );
    return () => landDraft.set(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [polyDraft, tool, landTool]);
  // Polygon sub-tool preview: re-rendered whenever a vertex is added.
  useEffect(() => {
    if (!polyDraft) return;
    // Land on the GPU: the draft is drawn into the land layer itself.
    if (tool === "land" && landOnGpu() && active) {
      liveLand.set(
        active.id,
        polyDraft.length >= 3
          ? (buildDraft("polygon", polyDraft, polySeedRef.current) as MMLand)
          : null,
      );
      return () => {
        if (liveLand.layerId === active.id) liveLand.set(null, null);
      };
    }
    const raf = requestAnimationFrame(() => {
      const node = paintImageRef.current;
      if (!node) return;
      const draft = buildDraft("polygon", polyDraft, polySeedRef.current);
      showPaintRaster(
        polyDraft.length >= 3
          ? previewRaster(draft, W, H, landContext())
          : null,
      );
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [polyDraft, W, H, brushState, landTool]);

  // The camera (see ./hooks/useViewNavigation): every way of moving or
  // zooming the view ends here. The map isn't redrawn mid-stroke.
  const nav = useViewNavigation({
    containerRef,
    boxRef: stageBoxRef,
    zoom,
    setZoom,
    busy: () => !!pointerSessionRef.current,
  });
  // Start (and come back after the window changes size) with the map centred.
  useEffect(() => {
    nav.center();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.w, view.h]);

  useEffect(() => {
    if (!showEditMenu) return;
    const onDocPointerDown = (e: PointerEvent) => {
      if (
        editMenuRef.current &&
        !editMenuRef.current.contains(e.target as Node)
      ) {
        setShowEditMenu(false);
      }
    };
    document.addEventListener("pointerdown", onDocPointerDown);
    return () => document.removeEventListener("pointerdown", onDocPointerDown);
  }, [showEditMenu]);

  useEffect(() => {
    if (!contextMenu) return;
    const onDocPointerDown = (e: PointerEvent) => {
      if (
        contextMenuRef.current &&
        !contextMenuRef.current.contains(e.target as Node)
      ) {
        setContextMenu(null);
      }
    };
    document.addEventListener("pointerdown", onDocPointerDown);
    return () => document.removeEventListener("pointerdown", onDocPointerDown);
  }, [contextMenu]);

  // ---- Keyboard shortcuts (./shortcuts) ----
  useWindowKeys({
    keydown: (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null,
        tag = target?.tagName;
      // A switch isn't typed into: only Space is its own.
      const isSwitch =
        tag === "INPUT" && (target as HTMLInputElement).type === "checkbox";
      if (isSwitch && e.code === "Space") return;
      if (
        (tag === "INPUT" && !isSwitch) ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      )
        return;
      // The controls dialog takes the keyboard (it records new shortcuts).
      if (controlsOpen) return;
      // So do the Texture and Stamp catalogs while open.
      if (target?.closest?.(".mm-txc") || stampCatalog) return;
      // Every key below comes from the shortcut table (./shortcuts), so the
      // texts that name keys, and custom shortcuts later on, always agree.
      const is = (id: ShortcutId) => pressed(e, id, keys);
      if (is("view.pan") && ctl.spacePan) {
        e.preventDefault();
        if (!spaceHeld) setSpaceHeld(true);
        return;
      }
      // ---- The view ----
      if (is("help.controls")) {
        e.preventDefault();
        setControlsOpen(true);
        return;
      }
      if (is("view.zoomIn") || is("view.zoomOut")) {
        e.preventDefault();
        nav.zoomAt(is("view.zoomIn") ? 1.25 : 1 / 1.25, null, {
          smooth: ctl.smoothZoom && !prefersReducedMotion(),
        });
        return;
      }
      if (is("view.fit")) {
        e.preventDefault();
        nav.fit();
        return;
      }
      if (is("view.actual")) {
        e.preventDefault();
        nav.zoomTo(1 / fitScale);
        return;
      }
      if (is("view.hand")) {
        e.preventDefault();
        setHandMode((h) => !h);
        return;
      }
      if (is("view.grid")) {
        e.preventDefault();
        setProject((p) => ({ ...p, snapToGrid: !p.snapToGrid }));
        return;
      }
      if (is("view.globeGuides")) {
        e.preventDefault();
        setGlobeView((v) => ({ guides: !v.guides }));
        return;
      }
      if (is("view.globe")) {
        e.preventDefault();
        setGlobeView((v) => ({ panel: !v.panel }));
        return;
      }
      if (is("edit.undo")) {
        e.preventDefault();
        undo();
        return;
      }
      if (is("edit.redo")) {
        e.preventDefault();
        redo();
        return;
      }
      if (is("file.save")) {
        e.preventDefault();
        sync.saveNow();
        return;
      }
      if (is("edit.copy") && selectedObjs.length) {
        e.preventDefault();
        copySelection();
        return;
      }
      if (is("edit.group") && selectedIds.length) {
        e.preventDefault();
        groupSelection();
        return;
      }
      if (is("edit.ungroup") && selectedIds.length) {
        e.preventDefault();
        ungroupSelection();
        return;
      }
      if (is("edit.paste") && (clipboardRef.current || storedClipboard())) {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      if (is("arrange.front") && selectedIds.length) {
        e.preventDefault();
        reorderObjects(selectedIds, "front");
        return;
      }
      if (is("arrange.back") && selectedIds.length) {
        e.preventDefault();
        reorderObjects(selectedIds, "back");
        return;
      }
      // ---- Line Tool: Pen and Edit Nodes keys come before object deletion ----
      if (penDraft && is("line.removeLast")) {
        e.preventDefault();
        if (penDraft.length <= 1) cancelDrafts();
        else setPenDraft(penDraft.slice(0, -1));
        return;
      }
      if (penDraft && is("line.finish")) {
        e.preventDefault();
        finishPen(false);
        return;
      }
      if (nodeEdit && nodeEdit.sel.length && is("line.removeLast")) {
        e.preventDefault();
        removeEditedNodes();
        return;
      }
      // ---- Shape Tool: nodes and doors come before object deletion ----
      if (shapeEdit && shapeEdit.sel.length && is("line.removeLast")) {
        e.preventDefault();
        removeShapeNodes();
        return;
      }
      if (doorShape && doorEdit?.portal && is("edit.delete")) {
        e.preventDefault();
        removeDoor();
        return;
      }
      if (
        tool === "shape" &&
        shapeTool.draw !== "edit" &&
        shapeTool.draw !== "doors" &&
        selectedIds.length &&
        is("edit.delete")
      ) {
        e.preventDefault();
        removeObjects(selectedIds);
        return;
      }
      if (tool === "select" && selectedIds.length && is("edit.delete")) {
        e.preventDefault();
        removeObjects(selectedIds);
        return;
      }
      if (is("edit.duplicate") && selectedIds.length) {
        e.preventDefault();
        duplicateObjects(selectedIds);
        return;
      }
      if (is("edit.cancel")) {
        // A drag or a resize in progress goes back to where it started.
        if (cancelGesture()) return;
        cancelDrafts();
        setNodeEdit(null);
        setPathEdit(null);
        setAttachPick(null);
        setContextMenu(null);
        // A picked door lets go first; then the shape's doors and nodes.
        if (doorEdit?.portal) setDoorEdit({ ...doorEdit, portal: null });
        else setDoorEdit(null);
        setShapeEdit(null);
        return;
      }
      if (is("edit.selectAll")) {
        e.preventDefault();
        if (active)
          setSelectedIds(
            active.objects
              .filter(
                (o) =>
                  o.kind !== "paint" &&
                  o.kind !== "land" &&
                  !o.hidden &&
                  !o.locked &&
                  !nameUnseen(o.id),
              )
              .map((o) => o.id),
          );
        return;
      }
      const nudge = is("edit.nudgeLeft")
        ? [-1, 0]
        : is("edit.nudgeRight")
          ? [1, 0]
          : is("edit.nudgeUp")
            ? [0, -1]
            : is("edit.nudgeDown")
              ? [0, 1]
              : null;
      // Arrows with nothing selected move the view.
      if (
        nudge &&
        !selectedIds.length &&
        !penDraft &&
        !nodeEdit &&
        !shapeEdit
      ) {
        e.preventDefault();
        const step = ctl.panStep * (e.shiftKey ? 4 : 1);
        nav.panBy(nudge[0] * step, nudge[1] * step);
        return;
      }
      if (
        nudge &&
        selectedIds.length &&
        (tool === "select" ||
          tool === "text" ||
          tool === "stamp" ||
          tool === "line" ||
          tool === "shape")
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        nudgeSelection(
          (nudge[0] * step) / project.width,
          (nudge[1] * step) / project.height,
        );
        return;
      }
      if (
        is("text.edit") &&
        selectedObj?.kind === "text" &&
        (tool === "select" || tool === "text")
      ) {
        e.preventDefault();
        editTextInline(selectedObj.id);
        return;
      }
      // ---- Stamp Catalog (F) and the stamp's variants ----
      if (tool === "stamp" && is("stamp.catalog")) {
        e.preventDefault();
        setStampCatalog("pick");
        return;
      }
      if (is("stamp.nextVariant") || is("stamp.prevVariant")) {
        if (stampVariants() > 1) {
          e.preventDefault();
          stepVariant(is("stamp.nextVariant") ? 1 : -1);
          return;
        }
      }
      // ---- Stamp size & direction (Alt: fine steps) ----
      if (stampStepsActive()) {
        const fine = e.altKey;
        if (is("stamp.bigger") || is("stamp.smaller")) {
          e.preventDefault();
          scaleStamps(
            is("stamp.bigger") ? (fine ? 1.01 : 1.1) : 1 / (fine ? 1.01 : 1.1),
          );
          return;
        }
        if (is("stamp.turnLeft") || is("stamp.turnRight")) {
          e.preventDefault();
          turnStamps(
            (is("stamp.turnRight") ? 1 : -1) * (fine ? 1 : ctl.rotateStep),
          );
          return;
        }
      }
      // ---- Tools ----
      const toolHit = TOOLS.find((tl) => is(`tool.${tl.key}` as ShortcutId));
      if (toolHit) {
        e.preventDefault();
        selectTool(toolHit.key);
        return;
      }
      // ---- Line Tool ----
      if (
        is("line.editNodes") &&
        selectedObj?.kind === "text" &&
        selectedObj.curveMode === "path" &&
        (tool === "select" || tool === "text")
      ) {
        e.preventDefault();
        setPathEdit((cur) =>
          cur?.id === selectedObj.id ? null : { id: selectedObj.id, sel: [] },
        );
        return;
      }
      if (
        is("line.editNodes") &&
        selectedLines.length === 1 &&
        (tool === "select" || tool === "line")
      ) {
        e.preventDefault();
        toggleNodeEdit(selectedLines[0].id);
        return;
      }
      // ---- Shape Tool ----
      if (
        is("line.editNodes") &&
        selectedShapes.length === 1 &&
        selectedObjs.length === 1 &&
        (tool === "select" || tool === "shape")
      ) {
        e.preventDefault();
        if (tool === "shape")
          changeShapeTool({
            ...shapeTool,
            draw: shapeTool.draw === "edit" ? "rect" : "edit",
          });
        else toggleShapeEdit(selectedShapes[0]);
        return;
      }
      if (tool === "shape") {
        const mode = is("shape.rect")
          ? "rect"
          : is("shape.ellipse")
            ? "ellipse"
            : is("shape.polygon")
              ? "polygon"
              : is("shape.pen")
                ? "pen"
                : is("shape.free")
                  ? "free"
                  : is("shape.doors")
                    ? "doors"
                    : is("line.editNodes")
                      ? "edit"
                      : null;
        if (mode) {
          e.preventDefault();
          changeShapeTool({
            ...shapeTool,
            draw: mode,
            // Polygon again: polygon ⇄ star.
            ...(mode === "polygon" && shapeTool.draw === "polygon"
              ? { star: !shapeTool.star }
              : {}),
          });
          return;
        }
        if (is("shape.combine")) {
          e.preventDefault();
          const order = SHAPE_COMBINES,
            at = order.indexOf(shapeTool.combine);
          changeShapeTool({
            ...shapeTool,
            combine:
              order[(at + (e.shiftKey ? order.length - 1 : 1)) % order.length],
          });
          return;
        }
      }
      if (
        (tool === "shape" || selectedShapes.length > 0) &&
        (is("shape.wider") || is("shape.thinner"))
      ) {
        e.preventDefault();
        const k = e.altKey ? 1.02 : e.shiftKey ? 1.5 : 1.15;
        scaleShapeStroke(is("shape.wider") ? k : 1 / k);
        return;
      }
      if (
        tool === "line" &&
        (is("line.free") || is("line.pen") || is("line.editNodes"))
      ) {
        e.preventDefault();
        changeLineTool({
          ...lineTool,
          draw: is("line.free") ? "free" : is("line.pen") ? "pen" : "edit",
        });
        return;
      }
      if (
        (tool === "line" || selectedLines.length > 0) &&
        (is("line.wider") || is("line.thinner"))
      ) {
        e.preventDefault();
        const k = e.altKey ? 1.02 : e.shiftKey ? 1.5 : 1.15;
        scaleLineWidth(is("line.wider") ? k : 1 / k);
        return;
      }
      // ---- Brush and Land ----
      if (tool !== "brush" && tool !== "land") return;
      if (is("paint.erase")) {
        e.preventDefault();
        if (tool === "land") setLandTool((st) => ({ ...st, erase: !st.erase }));
        else setBrushState((st) => ({ ...st, erase: !st.erase }));
      } else if (is("paint.bigger") || is("paint.smaller")) {
        e.preventDefault();
        const k = is("paint.bigger") ? 1.12 : 1 / 1.12;
        if (tool === "land")
          setLandTool((st) => ({
            ...st,
            size: clamp(st.size * k, 2 / project.width, 0.3),
          }));
        else
          setBrushState((st) => ({
            ...st,
            presetId: null,
            brush: {
              ...st.brush,
              size: clamp(st.brush.size * k, 1 / project.width, 0.25),
            },
          }));
      } else if (is("paint.finishShape") && polyDraft) {
        e.preventDefault();
        commitPolygon();
      }
    },
    keyup: (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceHeld(false);
    },
    // Switching windows while Space is down never leaves it "held".
    blur: () => setSpaceHeld(false),
  });

  // ---- Shared small helpers (used by keyboard shortcuts, the Edit menu and
  // the toolbars, so all three stay in sync with one implementation) ----
  function cancelDrafts() {
    // Aborts an in-flight stroke/marquee gesture without committing it.
    pointerSessionRef.current?.();
    finishTextEdit();
    setPolyDraft(null);
    setPenDraft(null);
    setPenTarget(null);
  }
  function selectTool(next: Tool) {
    cancelDrafts();
    if (next !== "line" && next !== "select") setNodeEdit(null);
    if (next !== "shape" && next !== "select") {
      setShapeEdit(null);
      setDoorEdit(null);
    }
    if (next !== "text" && next !== "select") setPathEdit(null);
    setAttachPick(null);
    setTool(next);
    // The Land tool edits land layers: pick one if another layer is active.
    if (next === "land" && active?.role !== "land" && topLand)
      setActiveLayerId(topLand.id);
  }
  /** The objects of the layer holding `id` (groups never span layers). */
  function siblingsOf(id: string) {
    return (
      project.layers.find((l) => l.objects.some((o) => o.id === id))?.objects ??
      []
    );
  }
  /** Picking one member of a group picks the whole group. */
  function selectOnly(id: string) {
    setSelectedIds(withGroups([id], siblingsOf(id)));
  }
  function toggleSelect(id: string) {
    const unit = withGroups([id], siblingsOf(id));
    setSelectedIds((ids) =>
      ids.includes(id)
        ? ids.filter((x) => !unit.includes(x))
        : [...new Set([...ids, ...unit])],
    );
  }
  function clearSelection() {
    setSelectedIds([]);
  }
  function copySelection() {
    if (!selectedObjs.length) return;
    clipboardRef.current = {
      layerId: selectedLayer?.id ?? "",
      objs: selectedObjs.map((o) => structuredClone(o)),
    };
    // Also kept for this browser, so it can be pasted into another map.
    try {
      localStorage.setItem(
        CLIPBOARD_KEY,
        JSON.stringify(clipboardRef.current.objs),
      );
    } catch {}
    setHasClipboard(true);
  }

  // ---- Layer & object CRUD ----
  // Every write is a functional update against the *latest* project (never
  // the render-time `project` closure), so several writes landing in the
  // same tick compose instead of silently overwriting one another.
  function updateLayer(
    id: string,
    patch: Partial<Omit<MMLayer, "id" | "objects">>,
  ) {
    setProject((p) => mapLayer(p, id, (l) => ({ ...l, ...patch })));
  }
  /** Makes a layer the one tools draw on (and no folder the picked row). */
  function pickLayer(id: string) {
    setActiveLayerId(id);
    setActiveFolderId(null);
  }
  /** Adds a layer: into the picked folder, or just above the active layer
   * when that is in one. Otherwise as brush layers go (Inkarnate-style): a
   * Water layer to the bottom of the stack, Land and custom layers on top. */
  function addLayer(role: LayerRole = "custom") {
    if (doc.layers.length >= MAX_LAYERS) return;
    const name =
      role === "water"
        ? t("mmLayerWater")
        : role === "land"
          ? t("mmLayerLand")
          : `${t("mmLayerDefaultName")} ${doc.layers.length + 1}`;
    const layer = createLayer(name, role),
      folder = activeFolder?.id,
      above = active?.folder ? active.id : null;
    setProject((p) => {
      const next = addLayerTo(p, layer, { folder, above });
      return role === "water" && !folder && !above && next !== p
        ? moveToBottom(next, layer.id)
        : next;
    });
    pickLayer(layer.id);
  }
  /** Adds an empty folder: inside the picked one, or above the active layer. */
  function addFolder() {
    if ((doc.folders?.length ?? 0) >= MAX_FOLDERS) return;
    const folder = createFolder(
      `${t("mmFolder")} ${(doc.folders?.length ?? 0) + 1}`,
    );
    setProject((p) =>
      addFolderTo(p, folder, { folder: activeFolder?.id, above: active?.id }),
    );
    setActiveFolderId(folder.id);
  }
  /** Removes a layer, or a folder with all its layers. */
  function removeLayers(id: string) {
    const next = removeNode(doc, id);
    if (next === doc) return;
    setProject((p) => removeNode(p, id));
    const left = new Set(next.layers.map((l) => l.id)),
      gone = new Set(
        doc.layers
          .filter((l) => !left.has(l.id))
          .flatMap((l) => l.objects.map((o) => o.id)),
      );
    setSelectedIds((cur) => cur.filter((sid) => !gone.has(sid)));
    if (!left.has(activeLayerId))
      setActiveLayerId(next.layers[next.layers.length - 1].id);
  }
  function addObject(o: MMObject) {
    if (
      !active ||
      active.locked ||
      active.objects.length >= MAX_OBJECTS_PER_LAYER
    )
      return;
    const layerId = active.id;
    setProject((p) =>
      mapLayer(p, layerId, (l) =>
        l.locked || l.objects.length >= MAX_OBJECTS_PER_LAYER
          ? l
          : { ...l, objects: [...l.objects, o] },
      ),
    );
    setSelectedIds([o.id]);
  }
  /** A layer's objects with stamps added: at their depth, or on top. */
  function withStamps(objects: MMObject[], list: MMStamp[]) {
    const room = list.slice(
      0,
      Math.max(0, MAX_OBJECTS_PER_LAYER - objects.length),
    );
    return stampTool.depthSort
      ? insertByDepth(objects, room, project.width, project.height)
      : [...objects, ...room];
  }
  /** Adds stamps to the active layer as one undo step. */
  function addStamps(list: MMStamp[], select: boolean) {
    if (!active || active.locked || !list.length) return;
    const layerId = active.id;
    setProject((p) =>
      mapLayer(p, layerId, (l) =>
        l.locked ? l : { ...l, objects: withStamps(l.objects, list) },
      ),
    );
    if (select) setSelectedIds(list.map((o) => o.id));
    noteRecent(
      list.flatMap((o) => {
        const set = setOfAsset(o.asset);
        return set && !set.hidden ? [set.id] : [];
      }),
    );
  }
  /** applyObjectPatches for changes that move things: stamps that end up
   * above or below others go behind or in front of them. */
  function applyMoves(p: MMProject, updaters: Map<string, ObjUpdater>) {
    const next = applyObjectPatches(p, updaters);
    if (!stampTool.depthSort || next === p) return next;
    return {
      ...next,
      layers: next.layers.map((l, i) => {
        const before = p.layers[i].objects;
        if (l.objects === before) return l;
        const objects = settleMoved(before, l.objects, p.width, p.height);
        return objects === l.objects ? l : { ...l, objects };
      }),
    };
  }
  /** Applies a look change to stamps (the Stamp panel while stamps are selected). */
  /** Changes stamps relative to their own values (keyboard and wheel steps). */
  function adjustStamps(
    ids: string[],
    change: (o: MMStamp) => Partial<MMStamp>,
  ) {
    setProject((p) =>
      applyObjectPatches(
        p,
        new Map(
          ids.map((id) => [
            id,
            (cur: MMObject) => (cur.kind === "stamp" ? change(cur) : {}),
          ]),
        ),
      ),
    );
  }
  function updateObject(id: string, patch: MMPatch) {
    setProject((p) => applyObjectPatches(p, new Map([[id, () => patch]])));
  }
  function removeObjects(ids: string[]) {
    if (!ids.length) return;
    const idSet = new Set(ids);
    setProject((p) => {
      if (!p.layers.some((l) => l.objects.some((o) => idSet.has(o.id))))
        return p;
      return {
        ...p,
        updatedAt: Date.now(),
        layers: p.layers.map((l) =>
          l.objects.some((o) => idSet.has(o.id))
            ? { ...l, objects: l.objects.filter((o) => !idSet.has(o.id)) }
            : l,
        ),
      };
    });
    setSelectedIds((cur) => cur.filter((id) => !idSet.has(id)));
  }
  function removeObject(id: string) {
    removeObjects([id]);
  }
  function cloneWithOffset(o: MMObject): MMObject {
    const nid = crypto.randomUUID();
    if (o.kind === "stamp")
      return {
        ...o,
        id: nid,
        x: Math.min(1, o.x + 0.02),
        y: Math.min(1, o.y + 0.02),
      };
    if (o.kind === "text")
      return { ...o, id: nid, ...shiftText(o, 0.02, 0.02) };
    if (o.kind === "line")
      return { ...o, id: nid, nodes: shiftNodes(o.nodes, 0.02, 0.02) };
    if (o.kind === "shape")
      return { ...o, id: nid, ...shiftShape(o, 0.02, 0.02) };
    return {
      ...o,
      id: nid,
      points: o.points.map((p) => ({
        x: Math.min(1, p.x + 0.02),
        y: Math.min(1, p.y + 0.02),
      })),
    };
  }
  /** Copies of grouped objects form new groups of their own; copied texts
   * follow the copy of their stamp (or nothing). */
  function regroup(clones: MMObject[], originals: MMObject[] = []): MMObject[] {
    const fresh = new Map<string, string>();
    const idMap = new Map(
      originals
        .map((o, i) => [o.id, clones[i]?.id])
        .filter((x): x is [string, string] => !!x[1]),
    );
    return remapAttachments(
      clones.map((c) => {
        if (!c.group) return c;
        if (!fresh.has(c.group)) fresh.set(c.group, crypto.randomUUID());
        return { ...c, group: fresh.get(c.group) };
      }),
      idMap,
    );
  }
  function duplicateObjects(ids: string[]) {
    const idSet = new Set(ids);
    const layer = project.layers.find((l) =>
      l.objects.some((o) => idSet.has(o.id)),
    );
    if (!layer || layer.locked) return;
    const originals = layer.objects.filter((o) => idSet.has(o.id));
    const clones = regroup(originals.map(cloneWithOffset), originals);
    if (!clones.length) return;
    setProject((p) =>
      mapLayer(p, layer.id, (l) => ({
        ...l,
        objects: [...l.objects, ...clones],
      })),
    );
    setSelectedIds(clones.map((c) => c.id));
  }
  function duplicateObject(id: string) {
    duplicateObjects([id]);
  }
  function pasteClipboard() {
    const clip = clipboardRef.current ?? storedClipboard();
    if (!clip || !clip.objs.length) return;
    const layer =
      active && !active.locked
        ? active
        : project.layers.find((l) => l.id === clip.layerId);
    if (!layer || layer.locked) return;
    // Land shapes only make sense on a land layer; old labels become texts.
    const originals = clip.objs
      .map((o) =>
        migrateObject(o, project.width, project.height, measureGeorgia),
      )
      .filter(
        (o): o is MMObject =>
          !!o && (o.kind !== "land" || layer.role === "land"),
      );
    const clones = regroup(originals.map(cloneWithOffset), originals);
    if (!clones.length) return;
    setProject((p) =>
      mapLayer(p, layer.id, (l) => ({
        ...l,
        objects: [...l.objects, ...clones],
      })),
    );
    setSelectedIds(clones.map((c) => c.id));
  }
  function reorderObject(
    id: string,
    dir: "front" | "back" | "forward" | "backward",
  ) {
    setProject((p) => {
      const layer = p.layers.find((l) => l.objects.some((o) => o.id === id));
      if (!layer) return p;
      return mapLayer(p, layer.id, (l) => {
        const idx = l.objects.findIndex((o) => o.id === id);
        const arr = [...l.objects];
        const [obj] = arr.splice(idx, 1);
        if (dir === "front") arr.push(obj);
        else if (dir === "back") arr.unshift(obj);
        else if (dir === "forward")
          arr.splice(Math.min(arr.length, idx + 1), 0, obj);
        else arr.splice(Math.max(0, idx - 1), 0, obj);
        return arr.every((o, i) => o === l.objects[i])
          ? l
          : { ...l, objects: arr };
      });
    });
  }
  /** Batched front/back for one or many objects at once (keyboard shortcut,
   * Edit menu, context menu, multi-select toolbar) — one array rebuild. */
  function reorderObjects(ids: string[], dir: "front" | "back") {
    const idSet = new Set(ids);
    setProject((p) => {
      const layer = p.layers.find((l) =>
        l.objects.some((o) => idSet.has(o.id)),
      );
      if (!layer) return p;
      return mapLayer(p, layer.id, (l) => {
        const moving = l.objects.filter((o) => idSet.has(o.id)),
          staying = l.objects.filter((o) => !idSet.has(o.id)),
          arr =
            dir === "front" ? [...staying, ...moving] : [...moving, ...staying];
        return arr.every((o, i) => o === l.objects[i])
          ? l
          : { ...l, objects: arr };
      });
    });
  }

  const snap = (p: Point): Point =>
    project.snapToGrid
      ? {
          x: Math.round(p.x * project.tileCols) / project.tileCols,
          y: Math.round(p.y * project.tileRows) / project.tileRows,
        }
      : p;
  const toNorm = (pos: StagePoint): Point => ({
    x: clamp(pos.x / W, 0, 1),
    y: clamp(pos.y / H, 0, 1),
  });

  // ---- Committing Konva-side drags/transforms back into the document ----
  /** Konva fires `dragend` / `transformend` once *per node*. With a
   * multi-selection the Transformer drags or transforms every attached node,
   * so several of these land in the same tick: each one queues its patch
   * here and the queue is flushed as a single update. One gesture becomes
   * one undo step, and no handler can overwrite another's result. The flush
   * is synchronous (before the next paint) so baked nodes never flicker. */
  function queuePatch(id: string, updater: ObjUpdater) {
    let pending = pendingPatchesRef.current;
    if (!pending) {
      const batch = new Map<string, ObjUpdater>();
      pending = batch;
      pendingPatchesRef.current = batch;
      queueMicrotask(() => {
        pendingPatchesRef.current = null;
        flushSync(() => setProject((p) => applyMoves(p, batch)));
      });
    }
    pending.set(id, updater);
  }
  function onObjectDragEnd(o: MMObject, node: Konva.Node) {
    if (restoreIfCancelled(node)) return;
    if (
      o.kind === "stamp" ||
      (o.kind === "text" && !(o.curveMode === "path" && o.path))
    ) {
      const x = node.x() / W,
        y = node.y() / H;
      // Texts following a stamp keep their new place relative to it (followStamps).
      queuePatch(o.id, () => ({ x, y }));
      return;
    }
    // Line-based shapes: bake the node's offset into the points and put the
    // node back at (0,0), so the stored points always stay canonical.
    const dx = node.x() / W,
      dy = node.y() / H;
    node.position({ x: 0, y: 0 });
    queuePatch(o.id, (cur) =>
      cur.kind === "stamp"
        ? {}
        : cur.kind === "text"
          ? shiftText(cur, dx, dy)
          : cur.kind === "line"
            ? { nodes: shiftNodes(cur.nodes, dx, dy) }
            : cur.kind === "shape"
              ? shiftShape(cur, dx, dy)
              : {
                  points: cur.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
                },
    );
  }
  function onObjectTransformEnd(o: MMObject, node: Konva.Node) {
    hideGestureInfo();
    if (restoreIfCancelled(node)) return;
    const uniform = Math.sqrt(Math.abs(node.scaleX() * node.scaleY())) || 1;
    if (o.kind === "stamp") {
      // The stamp's group is drawn at scale 1: fold the resize into the
      // size and put the scale back.
      const rotation = normalizeAngle(node.rotation()),
        x = node.x() / W,
        y = node.y() / H;
      node.scale({ x: 1, y: 1 });
      queuePatch(o.id, (cur) =>
        cur.kind === "stamp"
          ? { size: clamp(cur.size * uniform, 0.002, 0.8), rotation, x, y }
          : {},
      );
      return;
    }
    if (o.kind === "text" && !(o.curveMode === "path" && o.path)) {
      // Corners scale the letters; the side handles changed the wrapping width (liveBox).
      const rotation = normalizeAngle(node.rotation()),
        x = node.x() / W,
        y = node.y() / H,
        live = node.getAttr("liveBox") as number | null | undefined;
      node.scale({ x: 1, y: 1 });
      node.setAttr("liveBox", undefined);
      queuePatch(o.id, (cur) =>
        cur.kind === "text"
          ? {
              size: clamp(cur.size * uniform, 0.001, 0.5),
              rotation,
              x,
              y,
              ...(live !== undefined && live !== null
                ? { boxWidth: clamp(live * uniform, 0.002, 2) }
                : cur.boxWidth
                  ? { boxWidth: clamp(cur.boxWidth * uniform, 0.002, 2) }
                  : {}),
            }
          : {},
      );
      return;
    }
    // Line-based shapes: bake the full transform matrix into the points, scale
    // the stroke width along, then reset the node.
    const m = node.getTransform().copy(),
      w = W,
      h = H;
    node.position({ x: 0, y: 0 });
    node.scale({ x: 1, y: 1 });
    node.rotation(0);
    node.skew({ x: 0, y: 0 });
    queuePatch(o.id, (cur) => {
      if (cur.kind === "stamp") return {};
      if (cur.kind === "text") {
        if (!cur.path) return {};
        const nodes = transformNodes(cur.path.nodes, w, h, (p) =>
            m.point(p),
          ).map(roundNode),
          mid = pathMiddle(nodes);
        return {
          path: { ...cur.path, nodes },
          size: clamp(cur.size * uniform, 0.001, 0.5),
          x: mid.x,
          y: mid.y,
        };
      }
      if (cur.kind === "shape")
        return transformShape(cur, w, h, (p) => m.point(p), uniform, roundNode);
      if (cur.kind === "line")
        return {
          nodes: transformNodes(cur.nodes, w, h, (p) => m.point(p)).map(
            roundNode,
          ),
          stroke: {
            ...cur.stroke,
            width: clamp(cur.stroke.width * uniform, 0.0002, 0.2),
          },
          stamp: {
            ...cur.stamp,
            size: clamp(cur.stamp.size * uniform, 0.0005, 0.2),
          },
        };
      const points = cur.points.map((p) => {
        const a = m.point({ x: p.x * w, y: p.y * h });
        return { x: a.x / w, y: a.y / h };
      });
      if (cur.kind === "brush")
        return { points, size: clamp(cur.size * uniform, 0.001, 0.08) };
      return { points };
    });
  }
  /** Selection + drag/transform wiring shared by every rendered object. */
  function objectHandlers(o: MMObject, layer: MMLayer) {
    return {
      id: o.id,
      // Locked objects let clicks pass through to whatever is beneath.
      listening: !o.locked,
      draggable:
        (tool === "select" || (tool === "text" && o.kind === "text")) &&
        !layer.locked &&
        !o.locked &&
        textEdit?.id !== o.id,
      onClick: (e: Konva.KonvaEventObject<MouseEvent>) => {
        // Picking the stamp a text should follow.
        if (attachPick && o.kind === "stamp") {
          const textId = attachPick;
          setAttachPick(null);
          setProject((p) =>
            applyObjectPatches(
              p,
              new Map([
                [
                  textId,
                  (cur: MMObject) =>
                    cur.kind === "text"
                      ? { attach: attachTo(cur, o.id, o) }
                      : {},
                ],
              ]),
            ),
          );
          setNoticeOk(true);
          setNotice(t("txAttachedNotice", { stamp: objectLabel(o) }));
          return;
        }
        if (tool === "text" && o.kind === "text") {
          if (e.evt.shiftKey) toggleSelect(o.id);
          else selectOnly(o.id);
          return;
        }
        // Line tool, Edit Nodes: clicking a line picks it for reshaping.
        if (tool === "line" && lineTool.draw === "edit" && o.kind === "line") {
          selectOnly(o.id);
          setNodeEdit({ id: o.id, sel: [] });
          return;
        }
        // Shape tool, Edit Nodes: clicking a shape picks it (its first path).
        if (
          tool === "shape" &&
          shapeTool.draw === "edit" &&
          o.kind === "shape"
        ) {
          if (shapeEdit?.id !== o.id) startShapeEdit(o);
          return;
        }
        if (tool !== "select") return;
        // Shift, or Ctrl/⌘, adds the object to the selection or takes it out.
        if (e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey)
          toggleSelect(o.id);
        else selectOnly(o.id);
      },
      onTap: () => {
        if (tool === "select") selectOnly(o.id);
      },
      // Double-clicking a line with the Select tool edits its nodes. Timed
      // from pointer-downs: once the first click selects the line, Konva no
      // longer reports the second click (the Transformer takes over).
      onPointerDown: (e: Konva.KonvaEventObject<PointerEvent>) => {
        if (layer.locked || e.evt.button !== 0) return;
        const textEditable =
          o.kind === "text" && (tool === "select" || tool === "text");
        if (
          !textEditable &&
          (tool !== "select" || (o.kind !== "line" && o.kind !== "shape"))
        )
          return;
        const now = performance.now(),
          last = lineClickRef.current;
        lineClickRef.current = { id: o.id, t: now };
        if (last && last.id === o.id && now - last.t < 450) {
          lineClickRef.current = null;
          // Double-click: a text's letters are typed into, a line's nodes edited.
          if (o.kind === "text") {
            e.evt.preventDefault();
            editTextInline(o.id);
            return;
          }
          if (o.kind === "shape") {
            startShapeEdit(o);
            return;
          }
          selectOnly(o.id);
          setNodeEdit({ id: o.id, sel: [] });
        }
      },
      // Dragging an unselected object selects it first, so the drag never
      // moves a different, stale selection along with it.
      onDragStart: (e: Konva.KonvaEventObject<DragEvent>) => {
        if (!selectedIdSet.has(o.id)) selectOnly(o.id);
        beginGesture([e.target]);
        // Alt + drag: copies stay where the originals were.
        if ((e.evt as unknown as MouseEvent)?.altKey)
          duplicateInPlace(selectedIdSet.has(o.id) ? selectedIds : [o.id]);
      },
      onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => {
        const n = e.target;
        if (o.kind === "stamp")
          moveAttachedTexts(o, n.x() - o.x * W, n.y() - o.y * H);
        showGestureInfo(
          t("txGestureMove", {
            x: Math.round((n.x() / W) * project.width),
            y: Math.round((n.y() / H) * project.height),
          }),
        );
      },
      onTransform: (e: Konva.KonvaEventObject<Event>) => {
        const n = e.target as Konva.Node;
        if (o.kind === "text" && o.curveMode !== "path") {
          const anchor = transformerRef.current?.getActiveAnchor() ?? "";
          if (anchor === "middle-left" || anchor === "middle-right") {
            // Side handles change the wrapping width, never the letters' size.
            const shaped = shapeText(
              o.text,
              o,
              o.boxWidth ? o.boxWidth / o.size : null,
            );
            const cur =
              (n.getAttr("liveBox") as number | null | undefined) ??
              o.boxWidth ??
              Math.max(0.01, shaped.width * o.size);
            n.setAttrs({
              liveBox: clamp(cur * n.scaleX(), 0.01, 2),
              scaleX: 1,
            });
          }
          showGestureInfo(
            t("txGestureTransform", {
              size: Math.round(o.size * n.scaleY() * project.width),
              angle: Math.round(normalizeAngle(n.rotation())),
            }),
          );
        } else
          showGestureInfo(
            t("txGestureAngle", {
              angle: Math.round(normalizeAngle(n.rotation())),
            }),
          );
      },
      onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) =>
        onObjectDragEnd(o, e.target),
      onTransformEnd: (e: Konva.KonvaEventObject<Event>) =>
        onObjectTransformEnd(o, e.target),
    };
  }

  // ---- Moving the view with the pointer, and touch & pen gestures ----
  // Capture-phase listeners on the canvas area see every pointer before the
  // map does, and keep from it what is navigation (see ./controls):
  //   mouse   middle-button drag, Space + drag, or any drag in Hand mode
  //   touch   two fingers move and pinch-zoom the view (a stroke the first
  //           finger began is dropped); one finger draws, or moves the view
  //           when "fingers draw" is off; touch and hold opens the menu
  //   pen     the side button moves the view or opens the menu; while the
  //           pen is in use, a resting hand doesn't draw (palm rejection)
  const navGestureRef = useRef<(e: PointerEvent) => void>(() => {});
  useLayoutEffect(() => {
    navGestureRef.current = (e: PointerEvent) => gesture(e);
  });
  const gestureState = useRef({
    touches: new Map<number, { x: number; y: number }>(),
    pan: null as { id: number; x: number; y: number } | null,
    pinch: null as { x: number; y: number; d: number } | null,
    hold: null as { id: number; x: number; y: number; timer: number } | null,
    lastPen: -Infinity,
  });
  function gesture(e: PointerEvent) {
    const g = gestureState.current,
      el = containerRef.current;
    if (!el) return;
    const swallow = () => {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
    };
    const endHold = () => {
      if (g.hold) window.clearTimeout(g.hold.timer);
      g.hold = null;
    };
    const startPan = () => {
      g.pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
      setPanningActive(true);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
      swallow();
    };
    if (e.type === "pointerdown") {
      if (e.pointerType === "pen") g.lastPen = e.timeStamp;
      if (e.pointerType === "touch") {
        g.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        // A hand resting while the pen is in use: navigation only, never drawing.
        const palm = ctl.pen.palmRejection && e.timeStamp - g.lastPen < 1500;
        if (g.touches.size >= 2) {
          endHold();
          // The first finger's stroke or drag is dropped: two fingers move the view.
          pointerSessionRef.current?.();
          stageRef.current
            ?.find((n: Konva.Node) => n.isDragging())
            .forEach((n) => n.stopDrag());
          if (g.pan) {
            g.pan = null;
            setPanningActive(false);
          }
          const [a, b] = [...g.touches.values()];
          g.pinch = pinchState(a, b);
          swallow();
          return;
        }
        if (palm || handMode || !ctl.touch.fingerDraws) {
          if (!palm) startPan();
          else swallow();
          return;
        }
        if (ctl.touch.longPress && tool === "select") {
          const at = { id: e.pointerId, x: e.clientX, y: e.clientY };
          g.hold = {
            ...at,
            timer: window.setTimeout(() => {
              g.hold = null;
              pointerSessionRef.current?.();
              openContextMenuAt(at.x, at.y);
            }, ctl.touch.longPressMs),
          };
        }
        return;
      }
      // Pen side button.
      if (
        e.pointerType === "pen" &&
        (e.button === 2 || (e.buttons & 2) !== 0)
      ) {
        if (ctl.pen.sideButton === "pan") startPan();
        else if (ctl.pen.sideButton === "menu") {
          swallow();
          openContextMenuAt(e.clientX, e.clientY);
        }
        return;
      }
      if (
        (e.button === 1 && ctl.middleButton === "pan") ||
        (e.button === 0 && ((spaceHeld && ctl.spacePan) || handMode))
      )
        startPan();
      return;
    }
    if (e.type === "pointermove") {
      if (e.pointerType === "touch" && g.touches.has(e.pointerId)) {
        g.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (
          g.hold &&
          g.hold.id === e.pointerId &&
          Math.hypot(e.clientX - g.hold.x, e.clientY - g.hold.y) > 10
        )
          endHold();
        if (g.pinch && g.touches.size >= 2) {
          const [a, b] = [...g.touches.values()];
          const now = pinchState(a, b);
          nav.panBy(g.pinch.x - now.x, g.pinch.y - now.y);
          if (ctl.touch.pinchZoom && g.pinch.d > 0 && now.d > 0)
            nav.zoomAt(now.d / g.pinch.d, { x: now.x, y: now.y });
          g.pinch = now;
          swallow();
          return;
        }
      }
      if (g.pan && g.pan.id === e.pointerId) {
        nav.panBy(g.pan.x - e.clientX, g.pan.y - e.clientY);
        g.pan.x = e.clientX;
        g.pan.y = e.clientY;
        swallow();
      }
      return;
    }
    // pointerup / pointercancel / lostpointercapture
    if (g.hold?.id === e.pointerId) endHold();
    if (g.touches.delete(e.pointerId) && g.pinch) {
      if (g.touches.size < 2) g.pinch = null;
      swallow();
    }
    if (g.pan && g.pan.id === e.pointerId) {
      g.pan = null;
      setPanningActive(false);
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {}
      swallow();
    }
  }
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const on = (e: PointerEvent) => navGestureRef.current(e);
    const types = [
      "pointerdown",
      "pointermove",
      "pointerup",
      "pointercancel",
      "lostpointercapture",
    ] as const;
    for (const t of types) el.addEventListener(t, on, { capture: true });
    // Touch and pen menus come from the gestures above (a long press, the
    // side button), not from the browser's own context menu event.
    const noMenu = (e: MouseEvent) => {
      const type = (e as PointerEvent).pointerType;
      if (
        type === "touch" ||
        type === "pen" ||
        gestureState.current.touches.size ||
        gestureState.current.pan
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    el.addEventListener("contextmenu", noMenu, { capture: true });
    return () => {
      for (const t of types) el.removeEventListener(t, on, { capture: true });
      el.removeEventListener("contextmenu", noMenu, { capture: true });
    };
  }, []);

  // Drawing can start in the room around the map and run onto it (the stage
  // only hears pointers over the map). Gestures the navigation above took
  // never get here; scroll bars and the editor's own controls are left alone.
  const pointerDownRef = useRef(handlePointerDown);
  useLayoutEffect(() => {
    pointerDownRef.current = handlePointerDown;
  });
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onDown = (ev: PointerEvent) => {
      const stage = stageRef.current,
        t = ev.target as HTMLElement;
      if (
        !stage ||
        !(
          t === el ||
          t === stageBoxRef.current ||
          t.classList.contains("mm-canvas-space")
        ) ||
        // a scroll bar
        (t === el &&
          (ev.offsetX >= el.clientWidth || ev.offsetY >= el.clientHeight))
      )
        return;
      // As on the stage (Konva does the same): no text selection while dragging.
      if (ev.cancelable) ev.preventDefault();
      stage.setPointersPositions(ev);
      pointerDownRef.current(
        {
          type: "pointerdown",
          evt: ev,
          target: stage,
          currentTarget: stage,
          cancelBubble: false,
        } as unknown as Konva.KonvaEventObject<PointerEvent>,
        true,
      );
    };
    el.addEventListener("pointerdown", onDown);
    return () => el.removeEventListener("pointerdown", onDown);
  }, []);

  /** Right-click context menu: walk up from whatever Konva node was clicked
   * (an icon's inner Path, say) to find the ancestor carrying the object's
   * own `id` (set on the Line/Group/Text root of each rendered object). */
  function findObjectId(node: Konva.Node, stage: Konva.Stage): string | null {
    let n: Konva.Node | null = node;
    while (n && n !== stage) {
      const id = n.id();
      if (id) return id;
      n = n.getParent();
    }
    return null;
  }
  function handleContextMenu(e: Konva.KonvaEventObject<PointerEvent>) {
    e.evt.preventDefault();
    // Pen: right-click finishes the line (as in Inkarnate).
    if (tool === "line" && penDraft) {
      finishPen(false);
      return;
    }
    if (tool !== "select") return;
    openContextMenuAt(e.evt.clientX, e.evt.clientY);
  }
  /** The object menu for whatever is at a screen point (right-click, a long press, a pen button). */
  function openContextMenuAt(clientX: number, clientY: number) {
    const stage = stageRef.current;
    if (!stage || tool !== "select") return;
    stage.setPointersPositions({ clientX, clientY } as unknown as Event);
    const pos = stage.getPointerPosition();
    const hit = pos ? stage.getIntersection(pos) : null;
    const targetId = hit ? findObjectId(hit, stage) : null;
    if (targetId && !selectedIds.includes(targetId)) selectOnly(targetId);
    else if (!targetId) clearSelection();
    setContextMenu({ x: clientX, y: clientY, targetId });
  }

  // ---- Drawing ----
  /** Follows one pointer gesture at the *window* level, so a stroke or
   * marquee keeps tracking — and always ends — even when the pointer leaves
   * the canvas, is released outside it, or the window loses focus. Positions
   * are mapped to stage coordinates by Konva itself; coalesced events are
   * used where available for smooth, high-frequency strokes. */
  function trackPointer(
    pointerId: number,
    onMove: (pos: StagePoint, ev: PointerEvent) => void,
    onEnd: (commit: boolean) => void,
  ) {
    const stage = stageRef.current;
    if (!stage) return;
    const s: Konva.Stage = stage;
    pointerSessionRef.current?.();
    function read(ev: PointerEvent) {
      s.setPointersPositions(ev);
      const p = s.getPointerPosition();
      return p && reachPoint(p, s);
    }
    function move(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return;
      const samples = ev.getCoalescedEvents?.() ?? [];
      for (const sample of samples.length ? samples : [ev]) {
        const pos = read(sample);
        if (pos) onMove(pos, sample);
      }
    }
    function up(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return;
      const pos = read(ev);
      if (pos) onMove(pos, ev);
      stop(true);
    }
    function cancel(ev: PointerEvent) {
      if (ev.pointerId === pointerId) stop(false);
    }
    function blur() {
      stop(true);
    }
    function abort() {
      stop(false);
    }
    function stop(commit: boolean) {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", blur);
      if (pointerSessionRef.current === abort) pointerSessionRef.current = null;
      onEnd(commit);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", blur);
    pointerSessionRef.current = abort;
  }

  function handlePointerDown(
    e: Konva.KonvaEventObject<PointerEvent>,
    /** Pressed in the room around the map, not on it. */
    outside = false,
  ) {
    if (
      (spaceHeld && ctl.spacePan) ||
      handMode ||
      e.evt.button !== 0 ||
      pointerSessionRef.current
    )
      return;
    if (outside && !startsOutsideMap()) return;
    const stage = e.target.getStage(),
      raw = stage?.getPointerPosition();
    if (!stage || !raw) return;
    const pos = reachPoint(raw, stage);
    if (attachPick && e.target === stage) {
      setAttachPick(null);
      return;
    }
    if (tool === "select") {
      if (e.target === stage)
        startMarquee(pos, e.evt.pointerId, e.evt.shiftKey);
      return;
    }
    if (tool === "text") {
      if (e.target !== stage) return;
      // A click beside the text being typed ends it; otherwise a new text starts here.
      if (textEdit) {
        finishTextEdit();
        return;
      }
      if (!active || active.locked) return;
      e.evt.preventDefault();
      startTextDraft(snap(toNorm(pos)));
      return;
    }
    if (tool === "shape" && shapeTool.draw === "edit") {
      // Clicking empty canvas ends Edit Nodes (shapes are picked by their own click).
      if (e.target === stage) {
        setShapeEdit(null);
        clearSelection();
      }
      return;
    }
    if (tool === "shape" && shapeTool.draw === "doors") {
      doorsDown(pos);
      return;
    }
    if (tool === "line" && lineTool.draw === "edit") {
      // Clicking empty canvas ends Edit Nodes (lines are picked by their own click).
      if (e.target === stage) {
        setNodeEdit(null);
        clearSelection();
      }
      return;
    }
    if (!active || active.locked) return;
    if (tool === "brush" || tool === "land") {
      if (tool === "land" && active.role !== "land") return;
      startDraw(pos, e.evt);
    } else if (tool === "line") {
      if (lineTool.draw === "free") startLineFree(pos, e.evt.pointerId);
      else penDown(pos, e.evt);
    } else if (tool === "stamp") {
      if (smart.kind) startSmart(smart.kind, pos, e.evt.pointerId);
      else startStamping(pos, e.evt.pointerId);
    } else if (tool === "shape") {
      if (shapeTool.draw === "pen") penDown(pos, e.evt);
      else if (shapeTool.draw === "free") startShapeFree(pos, e.evt.pointerId);
      else
        startShapeDrag(
          pos,
          e.evt.pointerId,
          e.target !== stage ? e.target.id() : null,
        );
    }
  }

  /** Whether the current tool may start in the room around the map: the
   * drawing tools and the marquee (not a click that places something). */
  function startsOutsideMap() {
    if (attachPick) return false;
    switch (tool) {
      case "select":
      case "brush":
        return true;
      case "stamp":
        return smart.kind !== null;
      case "land":
        return active?.role === "land";
      case "line":
        return lineTool.draw !== "edit";
      case "shape":
        return shapeTool.draw !== "edit" && shapeTool.draw !== "doors";
      default:
        return false;
    }
  }

  // ---- Line Tool ----------------------------------------------------------------
  // Free Draw streams the pointer trail into a live preview and fits it with a
  // few smooth nodes on release; the Pen places nodes click by click (drag to
  // pull Bézier handles); Edit Nodes reshapes a line (./lines/LineNodeEditor).
  // Previews are drawn imperatively into one LineShape inside the active
  // layer, so drawing never re-renders the editor per pointer move.

  /** The look a new line gets (a fresh seed, so walls don't repeat). */
  function newLine(nodes: LineNode[], closed: boolean): MMLine {
    const look = lineTool.look;
    return {
      id: crypto.randomUUID(),
      kind: "line",
      closed,
      nodes: nodes.map(roundNode),
      ...look,
      stamp: { ...look.stamp, seed: newSeed() },
      styleId: lineTool.styleId,
    };
  }
  /** Adds a drawn line; the panel stays on the tool's settings for the next one. */
  function addLine(o: MMLine) {
    addObject(o);
    setSelectedIds([]);
  }
  function changeLineTool(next: LineToolState) {
    if (next.draw !== lineTool.draw) cancelDrafts();
    if (next.draw !== "edit") setNodeEdit(null);
    setLineTool(next);
  }
  /** Patches lines (any fields of MMLine) as one undo step. */
  function patchLines(ids: string[], patch: (o: MMLine) => Partial<MMLine>) {
    setProject((p) =>
      applyObjectPatches(
        p,
        new Map(
          ids.map((id) => [
            id,
            (cur: MMObject) => (cur.kind === "line" ? patch(cur) : {}),
          ]),
        ),
      ),
    );
  }
  /** Snaps a point (stage px): to the end of another line, else to the grid. */
  function snapLinePoint(p: Vec, exclude?: string): Vec {
    let best: Vec | null = null,
      bestD = LINE_END_PX + 1;
    if (lineTool.snapEnds && active)
      for (const o of active.objects) {
        if (o.kind !== "line" || o.id === exclude || o.hidden || o.closed)
          continue;
        for (const n of [o.nodes[0], o.nodes[o.nodes.length - 1]]) {
          const d = Math.hypot(n.x * W - p.x, n.y * H - p.y);
          if (d < bestD) {
            bestD = d;
            best = { x: n.x * W, y: n.y * H };
          }
        }
      }
    if (best) return best;
    if (project.snapToGrid) {
      const g = snap({ x: p.x / W, y: p.y / H });
      return { x: g.x * W, y: g.y * H };
    }
    return p;
  }
  /** An open line in the active layer with an end under the pointer. */
  function lineEndAt(p: Vec): { line: MMLine; atStart: boolean } | null {
    if (!active || active.locked) return null;
    for (const o of [...active.objects].reverse()) {
      if (o.kind !== "line" || o.closed || o.hidden || o.locked) continue;
      const a = o.nodes[0],
        b = o.nodes[o.nodes.length - 1];
      if (Math.hypot(b.x * W - p.x, b.y * H - p.y) <= LINE_END_PX)
        return { line: o, atStart: false };
      if (Math.hypot(a.x * W - p.x, a.y * H - p.y) <= LINE_END_PX)
        return { line: o, atStart: true };
    }
    return null;
  }
  /** Shows a line being drawn in the live preview node. */
  function showLineDraft(nodes: LineNode[], closed = false) {
    const node = lineDraftRef.current;
    if (!node) return;
    node.setAttrs({
      line: { ...lineTool.look, nodes, closed },
      W: viewRef.current.w,
      H: viewRef.current.h,
    });
    node.getLayer()?.batchDraw();
  }
  /** Pen preview: the nodes placed so far plus a rubber band to the pointer. */
  function showPenPreview(nodes: LineNode[], cursor: Vec | null) {
    const { w, h } = viewRef.current;
    const all =
      cursor && nodes.length
        ? [...nodes, { x: cursor.x / w, y: cursor.y / h }]
        : nodes;
    if (tool === "shape") previewShapeDraft(all.length >= 2 ? all : null);
    else showLineDraft(all);
  }
  /** Where the Pen puts the next node: Shift turns it to the angle steps
   * from the previous node; otherwise it snaps to line ends / the grid. */
  function penPoint(
    pos: StagePoint,
    shift: boolean,
    prev: LineNode | null,
  ): Vec {
    if (shift && prev)
      return snapAngle(
        { x: prev.x * W, y: prev.y * H },
        pos,
        tool === "shape" ? shapeTool.angleStep : lineTool.angleStep,
      );
    return tool === "shape" ? snapShapePoint(pos) : snapLinePoint(pos);
  }

  /** Free Draw: drag to draw; the trail becomes a few smooth nodes. */
  function startLineFree(start: StagePoint, pointerId: number) {
    const first = snapLinePoint(start),
      trail: Vec[] = [first];
    let frame = 0;
    flushSync(() => setLineDrafting(true));
    const draw = () => {
      frame = 0;
      const { w, h } = viewRef.current,
        // Long trails are thinned for the preview only.
        step = Math.max(1, Math.floor(trail.length / 1500));
      showLineDraft(
        trail
          .filter((_, i) => i % step === 0 || i === trail.length - 1)
          .map((p) => ({ x: p.x / w, y: p.y / h })),
      );
    };
    trackPointer(
      pointerId,
      (pos, ev) => {
        const last = trail[trail.length - 1];
        let p: Vec = pos;
        if (ev.shiftKey) p = snapAngle(first, pos, lineTool.angleStep);
        if (
          Math.hypot(p.x - last.x, p.y - last.y) < 1.5 ||
          trail.length >= MAX_PAINT_POINTS
        )
          return;
        if (ev.shiftKey) trail.length = 1;
        trail.push(p);
        frame ||= requestAnimationFrame(draw);
      },
      (commit) => {
        cancelAnimationFrame(frame);
        setLineDrafting(false);
        if (!commit || trail.length < 2) return;
        const { w, h } = viewRef.current;
        trail[trail.length - 1] = snapLinePoint(trail[trail.length - 1]);
        let length = 0;
        for (let i = 1; i < trail.length; i++)
          length += Math.hypot(
            trail[i].x - trail[i - 1].x,
            trail[i].y - trail[i - 1].y,
          );
        if (length < 4) return;
        // Ending where it began closes the loop.
        const closed =
          length > 60 &&
          Math.hypot(
            trail[0].x - trail[trail.length - 1].x,
            trail[0].y - trail[trail.length - 1].y,
          ) < REGION_CLOSE_PX;
        const nodes = fitTrail(trail, w, h, lineTool.smoothing, closed);
        if (nodes.length >= (closed ? 3 : 2)) addLine(newLine(nodes, closed));
      },
    );
  }

  /** Pen: click to place a node, drag to pull its handles (Alt: one handle).
   * Click the first node to close the line, the last node (or double-click,
   * right-click, Enter) to finish it. Starting on an end of an open line
   * continues that line. */
  function penDown(pos: StagePoint, ev: PointerEvent) {
    const draft = penDraft;
    if (!draft && tool === "line") {
      const end = lineEndAt(pos);
      if (end) {
        setPenTarget({ id: end.line.id, atStart: end.atStart });
        setPenDraft(
          end.atStart ? reverseNodes(end.line.nodes) : end.line.nodes,
        );
        return;
      }
    }
    const prev = draft?.[draft.length - 1] ?? null,
      p = penPoint(pos, ev.shiftKey, prev);
    if (
      draft &&
      draft.length >= 3 &&
      !penTarget &&
      Math.hypot(draft[0].x * W - p.x, draft[0].y * H - p.y) < REGION_CLOSE_PX
    ) {
      finishPen(true);
      return;
    }
    if (
      prev &&
      Math.hypot(prev.x * W - p.x, prev.y * H - p.y) < REGION_DUPLICATE_PX * 1.5
    ) {
      if (draft!.length >= (tool === "shape" ? 3 : 2)) finishPen(false);
      return;
    }
    if (draft && draft.length >= 2000) return;
    const base = draft ?? [],
      node: LineNode = { x: p.x / W, y: p.y / H };
    let cur = node;
    setPenDraft([...base, node]);
    trackPointer(
      ev.pointerId,
      (pos2, e2) => {
        const { w, h } = viewRef.current,
          dx = pos2.x - p.x,
          dy = pos2.y - p.y;
        if (Math.hypot(dx, dy) < 3) return;
        const ho = { x: dx / w, y: dy / h };
        cur = e2.altKey
          ? { ...node, ho }
          : { ...node, t: "smooth", ho, hi: { x: -ho.x, y: -ho.y } };
        showPenPreview([...base, cur], null);
      },
      (commit) => {
        if (commit && cur !== node) setPenDraft([...base, cur]);
      },
    );
  }
  function finishPen(closeIt: boolean) {
    const draft = penDraft,
      target = penTarget;
    setPenDraft(null);
    setPenTarget(null);
    penCursorRef.current = null;
    if (tool === "shape") {
      // Shapes are always closed.
      previewShapeDraft(null);
      if (draft && draft.length >= 3) commitShapePath(draft);
      return;
    }
    if (!draft || draft.length < 2) return;
    if (target) {
      const nodes = (target.atStart ? reverseNodes(draft) : draft).map(
        roundNode,
      );
      patchLines([target.id], () => ({ nodes }));
      return;
    }
    addLine(newLine(draft, closeIt && draft.length >= 3));
  }

  // ---- Edit Nodes ----
  function toggleNodeEdit(id: string) {
    if (nodeEdit?.id === id) setNodeEdit(null);
    else {
      selectOnly(id);
      setNodeEdit({ id, sel: [] });
    }
  }
  /** Removes the selected nodes; a line left too short opens or goes away. */
  function removeEditedNodes() {
    if (!editedLine || !nodeEdit) return;
    const drop = new Set(nodeEdit.sel);
    const nodes = editedLine.nodes.filter((_, i) => !drop.has(i));
    let closed = editedLine.closed;
    if (closed && nodes.length < 3) closed = false;
    if (nodes.length < 2) {
      removeObjects([editedLine.id]);
      setNodeEdit(null);
      return;
    }
    patchLines([editedLine.id], () => ({ nodes, closed }));
    setNodeEdit({ ...nodeEdit, sel: [] });
  }
  /** Width keys: the selected lines, else the next line. */
  function scaleLineWidth(k: number) {
    const scale = (l: LineLook): LineLook =>
      l.mode === "stamp"
        ? {
            ...l,
            stamp: { ...l.stamp, size: clamp(l.stamp.size * k, 0.0005, 0.2) },
          }
        : {
            ...l,
            stroke: {
              ...l.stroke,
              width: clamp(l.stroke.width * k, 0.0002, 0.2),
            },
          };
    if (selectedLines.length)
      patchLines(
        selectedLines.map((o) => o.id),
        (o) => scale(lineLookOf(o)),
      );
    else
      setLineTool((st) => ({
        ...st,
        look: scale(st.look),
        styleId: st.styleId,
      }));
  }

  // ---- Arranging: groups, lock/hide, align & distribute (see ./arrange) -------
  function groupSelection() {
    if (selectedObjs.length < 2) return;
    const group = crypto.randomUUID(),
      ids = selectedObjs.map((o) => o.id);
    setProject((p) =>
      applyObjectPatches(p, new Map(ids.map((id) => [id, () => ({ group })]))),
    );
  }
  function ungroupSelection() {
    const ids = selectedObjs.filter((o) => o.group).map((o) => o.id);
    if (!ids.length) return;
    setProject((p) =>
      applyObjectPatches(
        p,
        new Map(ids.map((id) => [id, () => ({ group: undefined })])),
      ),
    );
  }
  /** Locks/unlocks or hides/shows objects. Locked or hidden objects leave the selection. */
  function setObjectFlags(
    ids: string[],
    flags: { locked?: boolean; hidden?: boolean },
  ) {
    if (!ids.length) return;
    setProject((p) =>
      applyObjectPatches(p, new Map(ids.map((id) => [id, () => flags]))),
    );
    if (flags.locked || flags.hidden)
      setSelectedIds((cur) => cur.filter((id) => !ids.includes(id)));
  }
  /** Selected objects' boxes on the stage, a group counting as one unit. */
  function selectionUnits() {
    const stage = stageRef.current,
      units = new Map<string, { ids: string[]; rect: Box }>();
    if (!stage) return units;
    for (const o of selectedObjs) {
      if (o.kind === "paint" || o.kind === "land" || o.locked) continue;
      const node = findNode(stage, o.id);
      if (!node) continue;
      const r = node.getClientRect({ relativeTo: stage, skipShadow: true }),
        key = o.group ?? o.id,
        u = units.get(key);
      if (!u) units.set(key, { ids: [o.id], rect: r });
      else {
        const x = Math.min(u.rect.x, r.x),
          y = Math.min(u.rect.y, r.y);
        u.rect = {
          x,
          y,
          width: Math.max(u.rect.x + u.rect.width, r.x + r.width) - x,
          height: Math.max(u.rect.y + u.rect.height, r.y + r.height) - y,
        };
        u.ids.push(o.id);
      }
    }
    return units;
  }
  function arrangeSelection(how: AlignMode | "distributeX" | "distributeY") {
    const units = selectionUnits();
    if (units.size < 2) return;
    const rects = new Map([...units].map(([k, u]) => [k, u.rect]));
    const deltas =
      how === "distributeX"
        ? distributeDeltas(rects, "x")
        : how === "distributeY"
          ? distributeDeltas(rects, "y")
          : alignDeltas(rects, how);
    const updaters = new Map<string, ObjUpdater>();
    for (const [key, d] of deltas) {
      if (!d.dx && !d.dy) continue;
      for (const id of units.get(key)!.ids)
        updaters.set(id, (cur) => shiftPatch(cur, d.dx / W, d.dy / H));
    }
    if (updaters.size) setProject((p) => applyMoves(p, updaters));
  }

  /** Scene stamp: the selection drawn into one picture and saved to My
   * stamps, to place again in any map. */
  async function saveSelectionAsStamp() {
    const stage = stageRef.current;
    if (!stage || !user || !selectedObjs.length) return;
    const parts = selectedObjs
      .filter((o) => o.kind !== "paint" && o.kind !== "land" && !o.hidden)
      .map((o) => ({ o, node: findNode(stage, o.id) }))
      .filter((x): x is { o: MMObject; node: Konva.Node } => !!x.node);
    if (!parts.length) return;
    const rects = parts.map((x) => x.node.getClientRect({ relativeTo: stage })),
      x0 = Math.min(...rects.map((r) => r.x)),
      y0 = Math.min(...rects.map((r) => r.y)),
      x1 = Math.max(...rects.map((r) => r.x + r.width)),
      y1 = Math.max(...rects.map((r) => r.y + r.height)),
      // As sharp as the map itself, at most 2048 px on the long side.
      k = Math.min(project.width / W, 2048 / Math.max(1, x1 - x0, y1 - y0));
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round((x1 - x0) * k));
    out.height = Math.max(1, Math.round((y1 - y0) * k));
    const ctx = out.getContext("2d")!,
      restore: (() => void)[] = [];
    try {
      parts.forEach(({ o, node }, i) => {
        // Stamps drawn from art sized for the picture, not the screen.
        if (o.kind === "stamp") {
          const img = (node as Konva.Group).findOne(`.${STAMP_IMAGE}`) as
              Konva.Image | undefined,
            hi = stampPicture(o, o.size * W * k, W, H);
          if (img && hi) {
            const old = img.image();
            img.image(hi);
            restore.push(() => img.image(old));
          }
        }
        const r = rects[i];
        ctx.drawImage(
          node.toCanvas({ pixelRatio: k }),
          (r.x - x0) * k,
          (r.y - y0) * k,
          r.width * k,
          r.height * k,
        );
      });
    } finally {
      restore.forEach((f) => f());
    }
    const blob = await new Promise<Blob | null>((r) =>
      out.toBlob(r, "image/png"),
    );
    if (!blob) return;
    const name = t("stSceneName", {
      n: new Date().toLocaleDateString(i18n.language),
    });
    const error = await uploadOwnStamps(
      [new File([blob], `${name}.png`, { type: "image/png" })],
      false,
    );
    setNoticeOk(!error);
    setNotice(error ?? t("stSceneSaved"));
  }

  // The canvas wheel, as a native listener so it can stop the page scrolling.
  // Tools come first, then the view (see ./controls → wheelAction):
  //   Shift + wheel        resize stamps (placing, or the selected ones)
  //   Alt + wheel          turn them
  //   Ctrl/⌘ + wheel       zoom the map — or turn stamps, by preference;
  //                        a mouse's, while placing a stamp that has several
  //                        variants, goes through them (its plain wheel zooms)
  //   wheel                zoom (a mouse) or move the view (a trackpad's two
  //                        fingers; pinching zooms) — guessed, or as set
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {}),
    /** When the wheel last changed the variant (a fast wheel sends many). */
    variantWheelRef = useRef(0);
  useLayoutEffect(() => {
    wheelRef.current = (e: WheelEvent) => {
      const mod = e.ctrlKey || e.metaKey,
        // macOS turns Shift + wheel into a sideways scroll.
        d = e.deltaY || e.deltaX;
      if (
        stampStepsActive() &&
        d &&
        (e.shiftKey || e.altKey || (mod && ctl.ctrlWheel === "rotate"))
      ) {
        e.preventDefault();
        if (e.shiftKey && !e.altKey && !mod)
          scaleStamps(d < 0 ? 1.05 : 1 / 1.05);
        else turnStamps(d < 0 ? -5 : 5);
        return;
      }
      e.preventDefault();
      const guess = classifyWheel(e, wheelMemoryRef.current),
        kind = ctl.wheel === "auto" ? guess : ctl.wheel;
      wheelMemoryRef.current = { kind, time: e.timeStamp };
      // Pinching a trackpad says Ctrl too, and always zooms.
      if (
        mod &&
        d &&
        guess === "mouse" &&
        kind === "mouse" &&
        stampVariants() > 1
      ) {
        if (e.timeStamp - variantWheelRef.current < 80) return;
        variantWheelRef.current = e.timeStamp;
        stepVariant(d > 0 ? 1 : -1);
        return;
      }
      const action = wheelAction(e, kind, ctl);
      if (action.kind === "pan") nav.panBy(action.dx, action.dy);
      else
        nav.zoomAt(
          action.factor,
          ctl.zoomToCursor ? { x: e.clientX, y: e.clientY } : null,
          // A pinch or a trackpad sends many small steps: no glide needed.
          {
            smooth:
              ctl.smoothZoom && kind === "mouse" && !prefersReducedMotion(),
          },
        );
    };
  });
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // ---- Stamp size & direction from the keyboard and wheel -----------------------
  // The same steps work while placing (they change the next stamp, and its
  // preview follows) and on selected stamps (each changes where it stands).
  /** Stamps the steps act on, or null while placing. */
  function nudgeTargets() {
    return tool === "select" && selectedStamps.length
      ? selectedStamps.map((o) => o.id)
      : null;
  }
  const stampStepsActive = () =>
    tool === "stamp" || (tool === "select" && selectedStamps.length > 0);
  function scaleStamps(k: number) {
    const ids = nudgeTargets();
    if (ids)
      adjustStamps(ids, (o) => ({ size: clamp(o.size * k, 0.002, 0.8) }));
    else if (smart.kind) {
      // The brush's own width; a town has none, so its buildings' size.
      const by = (v: number, [lo, hi]: readonly [number, number]) =>
        clamp(v * k, lo, hi);
      setSmart((st) => ({
        ...st,
        ...(st.kind === "forest"
          ? {
              forest: {
                ...st.forest,
                area: by(st.forest.area, SMART_RANGES.area),
              },
            }
          : st.kind === "mountains"
            ? {
                mountains: {
                  ...st.mountains,
                  breadth: by(st.mountains.breadth, SMART_RANGES.breadth),
                },
              }
            : {
                city: {
                  ...st.city,
                  size: by(st.city.size, SMART_RANGES.size),
                },
              }),
      }));
    } else
      setStampTool((st) => ({
        ...st,
        look: { ...st.look, size: clamp(st.look.size * k, 0.002, 0.8) },
      }));
  }
  function turnStamps(deg: number) {
    const ids = nudgeTargets();
    if (ids)
      adjustStamps(ids, (o) => ({
        rotation: normalizeAngle(o.rotation + deg),
      }));
    else if (!smart.kind)
      setStampTool((st) => ({
        ...st,
        look: { ...st.look, rotation: normalizeAngle(st.look.rotation + deg) },
      }));
  }

  // ---- Stamp tool ---------------------------------------------------------------
  /** The stamp the next click places (variant, size and turn already drawn),
   * shown as a preview under the pointer. */
  const nextStamp = useMemo(
    () =>
      tool === "stamp" && !smart.kind
        ? makeStamp(stampTool, { x: 0, y: 0 }, mulberry32(stampDraw * 7907))
        : null,
    [tool, smart.kind, stampTool, stampDraw],
  );
  /** How many variants the stamp being placed has (0: none is). */
  const stampVariants = () =>
    nextStamp ? (stampSet(stampTool.set)?.assets.length ?? 0) : 0;
  /** On to another variant, from the one under the pointer. */
  function stepVariant(by: 1 | -1) {
    const assets = stampSet(stampTool.set)?.assets ?? [],
      shown = nextStamp ? assets.indexOf(nextStamp.asset) : -1,
      n = assets.length;
    setStampTool((st) => ({
      ...st,
      randomVariant: false,
      variant: ((st.randomVariant ? shown : st.variant) + by + n) % n,
    }));
  }
  // ---- Smart brushes (./smart): forest, mountains, town ----
  /** Everything the stroke makes, in map-width units (see ./smart/generate). */
  function makeSmart(
    kind: SmartKind,
    stroke: Point[],
    room: number,
    except?: ReadonlySet<string>,
  ): Made {
    const aspect = project.height / project.width;
    const ground: Ground = {
      aspect,
      ...(smart.avoid
        ? {
            wet: waterAt(project, aspect),
            taken: obstacles(project, aspect, {
              terrain: kind === "city",
              except,
            }),
          }
        : { wet: () => false, taken: () => false }),
    };
    const seed = newSeed();
    return kind === "forest"
      ? growForest(stroke, smart.forest, ground, seed, room)
      : kind === "mountains"
        ? raiseMountains(stroke, smart.mountains, ground, seed, room)
        : buildCity(stroke, smart.city, ground, seed, room);
  }
  /** Fills a stroke, in place of what it made before (`old`), as one step. */
  function fillSmart(
    layer: MMLayer,
    kind: SmartKind,
    stroke: Point[],
    old?: ReadonlySet<string>,
  ) {
    const kept = old
        ? layer.objects.filter((o) => !old.has(o.id))
        : layer.objects,
      // A town's streets and walls take a few places as well.
      room = MAX_OBJECTS_PER_LAYER - kept.length - (kind === "city" ? 12 : 0);
    const { lines, stamps } = makeSmart(kind, stroke, room, old);
    if (!stamps.length) {
      setNoticeOk(false);
      setNotice(t(room <= 0 ? "sbNothingRoom" : "sbNothing"));
      return;
    }
    // Streets and walls lie under every stamp, over what is painted.
    let under = kept.length;
    while (
      under > 0 &&
      kept[under - 1].kind !== "paint" &&
      kept[under - 1].kind !== "land" &&
      kept[under - 1].kind !== "shape"
    )
      under--;
    const base = lines.length
        ? [...kept.slice(0, under), ...lines, ...kept.slice(under)]
        : kept,
      // From the back to the front, so each finds its depth at once.
      objects = withStamps(
        base,
        [...stamps].sort((a, b) => a.y - b.y),
      );
    setProject((p) => mapLayer(p, layer.id, (l) => ({ ...l, objects })));
    setSelectedIds([]);
    setNotice(null);
    setLastSmart({
      layer: layer.id,
      kind,
      stroke,
      ids: new Set([...lines, ...stamps].map((o) => o.id)),
    });
  }
  function startSmart(kind: SmartKind, start: StagePoint, pointerId: number) {
    const layer = active!,
      points = [start],
      trail = smartTrailRef.current;
    const show = () => {
      trail?.setAttrs({
        points: points.flatMap((p) => [p.x, p.y]),
        visible: true,
      });
      trail?.getLayer()?.batchDraw();
    };
    show();
    trackPointer(
      pointerId,
      (pos) => {
        const last = points[points.length - 1];
        if (Math.hypot(pos.x - last.x, pos.y - last.y) < 2) return;
        points.push(pos);
        show();
      },
      (commit) => {
        trail?.visible(false);
        trail?.getLayer()?.batchDraw();
        const { w } = viewRef.current;
        if (commit)
          fillSmart(
            layer,
            kind,
            points.map((p) => ({ x: p.x / w, y: p.y / w })),
          );
      },
    );
  }
  /** The layer the last smart stroke is still on (undone or deleted: none). */
  const smartLayer =
    lastSmart && lastSmart.kind === smart.kind
      ? project.layers.find(
          (l) =>
            l.id === lastSmart.layer &&
            !l.locked &&
            l.objects.some((o) => lastSmart.ids.has(o.id)),
        )
      : undefined;
  /** Single: a click places one stamp. Multiple: a drag scatters stamps along
   * the stroke (previewed live, added as one undo step on release). Auto: a
   * click places one, a drag scatters. */
  function startStamping(start: StagePoint, pointerId: number) {
    const s = stampTool,
      { w, h } = viewRef.current;
    // The stamp its preview showed, exactly: what a click places, and what a
    // drag starts with. Only Multiple ignores snapping, as its preview does.
    const raw = { x: clamp(start.x / w, 0, 1), y: clamp(start.y / h, 0, 1) },
      shown = nextStamp && {
        ...nextStamp,
        id: crypto.randomUUID(),
        ...(s.placement === "multiple" ? raw : snap(raw)),
      };
    /** On to the next stamp, shown once the pointer moves away from `at`. */
    const advance = (at: StagePoint) => {
      stampRestRef.current = at;
      moveStampGhost(at);
      setStampDraw((n) => n + 1);
    };
    const placeOne = () => {
      if (!shown) return;
      addStamps([shown], s.autoSelect);
      advance(start);
    };
    if (s.placement === "single") return placeOne();
    let scatter: Scatter | null = null,
      last = start;
    const placed: MMStamp[] = [];
    // The layer as it will be on release, each stamp already at its depth.
    let live = active?.objects ?? [];
    const drop = (more: MMStamp[]) => {
      placed.push(...more);
      live = withStamps(live, more);
      setScatterDraft(live);
    };
    const begin = () => {
      moveStampGhost(null); // the stamps themselves show from here on
      scatter = new Scatter(s, w, h, newSeed(), shown);
      drop(scatter.feed(start.x, start.y));
    };
    if (s.placement === "multiple") begin();
    trackPointer(
      pointerId,
      (pos) => {
        // Auto: a drag (not a click) turns into scattering.
        if (!scatter) {
          if (Math.hypot(pos.x - start.x, pos.y - start.y) < 6) return;
          begin();
        }
        last = pos;
        const more = scatter!.feed(pos.x, pos.y);
        if (more.length && placed.length < MAX_OBJECTS_PER_LAYER) drop(more);
      },
      (commit) => {
        setScatterDraft(null);
        if (!commit) return;
        if (!scatter) return placeOne();
        addStamps(placed, false);
        advance(last);
      },
    );
  }
  /** The look shared by the selected stamps (the first one's), for the panel. */
  const selectedStamps = selectedObjs.filter(
    (o): o is MMStamp => o.kind === "stamp",
  );
  const stampEditing =
    selectedStamps.length > 0 &&
    selectedStamps.length === selectedObjs.length &&
    (tool === "select" || (tool === "stamp" && stampTool.autoSelect))
      ? {
          count: selectedStamps.length,
          look: lookOf(selectedStamps[0]),
          vector: selectedStamps.every(
            (o) => setOfAsset(o.asset)?.vector ?? true,
          ),
          setId: setOfAsset(selectedStamps[0].asset)?.id ?? null,
        }
      : null;
  /** Clip "texture" starts from the land texture at or below the active layer. */
  const clipDefault = (() => {
    for (
      let i = project.layers.findIndex((l) => l.id === active?.id);
      i >= 0;
      i--
    )
      if (project.layers[i].role === "land")
        return landSettings(project.layers[i]).base;
    return DEFAULT_SOURCE;
  })();
  /** Applies a look change to every selected stamp, each where it stands.
   * A new anchor point moves (x, y) so the stamp itself doesn't move. */
  function editSelectedStamps(patch: Partial<StampLook>) {
    const { pivot, ...rest } = patch,
      w = W,
      h = H;
    setProject((p) =>
      applyObjectPatches(
        p,
        new Map(
          selectedStamps.map((o) => [
            o.id,
            (cur: MMObject) =>
              cur.kind === "stamp"
                ? {
                    ...rest,
                    ...(pivot ? repivot({ ...cur, ...rest }, pivot, w, h) : {}),
                  }
                : {},
          ]),
        ),
      ),
    );
  }

  const stampsToReplace = (scope: ReplaceScope) =>
    replaceTargets(
      project.layers,
      new Set(selectedStamps.map((o) => o.id)),
      scope,
    );
  /**
   * The selected stamps — or every similar one, by `scope` — become another
   * stamp (Replace, from the catalog): each keeps where it stands, its size, turn, flips, opacity and place in
   * the layer; the rest of its look is the new stamp's own. A Stamp Set
   * (variant null) gives each a random variant.
   */
  function replaceSelectedStamps(choice: StampChoice, scope: ReplaceScope) {
    const set = stampSet(choice.set),
      targets = stampsToReplace(scope);
    if (!set || set.locked || !targets.length) return;
    const factory = stampFactoryLook(set),
      assets = new Map(
        targets.map((o) => [
          o.id,
          set.assets[
            choice.variant ?? Math.floor(Math.random() * set.assets.length)
          ] ?? set.assets[0],
        ]),
      );
    setProject((p) =>
      applyObjectPatches(
        p,
        new Map(
          targets.map((o) => [
            o.id,
            (cur: MMObject) =>
              cur.kind === "stamp"
                ? {
                    asset: assets.get(cur.id)!,
                    ink: factory.ink,
                    fill: factory.fill,
                    hue: 0,
                    saturation: 0,
                    brightness: 0,
                    contrast: 0,
                    shadow: factory.shadow,
                    customShadow: undefined,
                    blend: undefined,
                    clip: undefined,
                    clipSource: undefined,
                    stretch: undefined,
                  }
                : {},
          ]),
        ),
      ),
    );
  }

  // ---- Brush & Land tools ----------------------------------------------------
  // Both tools build a *recipe* while the pointer moves — MMPaint for the
  // Brush (colour/texture), MMLand for the Land tool (where land is) —
  // preview it live inside the active layer, exactly as it will look once
  // merged, and add it as one object (one undo step) on release. They share
  // every gesture: free stroke, lasso, rectangle/ellipse drag and the
  // click-by-click polygon (plus Grid Block for paint).

  /** Brush panel / toolbar changes. Switching sub-tool drops a half-built polygon. */
  function updateBrush(next: BrushState) {
    if (next.mode !== brushState.mode) setPolyDraft(null);
    setBrushState(next);
  }
  /** Land panel / toolbar changes. Switching sub-tool drops a half-built polygon. */
  function updateLandTool(next: LandToolState) {
    if (next.mode !== landTool.mode) setPolyDraft(null);
    setLandTool(next);
  }
  /** A paint recipe from the current Brush panel settings. */
  function buildPaint(
    mode: PaintMode,
    points: PaintPoint[],
    seed = newSeed(),
    cells?: [number, number][],
  ): MMPaint {
    const b = brushState,
      shape = mode === "rect" || mode === "ellipse" || mode === "polygon";
    return {
      id: crypto.randomUUID(),
      kind: "paint",
      mode,
      erase: b.erase,
      blend: b.blend,
      opacity: b.opacity,
      source: b.source,
      points,
      ...(mode === "free" ? { brush: b.brush } : { edge: b.edge }),
      ...(shape ? { rough: b.rough } : {}),
      ...(mode === "grid" ? { cells: cells ?? [], grid: b.grid } : {}),
      seed,
    };
  }
  /** A land recipe from the current Land panel settings. */
  function buildLand(
    mode: LandMode,
    points: PaintPoint[],
    seed = newSeed(),
  ): MMLand {
    const l = landTool,
      shape = mode === "rect" || mode === "ellipse" || mode === "polygon";
    return {
      id: crypto.randomUUID(),
      kind: "land",
      mode,
      erase: l.erase,
      points,
      ...(mode === "free" ? { size: l.size } : {}),
      edge: l.edge,
      ...(shape ? { rough: l.rough } : {}),
      seed,
    };
  }
  /** A recipe for the active tool (Land tool → land, otherwise paint). */
  function buildDraft(
    mode: PaintMode | LandMode,
    points: PaintPoint[],
    seed = newSeed(),
    cells?: [number, number][],
  ) {
    return tool === "land"
      ? buildLand(mode as LandMode, points, seed)
      : buildPaint(mode as PaintMode, points, seed, cells);
  }
  /** The active layer's land context, when it's a land layer. */
  function landContext(): LandContext | null {
    if (active?.role !== "land") return null;
    return {
      base: landSettings(active).base,
      land: landMasksRef.current.get(active.id) ?? null,
    };
  }
  /** Clips a raster to the land (`land` covers the whole stage at w×h). */
  function clipToLand(
    r: RenderedPaint,
    land: HTMLCanvasElement,
    w: number,
    h: number,
  ): RenderedPaint {
    const out = makeCanvas(r.canvas.width, r.canvas.height),
      ctx = out.getContext("2d")!;
    ctx.drawImage(r.canvas, 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(land, -r.x, -r.y, w, h);
    return { ...r, canvas: out };
  }
  /** Finishes a paint preview raster on a land layer: the texture eraser
   * shows the base texture it restores, and everything is clipped to the
   * land (no land yet → nothing to see). Elsewhere it's used as-is. */
  function onLandPreview(
    r: RenderedPaint | null,
    erase: boolean,
    ctx: LandContext | null,
    w: number,
    h: number,
  ) {
    if (!r || !ctx) return r;
    if (!ctx.land) return null;
    const canvas = erase ? colorize(r.canvas, ctx.base, w, r.x, r.y) : r.canvas;
    return clipToLand({ ...r, canvas }, ctx.land, w, h);
  }
  /** A draft's live preview raster: land in the base texture (removed land
   * as a cut-out), paint as it will look in its layer. */
  function previewRaster(
    o: MMPaint | MMLand,
    w: number,
    h: number,
    ctx: LandContext | null,
  ) {
    if (o.kind === "land") {
      const r = renderLand(o, w, h, true);
      return r && !o.erase && ctx
        ? { ...r, canvas: colorize(r.canvas, ctx.base, w, r.x, r.y) }
        : r;
    }
    return onLandPreview(renderPaint(o, w, h, true), o.erase, ctx, w, h);
  }
  /** How a free stroke is painted live (see previewRaster). */
  function liveStyle(o: MMPaint, ctx: LandContext | null): StrokeStyle {
    // A texture eraser on a land layer paints the base texture back.
    return {
      brush: o.brush!,
      source: o.erase ? (ctx?.base ?? null) : o.source,
      seed: o.seed,
    };
  }
  /** Shows a raster in the live preview node (or hides it). */
  function showPaintRaster(r: RenderedPaint | null) {
    const node = paintImageRef.current;
    if (!node) return;
    if (!r) node.visible(false);
    else
      node.setAttrs({
        image: r.canvas,
        x: r.x,
        y: r.y,
        width: r.canvas.width,
        height: r.canvas.height,
        visible: true,
      });
    node.getLayer()?.batchDraw();
  }
  /** Redraws the live preview at most once per animation frame. */
  function schedulePaintFrame() {
    if (paintFrameRef.current) return;
    paintFrameRef.current = requestAnimationFrame(() => {
      paintFrameRef.current = 0;
      const session = paintSessionRef.current;
      if (!session) return;
      const { w, h } = viewRef.current,
        { obj, live, onLand } = session;
      if (!live) {
        showPaintRaster(previewRaster(obj, w, h, onLand));
        return;
      }
      live.compose();
      const r = { canvas: live.canvas, x: 0, y: 0 };
      // The live stroke already carries its colours; paint on land is clipped.
      showPaintRaster(
        obj.kind === "paint" && onLand
          ? onLand.land
            ? clipToLand(r, onLand.land, w, h)
            : null
          : r,
      );
    });
  }
  /** A pointer sample in normalized map coordinates, with pen pressure. */
  function paintSample(pos: StagePoint, ev: PointerEvent): PaintPoint {
    const { w, h } = viewRef.current,
      pt: PaintPoint = {
        x: q5(inReach(pos.x / w)),
        y: q5(inReach(pos.y / h)),
      };
    // Pressure only matters to the Brush (the land brush has a fixed size).
    if (
      tool === "brush" &&
      ev.pointerType === "pen" &&
      ev.pressure > 0 &&
      currentControls().pen.pressure
    )
      pt.p =
        Math.round(
          applyPressure(ev.pressure, currentControls().pen.curve) * 100,
        ) / 100;
    return pt;
  }

  /** Starts a Brush or Land gesture at the pointer. */
  function startDraw(pos: StagePoint, ev: PointerEvent) {
    const mode = drawMode;
    if (mode === "polygon") {
      addPolygonVertex({ x: inReach(pos.x / W), y: inReach(pos.y / H) });
      return;
    }
    const first = paintSample(pos, ev),
      obj = buildDraft(
        mode,
        [first],
        newSeed(),
        mode === "grid" ? [] : undefined,
      ),
      session: DrawSession = { obj, live: null, onLand: landContext() },
      aspect = project.height / project.width,
      cellKeys = new Set<string>();
    const addCell = (pt: PaintPoint) => {
      if (
        obj.kind !== "paint" ||
        !obj.cells ||
        !obj.grid ||
        obj.cells.length >= MAX_GRID_CELLS ||
        // cells wholly outside the map would never be seen
        pt.x < 0 ||
        pt.x > 1 ||
        pt.y < 0 ||
        pt.y > 1
      )
        return;
      const cell = gridCellAt(pt.x, pt.y, obj.grid, aspect),
        key = `${cell[0]},${cell[1]}`;
      if (cellKeys.has(key)) return;
      cellKeys.add(key);
      obj.cells.push(cell);
    };
    paintSessionRef.current = session;
    // On the GPU, land is drawn into the land layer itself, coast and all.
    const gpuLand = obj.kind === "land" && landOnGpu() && !!active;
    if (gpuLand) liveLand.set(active!.id, obj as MMLand);
    // Removing land: outline what the draft covers (see LandDraftOutline).
    const outline = obj.kind === "land" && obj.erase;
    if (outline) landDraft.set(obj);
    // Mount the preview node now, so the first frame already has it.
    else flushSync(() => setPaintPreview(true));
    if (gpuLand) {
      // nothing else: the land layer follows liveLand
    } else if (mode === "free") {
      const { w, h } = viewRef.current;
      session.live =
        obj.kind === "land"
          ? new LiveLandStroke(
              obj,
              obj.erase ? null : (session.onLand?.base ?? null),
              w,
              h,
            )
          : new LiveStroke(liveStyle(obj, session.onLand), w, h);
      session.live.add(first);
    } else if (mode === "grid") addCell(first);
    if (!gpuLand && mode !== "rect" && mode !== "ellipse") schedulePaintFrame();

    trackPointer(
      ev.pointerId,
      (p, e) => {
        const { w, h } = viewRef.current,
          pt = paintSample(p, e),
          pts = obj.points,
          last = pts[pts.length - 1],
          gapPx = Math.hypot((pt.x - last.x) * w, (pt.y - last.y) * h);
        if (mode === "free") {
          if (gapPx < PAINT_GAP_PX || pts.length >= MAX_PAINT_POINTS) return;
          pts.push(pt);
          session.live?.add(pt);
        } else if (mode === "edge") {
          if (gapPx < LASSO_GAP_PX || pts.length >= MAX_PAINT_POINTS) return;
          pts.push(pt);
        } else if (mode === "rect" || mode === "ellipse") {
          // Shift: perfect square / circle. Alt: draw from the center.
          let dx = (pt.x - first.x) * w,
            dy = (pt.y - first.y) * h;
          if (e.shiftKey) {
            const m = Math.max(Math.abs(dx), Math.abs(dy));
            dx = Math.sign(dx || 1) * m;
            dy = Math.sign(dy || 1) * m;
          }
          const corner = {
            x: q5(inReach(first.x + dx / w)),
            y: q5(inReach(first.y + dy / h)),
          };
          obj.points = e.altKey
            ? [
                {
                  x: q5(inReach(first.x - dx / w)),
                  y: q5(inReach(first.y - dy / h)),
                },
                corner,
              ]
            : [first, corner];
        } else if (mode === "grid" && obj.kind === "paint") {
          // Fill every cell along the segment, so fast drags leave no gaps.
          const cellPx = obj.grid!.cell * w,
            steps = Math.max(1, Math.ceil(gapPx / Math.max(2, cellPx / 3)));
          for (let k = 1; k <= steps; k++)
            addCell({
              x: last.x + ((pt.x - last.x) * k) / steps,
              y: last.y + ((pt.y - last.y) * k) / steps,
            });
          pts.push(pt);
        }
        if (outline) landDraft.bump();
        if (gpuLand) liveLand.bump();
        else schedulePaintFrame();
      },
      (commit) => {
        cancelAnimationFrame(paintFrameRef.current);
        paintFrameRef.current = 0;
        paintSessionRef.current = null;
        if (outline) landDraft.set(null);
        if (gpuLand) liveLand.set(null, null);
        else setPaintPreview(false);
        if (!commit || !drawIsWorthKeeping(obj)) return;
        // Grid Block stores cells, not the pointer trail.
        addObject(
          obj.kind === "paint" && mode === "grid"
            ? { ...obj, points: [] }
            : obj,
        );
      },
    );
  }
  /** Filters out accidental clicks for shape tools (tiny lasso, zero-size box). */
  function drawIsWorthKeeping(o: MMPaint | MMLand) {
    const px = (a: PaintPoint, b: PaintPoint) =>
      Math.hypot((a.x - b.x) * W, (a.y - b.y) * H);
    if (!touchesMap(o)) return false;
    switch (o.mode) {
      case "free":
        return o.points.length > 0;
      case "grid":
        return o.kind === "paint" && (o.cells?.length ?? 0) > 0;
      case "rect":
      case "ellipse":
        return (
          o.points.length === 2 &&
          Math.abs(o.points[0].x - o.points[1].x) * W > 3 &&
          Math.abs(o.points[0].y - o.points[1].y) * H > 3
        );
      case "edge": {
        if (o.points.length < 3) return false;
        let span = 0;
        for (const p of o.points) span = Math.max(span, px(p, o.points[0]));
        return span > 8;
      }
      default:
        return o.points.length >= 3;
    }
  }
  /** False for a draft drawn wholly outside the map (nothing of it would
   * ever show). Generous: rough edges reach a little past the points. */
  function touchesMap(o: MMPaint | MMLand) {
    if (o.mode === "grid") return true;
    const size =
        o.mode === "free"
          ? o.kind === "land"
            ? (o.size ?? 0)
            : (o.brush?.size ?? 0)
          : 0,
      mx = size + 0.05,
      my = mx * (W / H);
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const p of o.points) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    return x1 > -mx && x0 < 1 + mx && y1 > -my && y0 < 1 + my;
  }
  /** Polygon sub-tool: click to add vertices; click the first vertex,
   * double-click or press Enter to close; Escape cancels. */
  function addPolygonVertex(p: Point) {
    const pt = { x: q5(p.x), y: q5(p.y) },
      draft = polyDraft;
    if (!draft) {
      polySeedRef.current = newSeed();
      setPolyDraft([pt]);
      return;
    }
    const dist = (a: PaintPoint, b: PaintPoint) =>
      Math.hypot((a.x - b.x) * W, (a.y - b.y) * H);
    if (draft.length >= 3 && dist(draft[0], pt) < REGION_CLOSE_PX) {
      commitPolygon();
      return;
    }
    if (
      dist(draft[draft.length - 1], pt) < REGION_DUPLICATE_PX ||
      draft.length >= MAX_POLYGON_POINTS
    )
      return;
    setPolyDraft([...draft, pt]);
  }
  function commitPolygon() {
    if (polyDraft && polyDraft.length >= 3)
      addObject(buildDraft("polygon", polyDraft, polySeedRef.current));
    setPolyDraft(null);
  }
  /** Brush size cursor: follows the pointer over the canvas (imperatively). */
  function handleStageHover(e: Konva.KonvaEventObject<PointerEvent>) {
    moveStampGhost(e.target.getStage()?.getPointerPosition() ?? null);
    const pos = e.target.getStage()?.getPointerPosition();
    if (pos) {
      pointerOverCanvasRef.current = true;
      // The hover preview takes over; drop any lingering size readout.
      if (sizeReadoutRef.current) sizeReadoutRef.current.style.display = "none";
    }
    // Pen: rubber band from the last node to where the next one would go.
    if (
      (tool === "line" || tool === "shape") &&
      penDraft &&
      pos &&
      !pointerSessionRef.current
    ) {
      const prev = penDraft[penDraft.length - 1];
      penCursorRef.current = penPoint(pos, e.evt.shiftKey, prev);
      showPenPreview(penDraft, penCursorRef.current);
    }
    const c = brushCursorRef.current;
    if (!c) return;
    const show =
      (((tool === "brush" || tool === "land") && drawMode === "free") ||
        (tool === "stamp" && !!smart.kind && smart.kind !== "city") ||
        (tool === "line" && lineTool.draw !== "edit")) &&
      !!pos &&
      !spaceHeld;
    if (show) c.setAttrs({ x: pos!.x, y: pos!.y, visible: true });
    else if (!c.visible()) return;
    else c.visible(false);
    c.getLayer()?.batchDraw();
  }
  /** Moves the placing preview to the pointer (snapped like the click will be). */
  function moveStampGhost(pos: StagePoint | null) {
    const g = stampGhostRef.current;
    if (!g) return;
    const rest = stampRestRef.current;
    if (
      !pos ||
      (rest &&
        Math.hypot(pos.x - rest.x, pos.y - rest.y) >
          Math.max(6, (stampTool.look.size * W) / 4))
    )
      stampRestRef.current = null;
    if (!pos || spaceHeld || scatterDraft || stampRestRef.current) {
      if (g.visible()) {
        g.visible(false);
        g.getLayer()?.batchDraw();
      }
      stampCoversRef.current?.show([]);
      return;
    }
    const at =
      stampTool.placement === "multiple" ? toNorm(pos) : snap(toNorm(pos));
    g.setAttrs({ x: at.x * W, y: at.y * H, visible: true });
    stampCoversRef.current?.show(
      nextStamp && active && active.visible && stampTool.depthSort
        ? stampsInFront(
            active.objects,
            { ...nextStamp, ...at },
            project.width,
            project.height,
          )
        : [],
    );
    g.getLayer()?.batchDraw();
  }
  function hideBrushCursor() {
    pointerOverCanvasRef.current = false;
    moveStampGhost(null);
    const c = brushCursorRef.current;
    if (c?.visible()) {
      c.visible(false);
      c.getLayer()?.batchDraw();
    }
  }

  /** The centre of the visible part of the map, in stage px (the map box is
   * sized 1:1 in CSS px, so client px are stage px). Used when the size
   * preview has no recent pointer spot to sit at. */
  function visibleMapCentre(): { x: number; y: number } {
    const box = stageBoxRef.current;
    if (!box) return { x: W / 2, y: H / 2 };
    const r = box.getBoundingClientRect();
    let sc: HTMLElement | null = box.parentElement;
    while (
      sc &&
      sc.scrollWidth <= sc.clientWidth &&
      sc.scrollHeight <= sc.clientHeight
    )
      sc = sc.parentElement;
    const v = sc
      ? sc.getBoundingClientRect()
      : ({
          left: 0,
          top: 0,
          right: window.innerWidth,
          bottom: window.innerHeight,
        } as DOMRect);
    return {
      x: (Math.max(r.left, v.left) + Math.min(r.right, v.right)) / 2 - r.left,
      y: (Math.max(r.top, v.top) + Math.min(r.bottom, v.bottom)) / 2 - r.top,
    };
  }

  /** The active tool's size as a fraction of the map width, or null when the
   * tool has no on-map size ring/ghost to preview right now. */
  function activeToolSize(): number | null {
    if (tool === "stamp" && smart.kind)
      return smart.kind === "forest"
        ? smart.forest.area
        : smart.kind === "mountains"
          ? smart.mountains.breadth
          : null;
    if (tool === "stamp") return nextStamp ? stampTool.look.size : null;
    if (tool === "land") return drawMode === "free" ? landTool.size : null;
    if (tool === "brush")
      return drawMode === "free" ? brushState.brush.size : null;
    if (tool === "line" && lineTool.draw !== "edit")
      return lineTool.look.mode === "stamp"
        ? lineTool.look.stamp.size
        : lineTool.look.stroke.width + 2 * lineTool.look.stroke.casing;
    return null;
  }

  /** Shows the brush ring or stamp ghost at the current size at the centre of
   * the visible map, with a readout, while the size is changed from off the
   * map (panel, wheel, keys) — then fades after a moment. When the pointer is
   * on the map the hover preview already shows it, so this stays out of the
   * way. Everything here is imperative and coalesced to one animation frame,
   * so dragging the size slider adds no React renders. */
  function flashSizePreview() {
    if (pointerOverCanvasRef.current || sizeFlashRafRef.current != null) return;
    sizeFlashRafRef.current = requestAnimationFrame(() => {
      sizeFlashRafRef.current = null;
      if (pointerOverCanvasRef.current) return;
      const sizeNorm = activeToolSize();
      if (sizeNorm == null) return;
      const at = clampToMap(visibleMapCentre(), { w: W, h: H });
      const node: Konva.Node | null =
        tool === "stamp" && !smart.kind
          ? stampGhostRef.current
          : brushCursorRef.current;
      if (node) {
        node.setAttrs({ x: at.x, y: at.y, visible: true });
        node.getLayer()?.batchDraw();
      }
      const el = sizeReadoutRef.current;
      if (el) {
        const r = sizeReadout(sizeNorm, project.width);
        el.textContent = t("mmSizePreview", { px: r.px, pct: r.pct });
        el.style.left = `${at.x + 16}px`;
        el.style.top = `${at.y + 16}px`;
        el.style.display = "";
      }
      if (sizePreviewTimerRef.current)
        clearTimeout(sizePreviewTimerRef.current);
      sizePreviewTimerRef.current = setTimeout(() => {
        sizePreviewTimerRef.current = null;
        if (pointerOverCanvasRef.current) return; // the hover owns it now
        for (const n of [stampGhostRef.current, brushCursorRef.current])
          if (n?.visible()) {
            n.visible(false);
            n.getLayer()?.batchDraw();
          }
        if (sizeReadoutRef.current)
          sizeReadoutRef.current.style.display = "none";
      }, 900);
    });
  }

  // While the size changes from off the map (panel slider, wheel, keys),
  // show it on the map so its size against the map is clear; changes made
  // over the map are already shown by the hover preview.
  useEffect(() => {
    const size = activeToolSize();
    if (size == null) {
      prevToolSizeRef.current = null;
      return;
    }
    const prev = prevToolSizeRef.current;
    prevToolSizeRef.current = { tool, size };
    if (prev && prev.tool === tool && prev.size !== size) flashSizePreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    tool,
    smart,
    stampTool.look.size,
    landTool.size,
    brushState.brush.size,
    lineTool,
    drawMode,
    nextStamp,
  ]);

  // Drop the size preview's frame and fade timer on unmount.
  useEffect(
    () => () => {
      if (sizeFlashRafRef.current != null)
        cancelAnimationFrame(sizeFlashRafRef.current);
      if (sizePreviewTimerRef.current)
        clearTimeout(sizePreviewTimerRef.current);
    },
    [],
  );

  /** Rubber-band selection, drawn imperatively like strokes. */
  function startMarquee(
    start: StagePoint,
    pointerId: number,
    additive: boolean,
  ) {
    let end = start;
    setMarqueeStart(start);
    trackPointer(
      pointerId,
      (pos) => {
        end = pos;
        const rect = marqueeRectRef.current;
        if (!rect) return;
        rect.setAttrs({
          x: Math.min(start.x, pos.x),
          y: Math.min(start.y, pos.y),
          width: Math.abs(pos.x - start.x),
          height: Math.abs(pos.y - start.y),
        });
        rect.getLayer()?.batchDraw();
      },
      (commit) => {
        setMarqueeStart(null);
        if (commit) selectInRect(start, end, additive);
      },
    );
  }
  function selectInRect(a: StagePoint, b: StagePoint, additive: boolean) {
    const x0 = Math.min(a.x, b.x),
      x1 = Math.max(a.x, b.x),
      y0 = Math.min(a.y, b.y),
      y1 = Math.max(a.y, b.y);
    if (x1 - x0 < 4 && y1 - y0 < 4) {
      if (!additive) clearSelection();
      return;
    }
    const stage = stageRef.current;
    if (!stage || !active || active.locked || !active.visible) return;
    // One tree walk for all ids instead of one lookup per object.
    const nodes = new Map(
      stage.find((n: Konva.Node) => !!n.id()).map((n) => [n.id(), n]),
    );
    const hits = active.objects
      .filter((o) => {
        if (o.kind === "paint" || o.kind === "land" || !pickable(o))
          return false; // raster-like, or locked/hidden
        const node = nodes.get(o.id);
        // (Names not shown at this zoom aren't caught either.)
        if (!node || !node.visible()) return false;
        const r = node.getClientRect({ relativeTo: stage });
        return (
          r.x < x1 && r.x + r.width > x0 && r.y < y1 && r.y + r.height > y0
        );
      })
      .map((o) => o.id);
    const unit = withGroups(hits, active.objects);
    setSelectedIds((cur) =>
      additive ? Array.from(new Set([...cur, ...unit])) : unit,
    );
  }

  // ---- Shape Tool ---------------------------------------------------------------
  // Rectangles, ellipses and polygons are dragged out (Shift: square / circle /
  // 15° steps, Alt: from the centre); the Pen places nodes like the Line
  // Tool's (always closing the shape); Free draws an outline by hand. A new
  // part becomes a shape of its own, or joins the selected shape (add,
  // subtract, intersect, exclude — every part stays editable). Previews are
  // drawn imperatively: a draft node in the active layer for a new shape, or
  // the target shape itself showing the combined result.

  /** Path ids only need to be unique within their shape. */
  const newPartId = () => crypto.randomUUID().slice(0, 13);
  /** The shape a new part joins: the one selected shape of the active layer. */
  const combineTarget: MMShape | null =
    shapeTool.combine !== "new" &&
    selectedObjs.length === 1 &&
    selectedObjs[0].kind === "shape" &&
    selectedLayer?.id === active?.id &&
    !selectedObjs[0].locked
      ? selectedObjs[0]
      : null;
  /** Patches shapes (any fields of MMShape) as one undo step. */
  function patchShapes(ids: string[], patch: (o: MMShape) => Partial<MMShape>) {
    setProject((p) =>
      applyObjectPatches(
        p,
        new Map(
          ids.map((id) => [
            id,
            (cur: MMObject) => (cur.kind === "shape" ? patch(cur) : {}),
          ]),
        ),
      ),
    );
  }
  const roundPrim = (pr: ShapePrim): ShapePrim => ({
    ...pr,
    cx: q5(pr.cx),
    cy: q5(pr.cy),
    w: q5(pr.w),
    h: q5(pr.h),
    rot: Math.round(pr.rot * 100) / 100,
  });
  /** A drawn part: a new shape, or a part of the selected shape. */
  function commitShapePath(nodes: LineNode[], prim?: ShapePrim) {
    if (nodes.length < 3) return;
    const path: ShapePath = {
      id: newPartId(),
      op: "add",
      nodes: nodes.map(roundNode),
      ...(prim ? { prim: roundPrim(prim) } : {}),
    };
    const target = combineTarget;
    if (target && shapeTool.combine !== "new") {
      if (shapePaths(target.parts).length >= SHAPE_LIMITS.maxPaths) {
        setNoticeOk(false);
        setNotice(t("shTooManyParts", { max: SHAPE_LIMITS.maxPaths }));
        return;
      }
      const op = shapeTool.combine;
      patchShapes([target.id], (cur) => ({
        parts: [...cur.parts, { ...path, op }],
      }));
      return;
    }
    const look = freshLook(shapeTool.look),
      box = partsBox([path], W, H);
    addObject({
      id: crypto.randomUUID(),
      kind: "shape",
      parts: [path],
      portals: [],
      frame: { x: q5(box.x), y: q5(box.y), rot: 0, scale: 1 },
      ...look,
      styleId: shapeTool.styleId,
    });
  }
  /** Snaps a point (stage px) to the grid when the grid is on. */
  function snapShapePoint(p: Vec): Vec {
    if (!project.snapToGrid) return p;
    const g = snap({ x: p.x / W, y: p.y / H });
    return { x: g.x * W, y: g.y * H };
  }
  /** Updates a shape's canvas nodes without a React render (its mask too). */
  function previewShapeNode(shape: MMShape) {
    const stage = stageRef.current;
    if (!stage) return;
    const n = findNode(stage, shape.id);
    n?.setAttr("shape", shape);
    if (shape.fill.type === "mask") {
      const layer = project.layers.find((l) =>
        l.objects.some((o) => o.id === shape.id),
      );
      const m = layer && findNode(stage, maskNodeId(layer.id));
      if (m)
        m.setAttr(
          "masks",
          (m.getAttr("masks") as MMShape[]).map((x) =>
            x.id === shape.id ? shape : x,
          ),
        );
      findNode(stage, `${shape.id}:stroke`)?.setAttr("shape", shape);
    }
    n?.getLayer()?.batchDraw();
  }
  /** The live preview of a part being drawn (null: none). */
  function previewShapeDraft(nodes: LineNode[] | null) {
    const { w, h } = viewRef.current;
    const guide = shapeDraftGuideRef.current;
    if (guide) {
      guide.setAttrs({ nodes, W: w, H: h });
      guide.getLayer()?.batchDraw();
    }
    const target = combineTarget;
    if (target && shapeTool.combine !== "new") {
      previewShapeNode(
        nodes
          ? {
              ...target,
              parts: [
                ...target.parts,
                { id: "draft", op: shapeTool.combine, nodes },
              ],
            }
          : target,
      );
      return;
    }
    const node = shapeDraftRef.current;
    if (!node) return;
    node.setAttrs({
      shape: nodes
        ? {
            ...shapeTool.look,
            parts: [{ id: "draft", op: "add", nodes }],
            portals: [],
            frame: { x: 0, y: 0, rot: 0, scale: 1 },
          }
        : null,
      W: w,
      H: h,
    });
    node.getLayer()?.batchDraw();
  }
  /** "120 × 80 px · 3 × 2 cells" while dragging. */
  function shapeDims(widthPx: number, heightPx: number) {
    const mw = (widthPx / W) * project.width,
      mh = (heightPx / H) * project.height;
    let text = `${Math.round(mw)} × ${Math.round(mh)} px`;
    if (project.snapToGrid)
      text += ` · ${(mw / (project.width / project.tileCols)).toFixed(1)} × ${(mh / (project.height / project.tileRows)).toFixed(1)} ${t("shCells")}`;
    return text;
  }
  /** Rectangle / Ellipse / Polygon: drag out a primitive. A click without
   * a drag picks the shape under the pointer (the one new parts join). */
  function startShapeDrag(
    start: StagePoint,
    pointerId: number,
    downOn: string | null,
  ) {
    const kind: ShapePrimKind =
      shapeTool.draw === "polygon"
        ? shapeTool.star
          ? "star"
          : "polygon"
        : shapeTool.draw === "ellipse"
          ? "ellipse"
          : "rect";
    const a = snapShapePoint(start);
    let prim: ShapePrim | null = null,
      moved = false,
      frame = 0;
    flushSync(() => setShapeDrafting(true));
    const draw = () => {
      frame = 0;
      const { w, h } = viewRef.current;
      if (prim) previewShapeDraft(primNodes(prim, w, h));
    };
    trackPointer(
      pointerId,
      (pos, ev) => {
        const b = snapShapePoint(pos);
        if (!moved && Math.hypot(pos.x - start.x, pos.y - start.y) < 4) return;
        moved = true;
        const { w, h } = viewRef.current;
        prim = primFromDrag(
          kind,
          a,
          b,
          {
            constrain: ev.shiftKey,
            // Polygons grow from their centre; Alt switches the others to it.
            fromCenter: kind === "polygon" || kind === "star" || ev.altKey,
            sides: shapeTool.sides,
            inner: shapeTool.inner,
            radius: shapeTool.radius,
          },
          w,
          h,
        );
        showGestureInfo(shapeDims(prim.w * w, prim.h * w));
        frame ||= requestAnimationFrame(draw);
      },
      (commit) => {
        cancelAnimationFrame(frame);
        previewShapeDraft(null);
        setShapeDrafting(false);
        hideGestureInfo();
        if (!moved) {
          // A click: pick the shape under the pointer (or nothing).
          const hit = downOn
            ? active?.objects.find((o) => o.id === downOn && o.kind === "shape")
            : undefined;
          if (hit) selectOnly(hit.id);
          else clearSelection();
          return;
        }
        if (!commit || !prim) return;
        const { w, h } = viewRef.current;
        if (prim.w * w < 2 || prim.h * w < 2) return;
        commitShapePath(primNodes(prim, w, h), prim);
      },
    );
  }
  /** Free: draw an outline by hand; it closes and becomes a few smooth nodes. */
  function startShapeFree(start: StagePoint, pointerId: number) {
    const first = snapShapePoint(start),
      trail: Vec[] = [first];
    let frame = 0;
    flushSync(() => setShapeDrafting(true));
    const draw = () => {
      frame = 0;
      const { w, h } = viewRef.current,
        step = Math.max(1, Math.floor(trail.length / 1500));
      previewShapeDraft(
        trail.length >= 3
          ? trail
              .filter((_, i) => i % step === 0 || i === trail.length - 1)
              .map((p) => ({ x: p.x / w, y: p.y / h }))
          : null,
      );
    };
    trackPointer(
      pointerId,
      (pos) => {
        const last = trail[trail.length - 1];
        if (
          Math.hypot(pos.x - last.x, pos.y - last.y) < 1.5 ||
          trail.length >= MAX_PAINT_POINTS
        )
          return;
        trail.push(pos);
        frame ||= requestAnimationFrame(draw);
      },
      (commit) => {
        cancelAnimationFrame(frame);
        previewShapeDraft(null);
        setShapeDrafting(false);
        if (!commit || trail.length < 3) return;
        const { w, h } = viewRef.current;
        let length = 0;
        for (let i = 1; i < trail.length; i++)
          length += Math.hypot(
            trail[i].x - trail[i - 1].x,
            trail[i].y - trail[i - 1].y,
          );
        if (length < 12) return;
        const nodes = fitTrail(trail, w, h, shapeTool.smoothing, true);
        if (nodes.length >= 3) commitShapePath(nodes);
      },
    );
  }
  function changeShapeTool(next: ShapeToolState) {
    if (next.draw !== shapeTool.draw) {
      cancelDrafts();
      if (next.draw !== "edit") setShapeEdit(null);
      if (next.draw !== "doors") setDoorEdit(null);
      // Edit Nodes and Doors pick up the selected shape.
      const sel = selectedObj?.kind === "shape" ? selectedObj : null;
      if (sel && next.draw === "edit") startShapeEdit(sel);
      if (sel && next.draw === "doors")
        setDoorEdit({ id: sel.id, portal: null });
    }
    setShapeTool(next);
  }

  // ---- Shape editing: nodes, parts, doors ----
  function startShapeEdit(o: MMShape, part?: string) {
    selectOnly(o.id);
    setShapeEdit({
      id: o.id,
      part: part ?? shapePaths(o.parts)[0]?.id ?? null,
      sel: [],
    });
  }
  function toggleShapeEdit(o: MMShape) {
    if (shapeEdit?.id === o.id) setShapeEdit(null);
    else startShapeEdit(o);
  }
  /** Removes the selected nodes of the path being edited (a path keeps 3). */
  function removeShapeNodes() {
    if (!editedShape || !shapeEdit?.part) return;
    const path = findPath(editedShape.parts, shapeEdit.part);
    if (!path) return;
    const drop = new Set(shapeEdit.sel),
      nodes = path.nodes.filter((_, i) => !drop.has(i));
    if (nodes.length < 3) return;
    patchShapes([editedShape.id], (cur) =>
      withNodes(cur, path.id, nodes, W, H),
    );
    setShapeEdit({ ...shapeEdit, sel: [] });
  }
  /** Doors mode: a click on a shape's outline adds a door there; a click
   * inside a shape shows its doors; elsewhere, nothing is picked. */
  function doorsDown(pos: StagePoint) {
    if (!active || active.locked) return;
    const shapes = active.objects.filter(
      (o): o is MMShape => o.kind === "shape" && !o.hidden && !o.locked,
    );
    let best: {
      shape: MMShape;
      hit: NonNullable<ReturnType<typeof nearestPath>>;
    } | null = null;
    for (const sh of [...shapes].reverse()) {
      const hit = nearestPath(sh.parts, pos, W, H);
      if (!hit) continue;
      const reach = Math.max(10, shapeReach(sh, W));
      if (hit.gap <= reach && (!best || hit.gap < best.hit.gap))
        best = { shape: sh, hit };
    }
    if (best) {
      const { shape: sh, hit } = best;
      if (sh.portals.length >= SHAPE_LIMITS.maxPortals) return;
      const portal = {
        id: newPartId(),
        part: hit.path.id,
        seg: hit.seg,
        t: Math.round(hit.t * 1e4) / 1e4,
        width: shapeTool.portalWidth,
      };
      patchShapes([sh.id], (cur) => ({ portals: [...cur.portals, portal] }));
      selectOnly(sh.id);
      setDoorEdit({ id: sh.id, portal: portal.id });
      return;
    }
    // Inside a shape: show its doors.
    const inside = [...shapes]
      .reverse()
      .find((sh) => containsShapePoint(sh, pos));
    if (inside) {
      selectOnly(inside.id);
      setDoorEdit({ id: inside.id, portal: null });
    } else {
      setDoorEdit(null);
      clearSelection();
    }
  }
  function containsShapePoint(sh: MMShape, p: StagePoint) {
    return containsPoint(shapeOutlineOf(sh.parts, W, H, 1), p);
  }
  function removeDoor() {
    if (!doorShape || !doorEdit?.portal) return;
    const id = doorEdit.portal;
    patchShapes([doorShape.id], (cur) => ({
      portals: cur.portals.filter((p) => p.id !== id),
    }));
    setDoorEdit({ ...doorEdit, portal: null });
  }
  /** New ids for every part of a shape (its doors follow), so shapes can be
   * combined without two parts sharing an id. */
  function reidParts(o: Pick<MMShape, "parts" | "portals">) {
    const ids = new Map<string, string>();
    const walk = (parts: ShapePart[]): ShapePart[] =>
      parts.map((p) => {
        const id = newPartId();
        ids.set(p.id, id);
        return isGroup(p) ? { ...p, id, parts: walk(p.parts) } : { ...p, id };
      });
    const parts = walk(o.parts);
    return {
      parts,
      portals: o.portals.map((pt) => ({
        ...pt,
        id: newPartId(),
        part: ids.get(pt.part) ?? pt.part,
      })),
    };
  }
  /** Combines the selected shapes into the lowest one, keeping every part. */
  function combineSelectedShapes(op: ShapeOp) {
    if (!selectedLayer) return;
    const shapes = selectedLayer.objects.filter(
      (o): o is MMShape => o.kind === "shape" && selectedIdSet.has(o.id),
    );
    if (shapes.length < 2) return;
    const [base, ...rest] = shapes;
    const merged = combineParts([base, ...rest.map(reidParts)], op, newPartId);
    if (shapePaths(merged.parts).length > SHAPE_LIMITS.maxPaths) {
      setNoticeOk(false);
      setNotice(t("shTooManyParts", { max: SHAPE_LIMITS.maxPaths }));
      return;
    }
    const gone = new Set(rest.map((o) => o.id)),
      layerId = selectedLayer.id;
    setProject((p) =>
      mapLayer(p, layerId, (l) => ({
        ...l,
        objects: l.objects
          .filter((o) => !gone.has(o.id))
          .map((o) =>
            o.id === base.id && o.kind === "shape"
              ? { ...o, parts: merged.parts, portals: merged.portals }
              : o,
          ),
      })),
    );
    setSelectedIds([base.id]);
  }
  /** Splits a shape's top-level parts into shapes of their own. */
  function releaseShape(o: MMShape) {
    const layer = project.layers.find((l) =>
      l.objects.some((x) => x.id === o.id),
    );
    if (!layer || o.parts.length < 2) return;
    const pieces = releaseParts(o).map((piece, i) =>
      i === 0
        ? { ...o, ...piece }
        : ({ ...o, ...piece, id: crypto.randomUUID() } as MMShape),
    );
    setProject((p) =>
      mapLayer(p, layer.id, (l) => {
        const at = l.objects.findIndex((x) => x.id === o.id);
        if (at < 0) return l;
        const objects = l.objects.slice();
        objects.splice(at, 1, ...pieces);
        return { ...l, objects: objects.slice(0, MAX_OBJECTS_PER_LAYER) };
      }),
    );
    setShapeEdit(null);
    setSelectedIds(pieces.map((x) => x.id));
  }
  function flattenShape(o: MMShape) {
    patchShapes([o.id], (cur) => flattenParts(cur, W, H, newPartId));
    setShapeEdit(null);
  }
  /** A closed line becomes a shape with the same outline and stroke (no fill). */
  function lineToShape(o: MMLine) {
    if (!o.closed) return;
    const fill = { ...shapeTool.look.fill, type: "none" as const },
      path: ShapePath = { id: newPartId(), op: "add", nodes: o.nodes },
      box = partsBox([path], W, H);
    const shape: MMShape = {
      id: o.id,
      kind: "shape",
      ...(o.group ? { group: o.group } : {}),
      ...(o.name ? { name: o.name } : {}),
      parts: [path],
      portals: [],
      frame: { x: q5(box.x), y: q5(box.y), rot: 0, scale: 1 },
      stroke: {
        mode: o.mode,
        color: o.stroke,
        stamp: o.stamp,
        align: "center",
        opacity: 1,
      },
      fill,
      opacity: o.opacity,
      ...(o.blend ? { blend: o.blend } : {}),
    };
    replaceObject(o.id, shape);
  }
  /** Puts another object in an object's place (a patch can't drop fields). */
  function replaceObject(id: string, next: MMObject) {
    setProject((p) => ({
      ...p,
      updatedAt: Date.now(),
      layers: p.layers.map((l) =>
        l.objects.some((x) => x.id === id)
          ? { ...l, objects: l.objects.map((x) => (x.id === id ? next : x)) }
          : l,
      ),
    }));
  }
  /** A one-path shape becomes a closed line with its stroke (the fill goes). */
  function shapeToLine(o: MMShape) {
    const path = o.parts[0];
    if (o.parts.length !== 1 || isGroup(path)) return;
    const line: MMLine = {
      id: o.id,
      kind: "line",
      ...(o.group ? { group: o.group } : {}),
      ...(o.name ? { name: o.name } : {}),
      closed: true,
      nodes: path.nodes,
      mode: o.stroke.mode === "stamp" ? "stamp" : "color",
      stroke: o.stroke.color,
      stamp: o.stroke.stamp,
      opacity: o.opacity * (o.stroke.mode === "none" ? 1 : o.stroke.opacity),
      ...(o.blend ? { blend: o.blend } : {}),
    };
    replaceObject(o.id, line);
  }
  /** Width keys: the selected shapes' stroke, else the next shape's. */
  function scaleShapeStroke(k: number) {
    const scale = (l: ShapeLook): ShapeLook => ({
      ...l,
      stroke:
        l.stroke.mode === "stamp"
          ? {
              ...l.stroke,
              stamp: {
                ...l.stroke.stamp,
                size: clamp(l.stroke.stamp.size * k, 0.0005, 0.2),
              },
            }
          : {
              ...l.stroke,
              color: {
                ...l.stroke.color,
                width: clamp(l.stroke.color.width * k, 0.0002, 0.2),
              },
            },
    });
    if (selectedShapes.length)
      patchShapes(
        selectedShapes.map((o) => o.id),
        (o) => scale(shapeLookOf(o)),
      );
    else setShapeTool((st) => ({ ...st, look: scale(st.look) }));
  }
  /** Double-click closes a Brush / Land polygon draft — but only a *real* double
   * click: Konva fires dblclick for any two quick clicks, even far apart,
   * which would close a shape while the user is still placing corners fast. */
  function finishRegion(e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    const pos = e.target.getStage()?.getPointerPosition(),
      onLast = (pts: Point[] | null) => {
        const last = pts?.[pts.length - 1];
        return (
          !!pos &&
          !!last &&
          Math.hypot(last.x * W - pos.x, last.y * H - pos.y) <=
            REGION_DUPLICATE_PX * 2
        );
      };
    if (
      (tool === "brush" || tool === "land") &&
      polyDraft &&
      polyDraft.length >= 3 &&
      onLast(polyDraft)
    )
      commitPolygon();
    // (The Pen finishes a real double-click itself: its second click lands on
    // the last node. Konva's dblclick also fires for two quick clicks far
    // apart, so it must not end a line.)
  }
  /** Inspector edits for the single selected object. */
  function patchSelected(patch: MMPatch) {
    if (selectedObj) updateObject(selectedObj.id, patch);
  }

  // ---- Text Tool ---------------------------------------------------------------------------
  // Texts are typed on the map (InlineTextEditor) or in the panel; both edit
  // the text itself. A new text is made by its first letter, and the typing
  // that follows joins that same undo step.

  /** Patches texts (any fields of MMText); `coalesce` merges a slider drag or typing into one undo step. */
  function patchTexts(
    ids: string[],
    patch: (o: MMText) => Partial<MMText>,
    coalesce?: string,
  ) {
    setProject(
      (p) =>
        applyObjectPatches(
          p,
          new Map(
            ids.map((id) => [
              id,
              (cur: MMObject) => (cur.kind === "text" ? patch(cur) : {}),
            ]),
          ),
        ),
      coalesce,
    );
  }
  /** Gives the selected texts an importance (null: from their style or size). */
  function rankTexts(rank: NameRank | null) {
    const ids = new Set(selectedIds);
    setProject((p) => ({
      ...p,
      updatedAt: Date.now(),
      layers: p.layers.map((l) =>
        l.objects.some((o) => o.kind === "text" && ids.has(o.id))
          ? {
              ...l,
              objects: l.objects.map((o) => {
                if (o.kind !== "text" || !ids.has(o.id)) return o;
                const next = { ...o };
                if (rank === null) delete next.rank;
                else next.rank = rank;
                return next;
              }),
            }
          : l,
      ),
    }));
  }
  /** Moves overlapping names to free ground nearby, as one undo step. */
  function findRoomForNames() {
    const { moves, left } = arrangeNames(
      project.layers,
      project.height / project.width,
    );
    if (moves.size)
      setProject((p) =>
        applyObjectPatches(
          p,
          new Map(
            [...moves].map(([id, patch]) => [id, () => patch as MMPatch]),
          ),
        ),
      );
    setNoticeOk(!left);
    setNotice(
      !moves.size && !left
        ? t("nmNoOverlap")
        : t(left ? "nmArrangedLeft" : "nmArranged", { n: moves.size, left }),
    );
  }
  /** Starts typing a new text at a point (map fractions). */
  function startTextDraft(at: Point) {
    setSelectedIds([]);
    setPathEdit(null);
    const sample = textTool.sample.trim();
    if (sample) {
      // A starting text: the object exists at once, ready to be retyped.
      const o = makeText(textTool, at.x, at.y, sample);
      addObjectKeyed(o, `text-edit:${o.id}`);
      setTextEdit({ id: o.id, x: at.x, y: at.y, draft: sample });
      return;
    }
    setTextEdit({ id: null, x: at.x, y: at.y, draft: "" });
  }
  /** Types into an existing text, on the map. */
  function editTextInline(id: string) {
    const o = project.layers.flatMap((l) => l.objects).find((x) => x.id === id);
    if (!o || o.kind !== "text" || o.locked) return;
    const layer = project.layers.find((l) => l.objects.includes(o));
    if (!layer || layer.locked) return;
    setActiveLayerId(layer.id);
    setSelectedIds([id]);
    setTextEdit({ id, x: o.x, y: o.y, draft: o.text });
  }
  function typeText(value: string) {
    const cur = textEdit;
    if (!cur) return;
    setTextEdit({ ...cur, draft: value });
    if (cur.id) {
      const id = cur.id;
      if (value.length)
        patchTexts([id], () => ({ text: value }), `text-edit:${id}`);
      return;
    }
    if (!value.trim() || !active || active.locked) return;
    const o = makeText(textTool, cur.x, cur.y, value);
    addObjectKeyed(o, `text-edit:${o.id}`);
    setTextEdit({ ...cur, id: o.id, draft: value });
  }
  /** Ends typing: an emptied text is removed; the typing becomes one undo step. */
  function finishTextEdit() {
    const cur = textEdit;
    if (!cur) return;
    setTextEdit(null);
    if (cur.id && !cur.draft.trim()) removeObjects([cur.id]);
    seal();
  }
  /** Adds an object to the active layer as part of a coalesced change. */
  function addObjectKeyed(o: MMObject, coalesce: string) {
    if (!active || active.locked) return;
    const layerId = active.id;
    setProject(
      (p) =>
        mapLayer(p, layerId, (l) =>
          l.locked || l.objects.length >= MAX_OBJECTS_PER_LAYER
            ? l
            : { ...l, objects: [...l.objects, o] },
        ),
      coalesce,
    );
    setSelectedIds([o.id]);
  }
  /** Moves the selection by (dx, dy) map fractions (arrow keys). */
  function nudgeSelection(dx: number, dy: number) {
    const ids = selectedObjs
      .filter((o) => !o.locked && o.kind !== "paint" && o.kind !== "land")
      .map((o) => o.id);
    if (!ids.length || selectedLayer?.locked) return;
    setProject(
      (p) =>
        applyMoves(
          p,
          new Map(
            ids.map((id) => [id, (cur: MMObject) => shiftPatch(cur, dx, dy)]),
          ),
        ),
      `nudge:${ids.join(",")}`,
    );
  }
  /** Alt + drag: copies of the dragged objects stay behind. */
  function duplicateInPlace(ids: string[]) {
    const idSet = new Set(ids);
    const layer = project.layers.find((l) =>
      l.objects.some((o) => idSet.has(o.id)),
    );
    if (!layer || layer.locked) return;
    const originals = layer.objects.filter((o) => idSet.has(o.id));
    const copies = regroup(
      originals.map((o) => ({ ...o, id: crypto.randomUUID() }) as MMObject),
      originals,
    );
    // The copies go just under the originals, so the dragged ones stay on top.
    setProject((p) =>
      mapLayer(p, layer.id, (l) => {
        const first = l.objects.findIndex((o) => idSet.has(o.id));
        const objects = [...l.objects];
        objects.splice(Math.max(0, first), 0, ...copies);
        return { ...l, objects };
      }),
    );
  }
  /** While a stamp is dragged, the texts following it come along (committed on drop). */
  function moveAttachedTexts(stamp: MMStamp, dxPx: number, dyPx: number) {
    const stage = stageRef.current;
    if (!stage) return;
    for (const l of project.layers)
      for (const o of l.objects) {
        if (
          o.kind !== "text" ||
          o.attach?.to !== stamp.id ||
          selectedIdSet.has(o.id)
        )
          continue;
        const n = findNode(stage, o.id);
        if (n) n.position({ x: o.x * W + dxPx, y: o.y * H + dyPx });
      }
  }
  // A drag or resize can be called off with Escape: the nodes go back.
  const gestureRef = useRef<{
    cancelled: boolean;
    saved: Map<Konva.Node, Konva.NodeConfig>;
  } | null>(null);
  function beginGesture(nodes: Konva.Node[]) {
    const tr = transformerRef.current;
    const all = new Set([...nodes, ...(tr?.nodes() ?? [])]);
    const saved = new Map<Konva.Node, Konva.NodeConfig>();
    for (const n of all)
      saved.set(n, {
        x: n.x(),
        y: n.y(),
        rotation: n.rotation(),
        scaleX: n.scaleX(),
        scaleY: n.scaleY(),
        liveBox: n.getAttr("liveBox"),
      });
    gestureRef.current = { cancelled: false, saved };
  }
  function cancelGesture(): boolean {
    const g = gestureRef.current;
    if (!g || g.cancelled) return false;
    const dragging = [...g.saved.keys()].some((n) => n.isDragging());
    const transforming = transformerRef.current?.isTransforming() ?? false;
    if (!dragging && !transforming) return false;
    g.cancelled = true;
    if (transforming) transformerRef.current?.stopTransform();
    for (const n of g.saved.keys()) if (n.isDragging()) n.stopDrag();
    setGestureInfo(null);
    return true;
  }
  /** After a called-off gesture: puts the node back, and says to keep nothing. */
  function restoreIfCancelled(node: Konva.Node): boolean {
    const g = gestureRef.current;
    if (!g?.cancelled) return false;
    const saved = g.saved.get(node);
    if (saved) node.setAttrs(saved);
    node.getLayer()?.batchDraw();
    queueMicrotask(() => {
      if (gestureRef.current === g) gestureRef.current = null;
    });
    return true;
  }
  const gestureFrame = useRef(0);
  function showGestureInfo(text: string) {
    const stage = stageRef.current,
      pos = stage?.getPointerPosition();
    if (!pos) return;
    cancelAnimationFrame(gestureFrame.current);
    gestureFrame.current = requestAnimationFrame(() =>
      setGestureInfo({ x: pos.x, y: pos.y, text }),
    );
  }
  /** Hides the value by the pointer (and drops one still on its way). */
  function hideGestureInfo() {
    cancelAnimationFrame(gestureFrame.current);
    setGestureInfo(null);
  }
  /** Every font the visible texts use, loaded (before a print or an export). */
  async function ensureTextFonts() {
    const texts = project.layers
      .filter((l) => l.visible)
      .flatMap((l) =>
        l.objects.filter((o): o is MMText => o.kind === "text" && !o.hidden),
      );
    if (!texts.length) return;
    await loadHarfBuzz();
    // Two rounds: fonts that turn out to lack a letter bring in their fallbacks.
    for (let round = 0; round < 3; round++) {
      const files = new Set<string>(),
        web = new Map<string, string>();
      for (const o of texts) {
        const need = neededFiles(o.text, o);
        need.files.forEach((f) => files.add(f));
        need.web.forEach((w) => web.set(w, (web.get(w) ?? "") + o.text));
      }
      await Promise.all([
        ...[...files].map((f) => loadFile(f)),
        ...[...web].map(([id, sample]) => loadWebFont(id, sample)),
      ]);
      const pending = texts.some(
        (o) =>
          !shapeText(o.text, o, o.boxWidth ? o.boxWidth / o.size : null).ready,
      );
      if (!pending) break;
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  // ---- Handing the finished map off to the print pipeline ----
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
  async function renderMapCanvas(
    stage: Konva.Stage,
    scale = 1,
  ): Promise<HTMLCanvasElement> {
    const parts = await renderMapParts(stage, scale, () => false);
    return (parts[0] as Extract<MapPart, { kind: "raster" }>).canvas;
  }
  /** The map in parts, bottom to top, for vector exports: pictures of
   *  everything else, split wherever a `vector` text sits between them, and
   *  those texts (see export/vectorExport). With no vector texts, one picture. */
  async function renderMapParts(
    stage: Konva.Stage,
    scale: number,
    vector: (o: MMText) => boolean,
  ): Promise<MapPart[]> {
    // The project's own pixel size × scale (W/H are rounded display sizes).
    // Land, paint and stamps are re-rendered at that size, never upscaled.
    const outW = Math.max(1, Math.round(project.width * scale)),
      outH = Math.max(1, Math.round(project.height * scale)),
      ratio = outW / W;
    // Texts are vector outlines, drawn afresh at the output size — once their fonts are in.
    await ensureTextFonts();
    // Uploaded textures this map uses, all here (not their stand-ins).
    await ensureTextures(textureUse.used);
    await texturesSettled();
    // …and every stamp's picture.
    await stampsDrawn(project.layers);
    // Full-resolution land layers first (async), then the synchronous capture.
    const landImages = new Map<string, HTMLCanvasElement | null>();
    for (const layer of project.layers) {
      const land = layer.visible ? landByLayer.get(layer.id) : undefined;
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
          wrap: !!project.seamless,
        },
        outW,
        outH,
      );
      landImages.set(layer.id, img?.image ?? null);
    }
    const chrome = [
      gridGroupRef.current,
      overlayLayerRef.current,
      uiLayerRef.current,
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
    // Names: every rank, whatever the zoom, without those that overlap.
    const overlapped = namesInFull(stage, swap);
    // Not-yet-merged land edits: the full-res images already contain them.
    for (const n of stage.find(
      (x: Konva.Node) => x.name() === LAND_PENDING_NAME,
    ))
      swap(n, { visible: false });
    // Stamps: their art redrawn at print size (pictures at their own size, once more than that is asked).
    for (const layer of project.layers) {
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
    for (const layer of project.layers) {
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
            width: W,
            height: H,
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
        ctx.globalCompositeOperation = layerBlendOf(layer);
        ctx.drawImage(
          layer.toCanvas({
            x: 0,
            y: 0,
            width: W,
            height: H,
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
          layer === overlayLayerRef.current ||
          layer === uiLayerRef.current
        )
          continue;
        let mapLayer: MMLayer | undefined;
        for (const [id, n] of konvaLayersRef.current)
          if (n === layer) mapLayer = project.layers.find((l) => l.id === id);
        const objects =
          mapLayer?.objects.filter((o) => !o.hidden && !overlapped.has(o.id)) ??
          [];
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
  /** Shows the names a finished map has, through `set`: all but those that
   *  overlap a more important one (returned). */
  function namesInFull(
    stage: Konva.Stage,
    set: (node: Konva.Node, attrs: Konva.NodeConfig) => void,
  ) {
    // Worked out again: a capture has just loaded the last fonts.
    const over = names.avoid
      ? overlappedNames(project.layers, project.height / project.width)
      : NO_NAMES;
    if (names.avoid || names.byZoom)
      for (const l of project.layers)
        for (const o of l.objects) {
          const node =
            o.kind === "text" && !o.hidden ? findNode(stage, o.id) : null;
          if (node) set(node, { visible: !over.has(o.id) });
        }
    return over;
  }
  /** A small preview of the map for the gallery (editor chrome hidden). */
  async function captureThumbnail(): Promise<Blob | null> {
    const canvas = await captureMapCanvas(480);
    if (!canvas) return null;
    return new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
  }
  /** Scrolls the view so a map point (fractions of the map) is in the
   *  middle, and marks it for a moment (picked on the globe). */
  function jumpToMapPoint(x: number, y: number) {
    const el = containerRef.current,
      box = stageBoxRef.current;
    if (!el || !box) return;
    const r = box.getBoundingClientRect(),
      v = el.getBoundingClientRect();
    el.scrollTo({
      left:
        el.scrollLeft + r.left + x * r.width - (v.left + el.clientWidth / 2),
      top: el.scrollTop + r.top + y * r.height - (v.top + el.clientHeight / 2),
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
    setGlobePing({ x, y, at: Date.now() });
  }
  /** Selects a text the globe would split or squeeze, and shows it. */
  function focusGlobeIssue(id: string) {
    const issue = globeIssues.find((i) => i.id === id);
    if (!issue) return;
    if (tool !== "select") selectTool("select");
    selectOnly(id);
    // After the side panels have changed for the new tool and selection
    // (they resize the view, and with it the map).
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        jumpToMapPoint(
          (issue.box.x0 + issue.box.x1) / 2,
          (issue.box.y0 + issue.box.y1) / 2,
        ),
      ),
    );
  }
  /** The map as drawn on screen, at most `maxWidth` wide (never upscaled),
   *  without the editor's chrome: the gallery preview and the live globe. */
  async function captureMapCanvas(
    maxWidth: number,
  ): Promise<HTMLCanvasElement | null> {
    const stage = stageRef.current;
    if (!stage || W <= 0) return null;
    await ensureTextFonts();
    // Offline, a preview without some stamps is still a preview.
    await stampsDrawn(project.layers).catch(() => {});
    const chrome = [
      gridGroupRef.current,
      overlayLayerRef.current,
      uiLayerRef.current,
    ].filter((n): n is Konva.Group | Konva.Layer => !!n);
    const wasVisible = chrome.map((n) => n.visible());
    chrome.forEach((n) => n.visible(false));
    // GPU land layers show only what's on screen: the whole layer, small.
    const k = Math.min(project.width / W, maxWidth / W),
      restore: (() => void)[] = [];
    namesInFull(stage, (node, attrs) => {
      const was = node.visible();
      node.setAttrs(attrs);
      restore.push(() => node.visible(was));
    });
    for (const layer of project.layers) {
      if (!layer.visible || layer.role !== "land") continue;
      const node = findNode(stage, landImageId(layer.id)) as Konva.Image | null,
        snap = node
          ? snapshotGpuLand(
              layer.id,
              Math.max(1, Math.round(W * k)),
              Math.max(1, Math.round(H * k)),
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
        width: W,
        height: H,
        visible: !!snap,
      });
      restore.push(() => node.setAttrs(keep));
    }
    let canvas: HTMLCanvasElement;
    try {
      canvas = stage.toCanvas({
        x: 0,
        y: 0,
        width: W,
        height: H,
        pixelRatio: k,
      });
    } finally {
      chrome.forEach((n, i) => n.visible(wasVisible[i]));
      restore.forEach((f) => f());
    }
    return canvas;
  }
  async function handlePrint() {
    const stage = stageRef.current;
    if (!stage || printing) return;
    setPrinting(true);
    setNotice(null);
    try {
      // Every signed-in export (cloud map or not) is recorded with the plan's
      // license; the server refuses sizes above what the plan exports.
      if (user) {
        try {
          await maps.recordExport(
            cloud?.id ?? null,
            project.width,
            project.height,
          );
        } catch (e) {
          if (e instanceof ApiError && e.code === "plan_limit_reached") {
            setNoticeOk(false);
            setNotice(t("mmExportLimit", { px: e.body.max, w: project.width }));
            return;
          }
          // Offline or a hiccup: printing doesn't wait on the record.
        }
      }
      // Let the button show its busy state before the (heavy) full-res render.
      await new Promise((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve, 0)),
      );
      const canvas = await renderMapCanvas(stage);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) return;
      await saveHandoff({
        document: {
          ...DEFAULT_DOCUMENT,
          name: project.name || "My map",
          // The gores the editor's globe guides showed, cut the same way.
          globe: {
            ...DEFAULT_DOCUMENT.globe,
            gores: globe.gores,
            offset: globe.offset,
            fit: globe.fit,
          },
        },
        source: blob,
        filename: fileName(project.name || "map", "png"),
        // Where it came from: the print studio names it, offers the way back
        // to the editor, and fills the globe around it with the map's sea.
        origin: {
          kind: "editor",
          name: project.name || "",
          mapId: cloud?.id ?? null,
          background: project.background,
          // Designed as a globe (its settings or guides used): it opens on
          // the globe, whatever its shape.
          globe: !!project.globe || globeActive,
        },
      });
      router.push("/print?handoff=1");
    } catch (e) {
      if (!isStampsOffline(e)) throw e;
      setNoticeOk(false);
      setNotice(t("exStampsOffline"));
    } finally {
      setPrinting(false);
    }
  }

  /** "Save as image": renders at the chosen size and downloads it. */
  async function exportImage(
    format: ImageFormat,
    size: ExportSize,
    quality: number,
    textMode: TextExportMode = "outlines",
    embedFonts = true,
  ) {
    const stage = stageRef.current;
    if (!stage) throw new Error("noStage");
    // Every signed-in export (cloud map or not) is recorded with the plan's
    // license, and the server refuses sizes above the plan. Guests are held
    // to the guest size here in the browser.
    if (user) {
      try {
        await maps.recordExport(cloud?.id ?? null, size.width, size.height);
      } catch (e) {
        if (e instanceof ApiError && e.code === "plan_limit_reached") {
          setExportLimit(
            typeof e.body.max === "number" ? e.body.max : exportMaxPx,
          );
          return;
        }
      }
    }
    await new Promise((resolve) =>
      requestAnimationFrame(() => setTimeout(resolve, 0)),
    );
    const title = project.name || "Map";
    if (format === "svg" || format === "pdf") {
      // Texts as vectors (sharp at any size), the rest as pictures between them.
      await ensureTextFonts();
      // East Asian letters drawn by the browser: their outlines, from the same web fonts.
      await prepareTextExport(
        project.layers
          .filter((l) => l.visible)
          .flatMap((l) =>
            l.objects.filter(
              (o): o is MMText => o.kind === "text" && !o.hidden,
            ),
          ),
        size.height / size.width,
      ).catch(() => {});
      const parts = await renderMapParts(stage, size.scale, (o) =>
        isVectorText(o, size.height / size.width),
      );
      try {
        const blob =
          format === "svg"
            ? await encodeSvg(parts, size.width, size.height, {
                title,
                mode: textMode,
                embedFonts,
              })
            : await encodeVectorPdf(parts, size.width, size.height, {
                title,
                dpi: 300,
              });
        downloadBlob(
          blob,
          fileName(
            project.name || "map",
            IMAGE_FORMATS.find((f) => f.id === format)!.ext,
          ),
        );
        setNoticeOk(true);
        setNotice(t("exSaved", { w: size.width, h: size.height }));
      } finally {
        for (const p of parts)
          if (p.kind === "raster") p.canvas.width = p.canvas.height = 0;
      }
      return;
    }
    const canvas = await renderMapCanvas(stage, size.scale);
    try {
      const blob = await encodeMapImage(canvas, format, {
        quality,
        dpi: 300,
        title,
      });
      downloadBlob(
        blob,
        fileName(
          project.name || "map",
          IMAGE_FORMATS.find((f) => f.id === format)!.ext,
        ),
      );
      setNoticeOk(true);
      setNotice(t("exSaved", { w: size.width, h: size.height }));
    } finally {
      canvas.width = canvas.height = 0;
    }
  }

  /** Opens the active land layer's coast settings (Layers tab). */
  function showCoastPanel() {
    setPanelTab("layers");
    requestAnimationFrame(() =>
      coastPanelRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      }),
    );
  }

  // ---- Derived: the searchable, cross-layer Objects panel list ----
  const searchLower = objectSearch.trim().toLowerCase();
  /** Human-readable name of an object, for the Objects panel and search. */
  function objectLabel(o: MMObject) {
    switch (o.kind) {
      case "text":
        return textTitle(o) || t("mmToolText");
      case "stamp": {
        const set = setOfAsset(o.asset);
        return set ? setLabel(t, set) : t("mmToolStamp");
      }
      case "shape": {
        if (o.name) return o.name;
        const style = o.styleId
          ? (builtinShapeStyles().find((x) => x.id === o.styleId) ??
            shapeLibraryStyles.find((x) => x.id === o.styleId))
          : undefined;
        if (style) return style.name ?? t(style.labelKey ?? "mmToolShape");
        return t(o.fill.type === "mask" ? "shMaskObject" : "mmToolShape");
      }
      case "line": {
        if (o.name) return o.name;
        const style = o.styleId
          ? (builtinLineStyles().find((x) => x.id === o.styleId) ??
            libraryStyles.find((x) => x.id === o.styleId))
          : undefined;
        if (style) return style.name ?? t(style.labelKey ?? "mmToolLine");
        const set = o.mode === "stamp" ? lineSet(o.stamp.set) : undefined;
        return set ? lineSetLabel(t, set) : t("mmToolLine");
      }
      case "paint": {
        const mode = t(
          PAINT_MODES.find((m) => m.key === o.mode)?.labelKey ?? "mmToolBrush",
        );
        if (o.erase) return `${t("mmEraser")} · ${mode}`;
        return `${mode} · ${o.source.type === "texture" ? textureLabel(o.source.texture, t) : t("mmSourceColor")}`;
      }
      case "land":
        return `${t(o.erase ? "mmLandRemove" : "mmLandAdd")} · ${t(LAND_MODES.find((m) => m.key === o.mode)?.labelKey ?? "mmToolLand")}`;
      default:
        return t("mmToolBrush");
    }
  }
  const objectRows = useMemo(
    () =>
      project.layers
        .flatMap((layer) => layer.objects.map((o) => ({ layer, o })))
        .filter(
          ({ o }) =>
            !searchLower || objectLabel(o).toLowerCase().includes(searchLower),
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      project.layers,
      searchLower,
      i18n.language,
      libraryStyles,
      shapeLibraryStyles,
    ],
  );

  /** How the live preview composites into its layer (see previewRaster). */
  const previewLook: { opacity: number; op: GlobalCompositeOperation } =
    tool === "land"
      ? { opacity: 1, op: landTool.erase ? "destination-out" : "source-over" }
      : {
          opacity: brushState.opacity,
          // On land, the texture eraser paints the base texture back.
          op:
            brushState.erase && active?.role === "land"
              ? "source-over"
              : paintCompositeOp(brushState),
        };

  // ---- Line panel: the tool's settings, or the selected lines ----
  const lineEditing =
    selectedLines.length > 0 &&
    selectedLines.length === selectedObjs.length &&
    (tool === "select" || (tool === "line" && lineTool.draw === "edit"))
      ? {
          count: selectedLines.length,
          look: lineLookOf(selectedLines[0]),
          styleId: selectedLines[0].styleId ?? null,
        }
      : null;
  const lineBase = lineBaseLook(
    lineEditing ? lineEditing.styleId : lineTool.styleId,
    libraryStyles,
  );
  const singleLine =
    selectedLines.length === 1 && selectedObjs.length === 1
      ? selectedLines[0]
      : null;
  const lineActions = singleLine
    ? {
        name: singleLine.name ?? "",
        closed: singleLine.closed,
        canClose: singleLine.closed || singleLine.nodes.length >= 3,
        editingNodes: nodeEdit?.id === singleLine.id,
        onRename: (name: string) =>
          patchLines([singleLine.id], () => ({ name: name || undefined })),
        onToggleClosed: () =>
          patchLines([singleLine.id], (o) => ({
            closed: !o.closed && o.nodes.length >= 3,
          })),
        onReverse: () =>
          patchLines([singleLine.id], (o) => ({
            nodes: reverseNodes(o.nodes),
          })),
        onEditNodes: () => toggleNodeEdit(singleLine.id),
      }
    : null;
  /** A new look for the selected lines (and the style it came from, when one was applied). */
  function editSelectedLines(look: LineLook, styleId?: string | null) {
    patchLines(
      selectedLines.map((o) => o.id),
      () => ({
        ...look,
        blend: look.blend,
        ...(styleId !== undefined ? { styleId } : {}),
      }),
    );
  }
  /** Uses a line-art set: for the selected lines, or the next line. */
  function applyLineSet(id: string | null) {
    const set = id ? lineSet(id) : undefined;
    if (!set) return;
    if (lineEditing) editSelectedLines(withSet(lineEditing.look, set));
    else
      setLineTool((st) => ({
        ...st,
        look: withSet(st.look, set),
        styleId: null,
      }));
  }
  /** The live preview node's base look (stable, so React never resets the
   * nodes it is given imperatively). */
  const lineDraftBase = useMemo(
    () => ({ ...lineTool.look, nodes: [] as LineNode[], closed: false }),
    [lineTool.look],
  );
  // ---- Text panel: the tool's look, or the selected texts ----
  const describeTextError = useCallback(
    (e: unknown) =>
      e instanceof ApiError && e.code === "plan_limit_reached"
        ? t("txStyleLimit", { max: e.body.max })
        : errorMessage(t, e),
    [t],
  );
  const textLib = useTextLibrary(user, describeTextError);
  const textLibraryStyles = useMemo(
    () => [...textLib.own, ...textLib.official],
    [textLib.own, textLib.official],
  );
  const selectedTexts = selectedObjs.filter(
    (o): o is MMText => o.kind === "text",
  );
  const textEditing =
    selectedTexts.length > 0 &&
    selectedTexts.length === selectedObjs.length &&
    (tool === "select" || tool === "text")
      ? {
          count: selectedTexts.length,
          look: lookOfText(selectedTexts[0]),
          styleId: selectedTexts[0].styleId ?? null,
          single: selectedTexts.length === 1 ? selectedTexts[0] : null,
        }
      : null;
  const textBase = baseTextLook(
    textEditing ? textEditing.styleId : textTool.styleId,
    textLibraryStyles,
  );
  const singleText = textEditing?.single ?? null;
  const textShaped = singleText
    ? shapeText(
        singleText.text,
        singleText,
        singleText.boxWidth ? singleText.boxWidth / singleText.size : null,
      )
    : tool === "text"
      ? shapeText(textTool.sample || t("txSampleText"), textTool.look)
      : null;
  /** Colours already on the map (for the colour fields). */
  const mapColors = useMemo(() => {
    const seen = new Set<string>([project.background.toLowerCase()]);
    for (const l of project.layers) {
      if (l.coast)
        [l.coast.outlineColor, l.coast.shoreColor, l.coast.waveColor].forEach(
          (c) => seen.add(c.toLowerCase()),
        );
      for (const o of l.objects) {
        if (seen.size >= 14) break;
        if (o.kind === "text") seen.add(o.fill.toLowerCase());
        else if (o.kind === "stamp") seen.add(o.ink.toLowerCase());
        else if (o.kind === "line")
          seen.add(
            (o.mode === "color" ? o.stroke.color : o.stamp.ink).toLowerCase(),
          );
      }
    }
    return [...seen].filter((c) => /^#[0-9a-f]{6}$/.test(c)).slice(0, 12);
  }, [project.layers, project.background]);
  /** A look change for the selected texts (a text switched to "path" gets a gentle curve to follow). */
  function editSelectedTexts(
    change: (look: TextLook) => TextLook,
    key: string,
    styleId?: string | null,
  ) {
    const ids = selectedTexts.map((o) => o.id),
      aspect = project.height / project.width;
    patchTexts(
      ids,
      (cur) => {
        const next = change(lookOfText(cur));
        const out: Partial<MMText> = {
          ...next,
          blend: next.blend && next.blend !== "normal" ? next.blend : undefined,
          ...(styleId !== undefined ? { styleId } : {}),
        };
        if (next.curveMode === "path" && !cur.path) {
          const shaped = shapeText(cur.text, cur, null);
          const nodes = defaultTextPath(
            cur,
            shaped.ready ? shaped.width : cur.text.length * 0.55,
            aspect,
          );
          const mid = pathMiddle(nodes);
          Object.assign(out, {
            path: { ...DEFAULT_TEXT_PATH, nodes },
            x: mid.x,
            y: mid.y,
            rotation: 0,
          });
        }
        return out;
      },
      `text-look:${key}:${ids.join(",")}`,
    );
    if (
      selectedTexts[0] &&
      change(lookOfText(selectedTexts[0])).curveMode !== "path"
    )
      setPathEdit(null);
  }
  function editSingleText(patch: Partial<MMText>, key: string) {
    if (!singleText) return;
    const extra: Partial<MMText> = patch.path
      ? pathMiddle(patch.path.nodes)
      : {};
    patchTexts(
      [singleText.id],
      () => ({ ...patch, ...extra }),
      `text-own:${key}:${singleText.id}`,
    );
  }
  const attachedStamp = singleText?.attach
    ? project.layers
        .flatMap((l) => l.objects)
        .find((o) => o.id === singleText.attach!.to)
    : undefined;
  /** Texts elsewhere made with the selection's style ("Text Style Sync"). */
  const sameStyle = useMemo(() => {
    const sid = textEditing?.styleId;
    if (!sid) return [];
    const sel = new Set(selectedIds);
    return project.layers.flatMap((l) =>
      l.objects.filter(
        (o): o is MMText =>
          o.kind === "text" &&
          o.styleId === sid &&
          !sel.has(o.id) &&
          !l.locked &&
          !o.locked,
      ),
    );
  }, [project.layers, textEditing?.styleId, selectedIds]);
  function syncStyle() {
    if (!textEditing) return;
    const look = textEditing.look;
    patchTexts(
      sameStyle.map((o) => o.id),
      (cur) => ({
        ...look,
        blend: look.blend && look.blend !== "normal" ? look.blend : undefined,
        curveMode:
          cur.curveMode === "path"
            ? "path"
            : look.curveMode === "path"
              ? cur.curveMode
              : look.curveMode,
      }),
    );
  }
  /** Copy Style / Paste Style (texts): kept per browser, so it works across maps. */
  function copyTextStyle(o: MMText) {
    try {
      localStorage.setItem(
        "mapmaker-text-style",
        JSON.stringify(lookOfText(o)),
      );
    } catch {}
    setNoticeOk(true);
    setNotice(t("txStyleCopied"));
  }
  function pasteTextStyle(ids: string[]) {
    let look: TextLook | null = null;
    try {
      const v = JSON.parse(
        localStorage.getItem("mapmaker-text-style") ?? "null",
      );
      if (validTextLook(v)) look = v as TextLook;
    } catch {}
    if (!look) return;
    const l = look;
    patchTexts(ids, (cur) => ({
      ...l,
      blend: l.blend && l.blend !== "normal" ? l.blend : undefined,
      styleId: null,
      curveMode:
        cur.curveMode === "path"
          ? "path"
          : l.curveMode === "path"
            ? cur.curveMode
            : l.curveMode,
    }));
  }
  const textActions = singleText
    ? {
        sameStyleCount: sameStyle.length,
        onSyncStyle: syncStyle,
        onUseForNew: () =>
          setTextTool((st) => ({
            ...st,
            look: lookOfText(singleText),
            styleId: singleText.styleId ?? null,
          })),
        onEditInline: () => editTextInline(singleText.id),
        onEditPath: () =>
          setPathEdit((cur) =>
            cur?.id === singleText.id ? null : { id: singleText.id, sel: [] },
          ),
        editingPath: pathEdit?.id === singleText.id,
        onPickStamp: () => {
          setAttachPick((cur) => (cur ? null : singleText.id));
          setNoticeOk(true);
          setNotice(t("txAttachPickNotice"));
        },
        pickingStamp: attachPick === singleText.id,
        onDetach: () => patchTexts([singleText.id], () => ({ attach: null })),
        attachedTo: attachedStamp ? objectLabel(attachedStamp) : null,
        rank: selectedTexts.every((o) => o.rank === selectedTexts[0].rank)
          ? (selectedTexts[0].rank ?? null)
          : undefined,
        autoRank: autoRank(selectedTexts[0]),
        onRank: rankTexts,
      }
    : textEditing
      ? {
          sameStyleCount: sameStyle.length,
          onSyncStyle: syncStyle,
          onUseForNew: () =>
            setTextTool((st) => ({
              ...st,
              look: textEditing.look,
              styleId: textEditing.styleId,
            })),
          onEditInline: () => {},
          onEditPath: () => {},
          editingPath: false,
          onPickStamp: () => {},
          pickingStamp: false,
          onDetach: () => {},
          attachedTo: null,
          rank: selectedTexts.every((o) => o.rank === selectedTexts[0].rank)
            ? (selectedTexts[0].rank ?? null)
            : undefined,
          autoRank: autoRank(selectedTexts[0]),
          onRank: rankTexts,
        }
      : null;
  /** The text whose path is being reshaped (it must stay selected). */
  const pathText = pathEdit
    ? (selectedTexts.find(
        (o) => o.id === pathEdit.id && o.path && o.curveMode === "path",
      ) ?? null)
    : null;
  /** A selected line can carry a name along it. */
  function addTextAlongLine(line: MMLine) {
    const o = textAlongLine(
      line,
      textTool.look,
      t("txAlongLineText"),
      textTool.styleId,
    );
    const layer = project.layers.find((l) =>
      l.objects.some((x) => x.id === line.id),
    );
    if (!layer || layer.locked) return;
    setProject((p) =>
      mapLayer(p, layer.id, (l) => {
        const i = l.objects.findIndex((x) => x.id === line.id);
        const objects = [...l.objects];
        objects.splice(i + 1, 0, o);
        return { ...l, objects };
      }),
    );
    setActiveLayerId(layer.id);
    setTool("text");
    setSelectedIds([o.id]);
    setTextEdit({ id: o.id, x: o.x, y: o.y, draft: o.text });
  }
  /** Exactly one text and one stamp selected: the text can follow the stamp. */
  const attachPair =
    selectedObjs.length === 2 &&
    selectedObjs.some((o) => o.kind === "text") &&
    selectedObjs.some((o) => o.kind === "stamp")
      ? {
          text: selectedObjs.find((o) => o.kind === "text") as MMText,
          stamp: selectedObjs.find((o) => o.kind === "stamp") as MMStamp,
        }
      : null;

  // ---- Shape panel: the tool's settings, or the selected shapes ----
  const shapeEditing =
    selectedShapes.length > 0 &&
    selectedShapes.length === selectedObjs.length &&
    (tool === "select" ||
      (tool === "shape" &&
        (shapeTool.draw === "edit" || shapeTool.draw === "doors")))
      ? {
          count: selectedShapes.length,
          look: shapeLookOf(selectedShapes[0]),
          styleId: selectedShapes[0].styleId ?? null,
        }
      : null;
  const shapeBase = baseShapeLook(
    shapeEditing ? shapeEditing.styleId : shapeTool.styleId,
    shapeLibraryStyles,
  );
  const singleShape =
    shapeEditing && selectedShapes.length === 1 ? selectedShapes[0] : null;
  const shapeActions = singleShape
    ? (() => {
        const o = singleShape,
          rows: PartRow[] = [];
        const walk = (list: ShapePart[], d: number) =>
          list.forEach((p, i) => {
            rows.push({
              id: p.id,
              depth: d,
              op: p.op,
              base: i === 0,
              kind: isGroup(p) ? "group" : (p.prim?.kind ?? "path"),
              nodes: isGroup(p) ? 0 : p.nodes.length,
            });
            if (isGroup(p)) walk(p.parts, d + 1);
          });
        walk(o.parts, 0);
        const all = shapePaths(o.parts),
          picked =
            shapeEdit?.id === o.id && shapeEdit.part
              ? findPath(o.parts, shapeEdit.part)
              : all.length === 1
                ? all[0]
                : null,
          ol = shapeOutlineOf(o.parts, W, H, 1),
          m = measureOutline(ol),
          k = project.width / W,
          door =
            doorEdit?.id === o.id && doorEdit.portal
              ? o.portals.find((p) => p.id === doorEdit.portal)
              : undefined;
        return {
          name: o.name ?? "",
          onRename: (name: string) =>
            patchShapes([o.id], () => ({ name: name || undefined })),
          parts: rows,
          selectedPart: shapeEdit?.id === o.id ? shapeEdit.part : null,
          onSelectPart: (id: string | null) => {
            if (!id) setShapeEdit(null);
            else startShapeEdit(o, id);
          },
          onPartOp: (id: string, op: ShapeOp) =>
            patchShapes([o.id], (cur) => {
              const at = locatePart(cur.parts, id);
              return at
                ? { parts: replacePart(cur.parts, id, { ...at.part, op }) }
                : {};
            }),
          onPartMove: (id: string, by: -1 | 1) =>
            patchShapes([o.id], (cur) => ({
              parts: movePart(cur.parts, id, by),
            })),
          onPartRemove: (id: string) => {
            patchShapes([o.id], (cur) => {
              const parts = replacePart(cur.parts, id, null);
              if (!parts.length) return {};
              const keep = new Set(shapePaths(parts).map((p) => p.id));
              // The new first part is the base: it is added.
              parts[0] = { ...parts[0], op: "add" };
              return {
                parts,
                portals: cur.portals.filter((p) => keep.has(p.part)),
              };
            });
            setShapeEdit(null);
          },
          prim: picked?.prim ? { pathId: picked.id, prim: picked.prim } : null,
          onPrim: (pathId: string, prim: ShapePrim) =>
            patchShapes([o.id], (cur) =>
              withPrim(cur, pathId, roundPrim(prim), W, H, roundNode),
            ),
          measure: { area: m.area * k * k, perimeter: m.perimeter * k },
          doors: o.portals.length,
          onClearDoors: () => patchShapes([o.id], () => ({ portals: [] })),
          editingNodes: shapeEdit?.id === o.id,
          onEditNodes: () => toggleShapeEdit(o),
          onFlatten: () => flattenShape(o),
          onRelease: () => releaseShape(o),
          canRelease: o.parts.length > 1,
          door: door
            ? {
                width: door.width,
                onWidth: (wd: number) =>
                  patchShapes([o.id], (cur) => ({
                    portals: cur.portals.map((p) =>
                      p.id === door.id ? { ...p, width: wd } : p,
                    ),
                  })),
                onRemove: removeDoor,
              }
            : null,
        };
      })()
    : null;
  /** A new look for the selected shapes (and the style it came from, when one was applied). */
  function editSelectedShapes(look: ShapeLook, styleId?: string | null) {
    patchShapes(
      selectedShapes.map((o) => o.id),
      () => ({
        ...look,
        blend: look.blend,
        ...(styleId !== undefined ? { styleId } : {}),
      }),
    );
  }

  const floatingPanel =
    (stampEditing && tool !== "stamp") ||
    (lineEditing && tool !== "line") ||
    (shapeEditing && tool !== "shape") ||
    (textEditing && tool !== "text");
  const blendOp = (b?: string): GlobalCompositeOperation =>
    b && b !== "normal" ? (b as GlobalCompositeOperation) : "source-over";

  // ---- Render ----
  return (
    <TextureUsageContext.Provider value={textureUse}>
      <StampUsageContext.Provider value={stampUse}>
        <div className="mm-shell">
          <header className="mm-appbar">
            <Link href="/" className="mm-back" title={t("mmBackHome")}>
              <Glyph name="chevronLeft" />
            </Link>
            <button
              className="mm-back"
              title={t("mmMyMaps")}
              onClick={() => router.push("/maps")}
            >
              <Glyph name="folder" size={16} />
            </button>
            <button
              className="mm-back"
              title={t("mmExportMap")}
              onClick={() => exportProjectToFile(doc)}
            >
              <Glyph name="download" size={16} />
            </button>
            <button
              className="mm-back"
              title={t("exSaveTitle")}
              onClick={() => setExportOpen(true)}
            >
              <Glyph name="image" size={16} />
            </button>
            {user && cloud && (
              <button
                className="mm-back"
                title={t("mmRevTitle")}
                onClick={() => setRevisionsOpen(true)}
              >
                <Glyph name="history" size={16} />
              </button>
            )}
            <button
              data-tour="globe"
              className={`mm-back${globeView.panel ? " active" : ""}`}
              title={`${t("glTitle")} (${shortcutLabel("view.globe", keys)})`}
              aria-pressed={globeView.panel}
              onClick={() => setGlobeView({ panel: !globeView.panel })}
            >
              <Glyph name="globe" size={16} />
            </button>
            <input
              className="mm-title-input"
              value={project.name}
              maxLength={80}
              placeholder={t("mmUntitledMap")}
              onChange={(e) =>
                setProject((p) => ({
                  ...p,
                  name: e.target.value,
                  updatedAt: Date.now(),
                }))
              }
            />
            <button
              className="mm-back"
              title={t("undo")}
              disabled={!canUndo}
              onClick={undo}
            >
              <Glyph name="undo" size={16} />
            </button>
            <button
              className="mm-back"
              title={t("redo")}
              disabled={!canRedo}
              onClick={redo}
            >
              <Glyph name="redo" size={16} />
            </button>
            <div className="mm-edit-menu-wrap" ref={editMenuRef}>
              <button
                data-tour="help"
                className="mm-back"
                title={t("mmEditMenu")}
                onClick={() => setShowEditMenu((v) => !v)}
              >
                <Glyph name="keyboard" size={16} />
              </button>
              {showEditMenu && (
                <div className="mm-edit-menu">
                  <div className="mm-menu-heading">{t("mmMenuTools")}</div>
                  {TOOLS.map((tl) => (
                    <MenuRow
                      key={tl.key}
                      label={t(tl.labelKey)}
                      shortcut={shortcutLabels(
                        `tool.${tl.key}` as ShortcutId,
                        keys,
                      )}
                      onClick={() => {
                        selectTool(tl.key);
                        setShowEditMenu(false);
                      }}
                    />
                  ))}
                  <div className="mm-menu-divider" />
                  <div className="mm-menu-heading">{t("mmMenuEdit")}</div>
                  <MenuRow
                    label={t("undo")}
                    shortcut={shortcutLabel("edit.undo", keys)}
                    disabled={!canUndo}
                    onClick={() => {
                      undo();
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("redo")}
                    shortcut={shortcutLabel("edit.redo", keys)}
                    disabled={!canRedo}
                    onClick={() => {
                      redo();
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("mmDuplicateObject")}
                    shortcut={shortcutLabel("edit.duplicate", keys)}
                    disabled={!selectedObjs.length}
                    onClick={() => {
                      duplicateObjects(selectedIds);
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("mmGroup")}
                    shortcut={shortcutLabel("edit.group", keys)}
                    disabled={selectedObjs.length < 2}
                    onClick={() => {
                      groupSelection();
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("mmUngroup")}
                    shortcut={shortcutLabel("edit.ungroup", keys)}
                    disabled={!selectedObjs.some((o) => o.group)}
                    onClick={() => {
                      ungroupSelection();
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("mmCopyObject")}
                    shortcut={shortcutLabel("edit.copy", keys)}
                    disabled={!selectedObjs.length}
                    onClick={() => {
                      copySelection();
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("mmPasteObject")}
                    shortcut={shortcutLabel("edit.paste", keys)}
                    disabled={!hasClipboard}
                    onClick={() => {
                      pasteClipboard();
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("mmDeleteObject")}
                    shortcut={shortcutLabel("edit.delete", keys)}
                    disabled={!selectedObjs.length}
                    onClick={() => {
                      removeObjects(selectedIds);
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("mmBringToFront")}
                    shortcut={shortcutLabel("arrange.front", keys)}
                    disabled={!selectedObjs.length}
                    onClick={() => {
                      reorderObjects(selectedIds, "front");
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("mmBringForward")}
                    disabled={selectedObjs.length !== 1}
                    onClick={() => {
                      if (selectedObj) reorderObject(selectedObj.id, "forward");
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("mmSendBackward")}
                    disabled={selectedObjs.length !== 1}
                    onClick={() => {
                      if (selectedObj)
                        reorderObject(selectedObj.id, "backward");
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("mmSendToBack")}
                    shortcut={shortcutLabel("arrange.back", keys)}
                    disabled={!selectedObjs.length}
                    onClick={() => {
                      reorderObjects(selectedIds, "back");
                      setShowEditMenu(false);
                    }}
                  />
                  <div className="mm-menu-divider" />
                  <div className="mm-menu-heading">{t("mmMenuView")}</div>
                  <MenuRow
                    label={t("mmFitScreen")}
                    shortcut={shortcutLabel("view.fit", keys)}
                    onClick={() => {
                      nav.fit();
                      setShowEditMenu(false);
                    }}
                    icon="fit"
                  />
                  <MenuRow
                    label={t("ctActualSize")}
                    shortcut={shortcutLabel("view.actual", keys)}
                    onClick={() => {
                      nav.zoomTo(1 / fitScale);
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("ctHandTool")}
                    shortcut={shortcutLabel("view.hand", keys)}
                    icon={handMode ? "check" : undefined}
                    onClick={() => {
                      setHandMode((h) => !h);
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("glGuides")}
                    shortcut={shortcutLabel("view.globeGuides", keys)}
                    icon={globeView.guides ? "check" : undefined}
                    onClick={() => {
                      setGlobeView({ guides: !globeView.guides });
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("glTitle")}
                    shortcut={shortcutLabel("view.globe", keys)}
                    icon={globeView.panel ? "check" : undefined}
                    onClick={() => {
                      setGlobeView({ panel: !globeView.panel });
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("ctOpenControls")}
                    shortcut={shortcutLabel("help.controls", keys)}
                    onClick={() => {
                      setControlsOpen(true);
                      setShowEditMenu(false);
                    }}
                  />
                  <MenuRow
                    label={t("trTake")}
                    onClick={() => {
                      setShowEditMenu(false);
                      replayTour();
                    }}
                  />
                  <MenuHint label={t("mmZoom")} hint={t("mmZoomHint")} />
                  <MenuHint label={t("mmPan")} hint={t("mmPanHint")} />
                  <MenuHint
                    label={t("mmCancelDraft")}
                    hint={t("mmEscapeHint")}
                  />
                  <MenuHint
                    label={t("mmMultiSelect")}
                    hint={t("mmMultiSelectHint")}
                  />
                  <div className="mm-menu-heading">{t("stWheelHeading")}</div>
                  <MenuRow
                    label={t("stWheelZoom")}
                    icon={ctl.ctrlWheel === "zoom" ? "check" : undefined}
                    onClick={() => updateControls({ ctrlWheel: "zoom" })}
                  />
                  <MenuRow
                    label={t("stWheelRotate")}
                    icon={ctl.ctrlWheel === "rotate" ? "check" : undefined}
                    onClick={() => updateControls({ ctrlWheel: "rotate" })}
                  />
                  <MenuHint
                    label={t("stStampKeys")}
                    hint={t("stStampKeysHint", {
                      bigger: shortcutLabels("stamp.bigger", keys),
                      smaller: shortcutLabels("stamp.smaller", keys),
                      left: shortcutLabel("stamp.turnLeft", keys),
                      right: shortcutLabel("stamp.turnRight", keys),
                    })}
                  />
                  <div className="mm-menu-heading">{t("lnMenuHeading")}</div>
                  <MenuHint
                    label={t("lnKeysDraw", {
                      line: shortcutLabel("tool.line", keys),
                      free: shortcutLabel("line.free", keys),
                      pen: shortcutLabel("line.pen", keys),
                      nodes: shortcutLabel("line.editNodes", keys),
                    })}
                    hint={t("lnKeysDrawHint", {
                      wider: shortcutLabel("line.wider", keys),
                      thinner: shortcutLabel("line.thinner", keys),
                    })}
                  />
                  <MenuHint
                    label={t("lnKeysEdit")}
                    hint={t("lnKeysEditHint")}
                  />
                  <div className="mm-menu-heading">{t("txMenuHeading")}</div>
                  <MenuHint
                    label={t("txKeysCreate", {
                      text: shortcutLabel("tool.text", keys),
                      select: shortcutLabel("tool.select", keys),
                    })}
                    hint={t("txKeysCreateHint", {
                      finish: shortcutLabel("text.finish", keys),
                      edit: shortcutLabel("text.edit", keys),
                    })}
                  />
                  <MenuHint
                    label={t("txKeysMove")}
                    hint={t("txKeysMoveHint", {
                      all: shortcutLabel("edit.selectAll", keys),
                    })}
                  />
                </div>
              )}
            </div>
            <div className="mm-appbar-spacer" />
            <button
              className="mm-print-btn"
              disabled={printing}
              onClick={handlePrint}
            >
              <Glyph name="print" size={16} />
              {t("mmPrintAction")}
            </button>
          </header>
          <div className="mm-body">
            <nav className="mm-tool-rail">
              {TOOLS.map((tl) => (
                <button
                  key={tl.key}
                  className={`mm-rail-btn ${tool === tl.key ? "active" : ""}`}
                  title={`${t(tl.labelKey)} (${shortcutLabels(`tool.${tl.key}` as ShortcutId, keys)})`}
                  onClick={() => selectTool(tl.key)}
                >
                  <Glyph name={tl.key} />
                </button>
              ))}
            </nav>
            {tool === "brush" && (
              <BrushPanel
                state={brushState}
                onChange={updateBrush}
                t={t}
                mapWidthPx={project.width}
                tileCell={1 / project.tileCols}
                recentColors={recentColors}
                onCommitColor={(c) => setRecentColors((r) => pushRecent(r, c))}
                favorites={favorites}
                onSaveFavorite={(name) =>
                  setFavorites((list) => [
                    {
                      id: crypto.randomUUID(),
                      name,
                      brush: brushState.brush,
                      opacity: brushState.opacity,
                      blend: brushState.blend,
                      source: brushState.source,
                    },
                    ...list,
                  ])
                }
                onDeleteFavorite={(id) =>
                  setFavorites((list) => list.filter((f) => f.id !== id))
                }
                target={
                  active && (
                    <EditTarget
                      role={active.role ?? "custom"}
                      layerName={active.name}
                      what={t(
                        active.role === "land"
                          ? "mmTargetLandTexture"
                          : active.role === "water"
                            ? "mmTargetWater"
                            : "mmTargetPaint",
                      )}
                      note={
                        active.locked
                          ? t("mmTargetLocked")
                          : active.role === "land"
                            ? t("mmTargetLandTextureNote", {
                                land: shortcutLabel("tool.land", keys),
                              })
                            : undefined
                      }
                      warning={active.locked}
                    />
                  )
                }
              />
            )}
            {tool === "land" && (
              <LandPanel
                state={landTool}
                onChange={updateLandTool}
                t={t}
                mapWidthPx={project.width}
                target={
                  landTarget ? (
                    <EditTarget
                      role="land"
                      layerName={landTarget.name}
                      what={t("mmTargetLandShape")}
                      note={landTarget.locked ? t("mmTargetLocked") : undefined}
                      warning={landTarget.locked}
                    />
                  ) : (
                    <EditTarget
                      role={active?.role ?? "custom"}
                      layerName={active?.name ?? ""}
                      what={t("mmTargetNoLand")}
                      note={t("mmTargetNoLandNote")}
                      warning
                      action={
                        topLand
                          ? {
                              label: t("mmUseLandLayer", {
                                layer: topLand.name,
                              }),
                              onClick: () => setActiveLayerId(topLand.id),
                            }
                          : {
                              label: t("mmAddLandLayer"),
                              onClick: () => addLayer("land"),
                            }
                      }
                    />
                  )
                }
                base={landTarget ? landSettings(landTarget).base : null}
                onBaseChange={(patch) => {
                  if (!landTarget) return;
                  const land = landSettings(landTarget);
                  updateLayer(landTarget.id, {
                    land: { ...land, base: { ...land.base, ...patch } },
                  });
                }}
                recentColors={recentColors}
                onCommitColor={(c) => setRecentColors((r) => pushRecent(r, c))}
                onEditCoast={landTarget ? showCoastPanel : null}
              />
            )}
            {(tool === "stamp" || stampEditing) && (
              <StampPanel
                state={stampTool}
                onChange={setStampTool}
                editing={stampEditing}
                onEditLook={editSelectedStamps}
                onDoneEditing={clearSelection}
                floating={tool !== "stamp"}
                defaultClipSource={clipDefault}
                layerBlends={!!active?.blend && active.blend !== "normal"}
                uploads={{
                  signedIn: !!user,
                  used: user?.usage.upload_bytes ?? 0,
                  quota: user?.plan.upload_quota_bytes ?? 0,
                  busy: stampUpload.busy,
                  error: stampUpload.error,
                  onUpload: (files, asSet) => uploadOwnStamps(files, asSet),
                  onImport: async (file) => {
                    await importPack(file, !!user);
                    if (user) void refreshUser();
                  },
                }}
                catalog={stampCatalog}
                onCatalog={setStampCatalog}
                onReplace={replaceSelectedStamps}
                similar={
                  stampCatalog === "replace"
                    ? {
                        selected: stampsToReplace("selected").length,
                        layer: stampsToReplace("layer").length,
                        map: stampsToReplace("map").length,
                      }
                    : undefined
                }
                smart={{
                  state: smart,
                  onChange: setSmart,
                  onAgain: smartLayer
                    ? () =>
                        fillSmart(
                          smartLayer,
                          lastSmart!.kind,
                          lastSmart!.stroke,
                          lastSmart!.ids,
                        )
                    : null,
                }}
                t={t}
                mapWidthPx={project.width}
                recentColors={recentColors}
                onCommitColor={(c) => setRecentColors((r) => pushRecent(r, c))}
                target={
                  active && (
                    <EditTarget
                      role={active.role ?? "custom"}
                      layerName={active.name}
                      what={t("stTarget")}
                      note={active.locked ? t("mmTargetLocked") : undefined}
                      warning={active.locked}
                    />
                  )
                }
              />
            )}
            {(tool === "line" || lineEditing) && (
              <LinePanel
                state={lineTool}
                onChange={changeLineTool}
                editing={lineEditing}
                onEditLook={editSelectedLines}
                onDoneEditing={() => {
                  clearSelection();
                  setNodeEdit(null);
                }}
                baseLook={lineBase}
                line={lineActions}
                library={{
                  signedIn: !!user,
                  own: lineLib.own,
                  official: lineLib.official,
                  max: lineLib.max,
                  busy: lineLib.busy,
                  error: lineLib.error,
                  onSave: (name) =>
                    void lineLib.save(
                      name,
                      lineEditing ? lineEditing.look : lineTool.look,
                    ),
                  onDelete: (id) => void lineLib.remove(id),
                  onLimit: lineLib.promptLimit,
                }}
                uploads={{
                  signedIn: !!user,
                  busy: lineLib.uploadBusy,
                  error: lineLib.uploadError,
                  onUpload: (files) =>
                    void lineLib.upload(files).then(applyLineSet),
                  onAddPiece: (setId, role, file) =>
                    void lineLib.addPiece(setId, role, file),
                }}
                t={t}
                mapWidthPx={project.width}
                recentColors={recentColors}
                onCommitColor={(c) => setRecentColors((r) => pushRecent(r, c))}
                floating={tool !== "line"}
                target={
                  active &&
                  tool === "line" && (
                    <EditTarget
                      role={active.role ?? "custom"}
                      layerName={active.name}
                      what={t("lnTarget")}
                      note={active.locked ? t("mmTargetLocked") : undefined}
                      warning={active.locked}
                    />
                  )
                }
              />
            )}
            {(tool === "shape" || shapeEditing) && (
              <ShapePanel
                state={shapeTool}
                onChange={changeShapeTool}
                editing={shapeEditing}
                onEditLook={editSelectedShapes}
                onDoneEditing={() => {
                  clearSelection();
                  setShapeEdit(null);
                  setDoorEdit(null);
                }}
                baseLook={shapeBase}
                shape={shapeActions}
                combineCount={
                  selectedShapes.length === selectedObjs.length
                    ? selectedShapes.length
                    : 0
                }
                onCombine={combineSelectedShapes}
                combineTarget={
                  combineTarget ? objectLabel(combineTarget) : null
                }
                library={{
                  signedIn: !!user,
                  own: shapeLib.own,
                  official: shapeLib.official,
                  max: shapeLib.max,
                  busy: shapeLib.busy,
                  error: shapeLib.error,
                  onSave: (name) =>
                    void shapeLib.save(
                      name,
                      shapeEditing ? shapeEditing.look : shapeTool.look,
                    ),
                  onDelete: (id) => void shapeLib.remove(id),
                  onLimit: shapeLib.promptLimit,
                }}
                uploads={{
                  signedIn: !!user,
                  busy: lineLib.uploadBusy,
                  error: lineLib.uploadError,
                  onUpload: (files) =>
                    void lineLib.upload(files).then((id) => {
                      const set = id ? lineSet(id) : undefined;
                      if (!set) return;
                      const apply = (l: ShapeLook): ShapeLook => ({
                        ...l,
                        stroke: {
                          ...l.stroke,
                          mode: "stamp",
                          stamp: stampFromSet(set, l.stroke.stamp),
                        },
                      });
                      if (shapeEditing)
                        editSelectedShapes(apply(shapeEditing.look));
                      else
                        setShapeTool((st) => ({
                          ...st,
                          look: apply(st.look),
                          styleId: null,
                        }));
                    }),
                  onAddPiece: (setId, role, file) =>
                    void lineLib.addPiece(setId, role, file),
                }}
                t={t}
                mapWidthPx={project.width}
                gridCellPx={
                  project.snapToGrid ? project.width / project.tileCols : null
                }
                recentColors={recentColors}
                onCommitColor={(c) => setRecentColors((r) => pushRecent(r, c))}
                floating={tool !== "shape"}
                target={
                  active &&
                  tool === "shape" && (
                    <EditTarget
                      role={active.role ?? "custom"}
                      layerName={active.name}
                      what={t("shTarget")}
                      note={active.locked ? t("mmTargetLocked") : undefined}
                      warning={active.locked}
                    />
                  )
                }
              />
            )}
            {(tool === "text" || textEditing) && (
              <TextPanel
                state={textTool}
                onChange={setTextTool}
                editing={textEditing}
                onEditLook={editSelectedTexts}
                onEditText={editSingleText}
                onDoneEditing={() => {
                  finishTextEdit();
                  clearSelection();
                  setPathEdit(null);
                }}
                baseLook={textBase}
                shaped={textShaped}
                actions={textActions}
                names={{
                  names,
                  onChange: (patch, coalesce) =>
                    setProject(
                      (p) => ({
                        ...p,
                        names: { ...DEFAULT_NAMES, ...p.names, ...patch },
                        updatedAt: Date.now(),
                      }),
                      coalesce,
                    ),
                  beyond: namesFar.size,
                  overlapped: namesOver.size,
                  onArrange: findRoomForNames,
                }}
                library={{
                  signedIn: !!user,
                  own: textLib.own,
                  official: textLib.official,
                  max: textLib.max,
                  busy: textLib.busy,
                  error: textLib.error,
                  onSave: (name) =>
                    void textLib.save(
                      name,
                      textEditing ? textEditing.look : textTool.look,
                    ),
                  onDelete: (id) => void textLib.remove(id),
                  onLimit: textLib.promptLimit,
                }}
                t={t}
                mapWidthPx={project.width}
                mapHeightPx={project.height}
                recentColors={recentColors}
                onCommitColor={(c) => setRecentColors((r) => pushRecent(r, c))}
                mapColors={mapColors}
                floating={tool !== "text"}
                target={
                  active &&
                  tool === "text" && (
                    <EditTarget
                      role={active.role ?? "custom"}
                      layerName={active.name}
                      what={t("txTarget")}
                      note={active.locked ? t("mmTargetLocked") : undefined}
                      warning={active.locked}
                    />
                  )
                }
              />
            )}
            <div className="mm-canvas-column">
              <div
                className={`mm-top-toolbar ${floatingPanel ? "beside-floating" : ""}`}
              >
                {tool === "select" && selectedObjs.length === 0 && (
                  <span className="mm-toolbar-note">{t("mmNoSelection")}</span>
                )}
                {tool === "select" && selectedObjs.length > 1 && (
                  <MultiSelectionBar
                    count={selectedObjs.length}
                    t={t}
                    onDuplicate={() => duplicateObjects(selectedIds)}
                    onDelete={() => removeObjects(selectedIds)}
                    onCopy={copySelection}
                    onFront={() => reorderObjects(selectedIds, "front")}
                    onBack={() => reorderObjects(selectedIds, "back")}
                    onClear={clearSelection}
                    grouped={selectedObjs.some((o) => o.group)}
                    onGroup={groupSelection}
                    onUngroup={ungroupSelection}
                    onAlign={(mode) => arrangeSelection(mode)}
                    onDistribute={(axis) =>
                      arrangeSelection(
                        axis === "x" ? "distributeX" : "distributeY",
                      )
                    }
                    onLock={() => setObjectFlags(selectedIds, { locked: true })}
                    onHide={() => setObjectFlags(selectedIds, { hidden: true })}
                    onSaveStamp={
                      user ? () => void saveSelectionAsStamp() : null
                    }
                  />
                )}
                {tool === "brush" && (
                  <>
                    <div
                      className="mm-tb-modes"
                      role="radiogroup"
                      aria-label={t("mmSubTools")}
                    >
                      {PAINT_MODES.map((m) => (
                        <button
                          key={m.key}
                          className={brushState.mode === m.key ? "active" : ""}
                          title={t(m.labelKey)}
                          role="radio"
                          aria-checked={brushState.mode === m.key}
                          onClick={() =>
                            updateBrush({ ...brushState, mode: m.key })
                          }
                        >
                          <Glyph name={m.glyph} size={16} />
                        </button>
                      ))}
                    </div>
                    <button
                      className={`mm-pill ${brushState.erase ? "selected" : ""}`}
                      title={t("mmEraserHint")}
                      onClick={() =>
                        setBrushState((st) => ({ ...st, erase: !st.erase }))
                      }
                    >
                      {t("mmEraser")}
                    </button>
                    {brushState.mode === "free" && (
                      <Slider
                        label={t("mmBrushSize")}
                        defaultValue={Math.round(
                          brushBase(brushState, favorites).brush.size *
                            project.width,
                        )}
                        value={Math.round(
                          brushState.brush.size * project.width,
                        )}
                        min={1}
                        max={Math.round(project.width * 0.25)}
                        step={1}
                        onChange={(v) =>
                          setBrushState((st) => ({
                            ...st,
                            presetId: null,
                            brush: { ...st.brush, size: v / project.width },
                          }))
                        }
                        format={(v) => `${v} px`}
                      />
                    )}
                    <Slider
                      label={t("mmBrushOpacity")}
                      defaultValue={brushBase(brushState, favorites).opacity}
                      value={brushState.opacity}
                      min={0.02}
                      max={1}
                      step={0.01}
                      onChange={(v) =>
                        setBrushState((st) => ({
                          ...st,
                          presetId: null,
                          opacity: v,
                        }))
                      }
                      format={(v) => `${Math.round(v * 100)}%`}
                    />
                    {polyDraft && polyDraft.length >= 3 && (
                      <button
                        className="secondary-button"
                        onClick={commitPolygon}
                      >
                        {t("mmFinishShape")}
                      </button>
                    )}
                  </>
                )}
                {tool === "land" && (
                  <>
                    <div
                      className="mm-tb-modes"
                      role="radiogroup"
                      aria-label={t("mmSubTools")}
                    >
                      {LAND_MODES.map((m) => (
                        <button
                          key={m.key}
                          className={landTool.mode === m.key ? "active" : ""}
                          title={t(m.labelKey)}
                          role="radio"
                          aria-checked={landTool.mode === m.key}
                          onClick={() =>
                            updateLandTool({ ...landTool, mode: m.key })
                          }
                        >
                          <Glyph name={m.glyph} size={16} />
                        </button>
                      ))}
                    </div>
                    <button
                      className={`mm-pill ${landTool.erase ? "selected" : ""}`}
                      title={t("mmLandRemoveHint")}
                      onClick={() =>
                        setLandTool((st) => ({ ...st, erase: !st.erase }))
                      }
                    >
                      {t("mmLandRemove")}
                    </button>
                    {landTool.mode === "free" && (
                      <Slider
                        label={t("mmBrushSize")}
                        defaultValue={Math.round(
                          DEFAULT_LAND_TOOL.size * project.width,
                        )}
                        value={Math.round(landTool.size * project.width)}
                        min={2}
                        max={Math.round(project.width * 0.3)}
                        step={1}
                        onChange={(v) =>
                          setLandTool((st) => ({
                            ...st,
                            size: v / project.width,
                          }))
                        }
                        format={(v) => `${v} px`}
                      />
                    )}
                    {polyDraft && polyDraft.length >= 3 && (
                      <button
                        className="secondary-button"
                        onClick={commitPolygon}
                      >
                        {t("mmFinishShape")}
                      </button>
                    )}
                  </>
                )}
                {tool === "stamp" && !smart.kind && (
                  <>
                    <Slider
                      label={t("stSize")}
                      defaultValue={
                        stampFactoryLook(stampSet(stampTool.set)).size
                      }
                      value={stampTool.look.size}
                      min={0.003}
                      max={0.4}
                      step={0.001}
                      onChange={(v) =>
                        setStampTool((st) => ({
                          ...st,
                          look: { ...st.look, size: v },
                        }))
                      }
                      format={(v) => `${Math.round(v * project.width)} px`}
                    />
                    <Slider
                      label={t("stRotation")}
                      defaultValue={0}
                      value={Math.round(stampTool.look.rotation)}
                      min={-180}
                      max={180}
                      step={1}
                      onChange={(v) =>
                        setStampTool((st) => ({
                          ...st,
                          look: { ...st.look, rotation: v },
                        }))
                      }
                      format={(v) => `${v}°`}
                    />
                  </>
                )}
                {tool === "line" && (
                  <>
                    <div
                      className="mm-tb-modes"
                      role="radiogroup"
                      aria-label={t("lnDrawMode")}
                    >
                      {LINE_DRAW_MODES.map((m) => (
                        <button
                          key={m.key}
                          className={lineTool.draw === m.key ? "active" : ""}
                          title={`${t(m.labelKey)} (${shortcutLabel(m.shortcut, keys)})`}
                          role="radio"
                          aria-checked={lineTool.draw === m.key}
                          onClick={() =>
                            changeLineTool({ ...lineTool, draw: m.key })
                          }
                        >
                          <Glyph name={m.glyph} size={16} />
                        </button>
                      ))}
                    </div>
                    {lineTool.draw !== "edit" &&
                      (lineTool.look.mode === "color" ? (
                        <Slider
                          label={t("lnWidth")}
                          defaultValue={
                            Math.round(
                              lineBaseLook(lineTool.styleId, libraryStyles)
                                .stroke.width *
                                project.width *
                                10,
                            ) / 10
                          }
                          value={
                            Math.round(
                              lineTool.look.stroke.width * project.width * 10,
                            ) / 10
                          }
                          min={0.5}
                          max={Math.round(project.width * 0.04)}
                          step={0.5}
                          onChange={(v) =>
                            setLineTool((st) => ({
                              ...st,
                              look: {
                                ...st.look,
                                stroke: {
                                  ...st.look.stroke,
                                  width: v / project.width,
                                },
                              },
                            }))
                          }
                          format={(v) => `${v} px`}
                        />
                      ) : (
                        <Slider
                          label={t("lnStampSize")}
                          defaultValue={
                            Math.round(
                              lineBaseLook(lineTool.styleId, libraryStyles)
                                .stamp.size *
                                project.width *
                                10,
                            ) / 10
                          }
                          value={
                            Math.round(
                              lineTool.look.stamp.size * project.width * 10,
                            ) / 10
                          }
                          min={1}
                          max={Math.round(project.width * 0.1)}
                          step={0.5}
                          onChange={(v) =>
                            setLineTool((st) => ({
                              ...st,
                              look: {
                                ...st.look,
                                stamp: {
                                  ...st.look.stamp,
                                  size: v / project.width,
                                },
                              },
                            }))
                          }
                          format={(v) => `${v} px`}
                        />
                      ))}
                    {penDraft && penDraft.length >= 2 && (
                      <button
                        className="secondary-button"
                        onClick={() => finishPen(false)}
                      >
                        {t("lnFinish")}
                      </button>
                    )}
                    {penDraft && penDraft.length >= 3 && !penTarget && (
                      <button
                        className="secondary-button"
                        onClick={() => finishPen(true)}
                      >
                        {t("lnFinishClosed")}
                      </button>
                    )}
                    {lineTool.draw === "edit" && !nodeEdit && (
                      <span className="mm-toolbar-note">{t("lnPickLine")}</span>
                    )}
                  </>
                )}
                {tool === "shape" && (
                  <>
                    <div
                      className="mm-tb-modes"
                      role="radiogroup"
                      aria-label={t("shDrawMode")}
                    >
                      {SHAPE_DRAW_MODES.map((m) => (
                        <button
                          key={m.key}
                          className={shapeTool.draw === m.key ? "active" : ""}
                          title={`${t(m.labelKey)} (${shortcutLabel(m.shortcut, keys)})`}
                          role="radio"
                          aria-checked={shapeTool.draw === m.key}
                          onClick={() =>
                            changeShapeTool({ ...shapeTool, draw: m.key })
                          }
                        >
                          <Glyph name={m.glyph} size={16} />
                        </button>
                      ))}
                    </div>
                    {shapeTool.draw !== "edit" &&
                      shapeTool.draw !== "doors" && (
                        <div
                          className="mm-tb-modes"
                          role="radiogroup"
                          aria-label={t("shCombine")}
                        >
                          {SHAPE_COMBINES.map((c) => (
                            <button
                              key={c}
                              className={
                                shapeTool.combine === c ? "active" : ""
                              }
                              title={`${t(`shOp_${c}`)} (${shortcutLabel("shape.combine", keys)})`}
                              role="radio"
                              aria-checked={shapeTool.combine === c}
                              onClick={() =>
                                changeShapeTool({ ...shapeTool, combine: c })
                              }
                            >
                              <Glyph name={COMBINE_GLYPH[c]} size={16} />
                            </button>
                          ))}
                        </div>
                      )}
                    {penDraft && penDraft.length >= 3 && (
                      <button
                        className="secondary-button"
                        onClick={() => finishPen(true)}
                      >
                        {t("mmFinishShape")}
                      </button>
                    )}
                    {shapeTool.draw === "edit" && !shapeEdit && (
                      <span className="mm-toolbar-note">
                        {t("shPickShape")}
                      </span>
                    )}
                    {shapeTool.draw === "doors" && (
                      <span className="mm-toolbar-note">
                        {t("shDoorsNote")}
                      </span>
                    )}
                  </>
                )}
                {tool === "text" && (
                  <>
                    <Slider
                      label={t("txSize")}
                      defaultValue={
                        textEditing
                          ? textBase.size
                          : baseTextLook(textTool.styleId, textLibraryStyles)
                              .size
                      }
                      value={
                        textEditing ? textEditing.look.size : textTool.look.size
                      }
                      min={0.002}
                      max={0.25}
                      step={0.0005}
                      onChange={(v) =>
                        textEditing
                          ? editSelectedTexts(
                              (l) => ({ ...l, size: v }),
                              "size",
                            )
                          : setTextTool((st) => ({
                              ...st,
                              look: { ...st.look, size: v },
                              styleId: null,
                            }))
                      }
                      format={(v) => `${Math.round(v * project.width)} px`}
                    />
                    <label className="mm-ln-select mm-tx-quick-style">
                      <span>{t("txStyle")}</span>
                      <select
                        value={
                          (textEditing
                            ? textEditing.styleId
                            : textTool.styleId) ?? ""
                        }
                        onChange={(e) => {
                          const s = [
                            ...BUILTIN_TEXT_STYLES,
                            ...textLibraryStyles,
                          ].find((x) => x.id === e.target.value);
                          if (!s || s.locked) return;
                          if (textEditing)
                            editSelectedTexts(
                              (l) => ({
                                ...s.look,
                                ...(l.curveMode === "path"
                                  ? { curveMode: "path" as const }
                                  : {}),
                              }),
                              "style",
                              s.id,
                            );
                          else
                            setTextTool((st) => ({
                              ...st,
                              look: s.look,
                              styleId: s.id,
                            }));
                        }}
                      >
                        <option value="">{t("txStyleCustom")}</option>
                        {BUILTIN_TEXT_STYLES.filter(
                          (s) =>
                            !isHidden("text_style", s.id) ||
                            s.id ===
                              (textEditing
                                ? textEditing.styleId
                                : textTool.styleId),
                        ).map((s) => (
                          <option key={s.id} value={s.id}>
                            {t(s.labelKey ?? "")}
                          </option>
                        ))}
                        {textLibraryStyles
                          .filter((s) => !s.locked)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    {singleText && !textEdit && (
                      <button
                        className="secondary-button"
                        onClick={() => editTextInline(singleText.id)}
                      >
                        {t("txEditInline")}
                      </button>
                    )}
                    {textEdit && (
                      <button
                        className="secondary-button"
                        onClick={finishTextEdit}
                      >
                        {t("txDoneTyping")}
                      </button>
                    )}
                  </>
                )}
                {tool === "select" && selectedObj && (
                  <ObjectQuickBar
                    obj={selectedObj}
                    layerId={selectedLayer!.id}
                    t={t}
                    onPatch={patchSelected}
                    onDuplicate={() => duplicateObject(selectedObj.id)}
                    onDelete={() => removeObject(selectedObj.id)}
                    onReorder={(dir) => reorderObject(selectedObj.id, dir)}
                    lineActions={lineActions ?? undefined}
                  />
                )}
              </div>
              {notice && (
                <div
                  className={`mm-editor-notice ${noticeOk ? "ok" : ""} ${floatingPanel ? "beside-floating" : ""}`}
                  role={noticeOk ? "status" : "alert"}
                >
                  <span>{notice}</span>
                  <button
                    onClick={() => setNotice(null)}
                    aria-label={t("close")}
                  >
                    ×
                  </button>
                </div>
              )}
              <div
                className="mm-canvas-wrap"
                ref={containerRef}
                style={{
                  cursor: panningActive
                    ? "grabbing"
                    : (spaceHeld && ctl.spacePan) || handMode
                      ? "grab"
                      : attachPick
                        ? "copy"
                        : tool === "select" ||
                            (tool === "line" && lineTool.draw === "edit")
                          ? undefined
                          : tool === "text"
                            ? "text"
                            : "crosshair",
                }}
              >
                {/* Room around the map, so it can be moved anywhere and zoomed at
              any point. On its own box, never as the scroller's padding: a
              padding sized from the view would keep the view from shrinking. */}
                <div
                  className="mm-canvas-space"
                  style={{
                    padding: `${Math.round(view.h * 0.5)}px ${Math.round(view.w * 0.5)}px`,
                  }}
                >
                  <div
                    className="mm-stage-box"
                    ref={stageBoxRef}
                    style={{ width: W, height: H }}
                  >
                    <Stage
                      ref={stageRef}
                      width={W}
                      height={H}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handleStageHover}
                      onPointerLeave={hideBrushCursor}
                      onDblClick={finishRegion}
                      onDblTap={finishRegion}
                      onContextMenu={handleContextMenu}
                    >
                      <Layer listening={false}>
                        <Rect
                          x={0}
                          y={0}
                          width={W}
                          height={H}
                          fill={project.background}
                        />
                        {project.snapToGrid && (
                          <Group ref={gridGroupRef}>
                            {Array.from(
                              { length: project.tileCols + 1 },
                              (_, i) => (
                                <Line
                                  key={`v${i}`}
                                  points={[i * tileW, 0, i * tileW, H]}
                                  stroke="rgba(255,255,255,0.14)"
                                  strokeWidth={1}
                                />
                              ),
                            )}
                            {Array.from(
                              { length: project.tileRows + 1 },
                              (_, i) => (
                                <Line
                                  key={`h${i}`}
                                  points={[0, i * tileH, W, i * tileH]}
                                  stroke="rgba(255,255,255,0.14)"
                                  strokeWidth={1}
                                />
                              ),
                            )}
                          </Group>
                        )}
                      </Layer>
                      {project.layers.map((layer) => {
                        const land = landByLayer.get(layer.id);
                        // Each layer is a canvas the size of the view: none for
                        // layers that show nothing (hidden land stays, as it is
                        // slow to draw again).
                        if (
                          layer.id !== active?.id &&
                          (!layer.objects.length ||
                            (!layer.visible && layer.role !== "land"))
                        )
                          return null;
                        return (
                          <Layer
                            key={layer.id}
                            ref={(node) => {
                              if (node)
                                konvaLayersRef.current.set(layer.id, node);
                              else konvaLayersRef.current.delete(layer.id);
                            }}
                            visible={layer.visible}
                            opacity={layer.opacity}
                            listening={layer.id === active?.id && !layer.locked}
                          >
                            {/* Land layers: land shapes, textured, inside one coastline. */}
                            {land && (
                              <LandLayerNode
                                layerId={layer.id}
                                lands={land.lands}
                                paints={land.paints}
                                base={land.base}
                                fx={land.fx}
                                seed={layerSeed(layer.id)}
                                W={W}
                                H={H}
                                projectW={project.width}
                                projectH={project.height}
                                wrap={!!project.seamless}
                                onBusyChange={onCoastBusy}
                                onLandChange={onLandChange}
                                stage={stageView}
                              />
                            )}
                            {(scatterDraft && layer.id === active?.id
                              ? scatterDraft
                              : layer.objects
                            ).map((o) => {
                              // Land shapes and land texture are drawn by LandLayerNode.
                              if (o.kind === "land" || o.hidden) return null;
                              if (o.kind === "paint")
                                return land ? null : (
                                  <PaintNode key={o.id} o={o} W={W} H={H} />
                                );
                              const handlers = objectHandlers(o, layer);
                              if (o.kind === "shape")
                                return (
                                  <ShapeShapeNode
                                    key={o.id}
                                    {...handlers}
                                    shape={o}
                                    W={W}
                                    H={H}
                                    // A mask draws nothing itself (see ShapeMaskNode below).
                                    pass={
                                      o.fill.type === "mask" ? "none" : "all"
                                    }
                                    opacity={o.opacity}
                                    globalCompositeOperation={blendOp(o.blend)}
                                  />
                                );
                              if (o.kind === "line")
                                // A line being continued with the Pen is shown by its draft.
                                return penTarget?.id === o.id ? null : (
                                  <LineShapeNode
                                    key={o.id}
                                    {...handlers}
                                    line={o}
                                    W={W}
                                    H={H}
                                    opacity={o.opacity}
                                    globalCompositeOperation={blendOp(o.blend)}
                                  />
                                );
                              if (o.kind === "brush")
                                return (
                                  <Line
                                    key={o.id}
                                    {...handlers}
                                    points={flattenPoints(o.points, W, H)}
                                    {...strokeAppearance(o, W)}
                                  />
                                );
                              if (o.kind === "stamp")
                                return (
                                  <StampNode
                                    key={o.id}
                                    o={o}
                                    W={W}
                                    H={H}
                                    shadow={resolveShadow(o, layer)}
                                    op={stampCompositeOp(o, layer)}
                                    handlers={handlers}
                                  />
                                );
                              // Texts: straight and arc ones turn around their anchor; path texts sit in map space.
                              const onPath = o.curveMode === "path" && !!o.path;
                              return (
                                <MapTextNode
                                  key={o.id}
                                  {...handlers}
                                  text={o}
                                  W={W}
                                  H={H}
                                  x={onPath ? 0 : o.x * W}
                                  y={onPath ? 0 : o.y * H}
                                  rotation={onPath ? 0 : o.rotation}
                                  opacity={o.opacity}
                                  globalCompositeOperation={blendOp(o.blend)}
                                  editing={textEdit?.id === o.id}
                                  visible={
                                    textEdit?.id === o.id || !nameUnseen(o.id)
                                  }
                                />
                              );
                            })}
                            {/* The layer's masks: keep only what's inside them (or hide it). */}
                            {(() => {
                              const masks = layer.objects.filter(
                                (o): o is MMShape =>
                                  o.kind === "shape" &&
                                  o.fill.type === "mask" &&
                                  !o.hidden,
                              );
                              if (!masks.length) return null;
                              return (
                                <>
                                  <ShapeMaskNode
                                    id={maskNodeId(layer.id)}
                                    masks={masks}
                                    W={W}
                                    H={H}
                                    listening={false}
                                  />
                                  {/* A mask's own walls go over what it clips. */}
                                  {masks
                                    .filter((o) => o.stroke.mode !== "none")
                                    .map((o) => (
                                      <ShapeShapeNode
                                        key={`${o.id}:stroke`}
                                        id={`${o.id}:stroke`}
                                        shape={o}
                                        W={W}
                                        H={H}
                                        pass="stroke"
                                        listening={false}
                                        opacity={o.opacity}
                                        globalCompositeOperation={blendOp(
                                          o.blend,
                                        )}
                                      />
                                    ))}
                                </>
                              );
                            })()}
                            {/* Shape being drawn (new shapes only; parts joining a
                        shape preview on that shape), set imperatively. */}
                            {(shapeDrafting ||
                              (tool === "shape" && !!penDraft)) &&
                              layer.id === active?.id && (
                                <ShapeShapeNode
                                  ref={shapeDraftRef}
                                  shape={null as unknown as MMShape}
                                  W={W}
                                  H={H}
                                  listening={false}
                                  opacity={shapeTool.look.opacity}
                                  globalCompositeOperation={blendOp(
                                    shapeTool.look.blend,
                                  )}
                                />
                              )}
                            {/* Line being drawn (Free Draw trail / Pen), set imperatively. */}
                            {(lineDrafting ||
                              (tool === "line" && !!penDraft)) &&
                              layer.id === active?.id && (
                                <LineShapeNode
                                  ref={lineDraftRef}
                                  line={lineDraftBase}
                                  W={W}
                                  H={H}
                                  listening={false}
                                  opacity={lineTool.look.opacity}
                                  globalCompositeOperation={blendOp(
                                    lineTool.look.blend,
                                  )}
                                />
                              )}
                            {/* Live Brush / Land preview — inside the active layer, so
                        erasers and blend modes preview exactly as they commit.
                        Its image/position are set imperatively per frame. */}
                            {(paintPreview || !!polyDraft) &&
                              layer.id === active?.id && (
                                <KonvaImage
                                  ref={paintImageRef}
                                  image={undefined}
                                  visible={false}
                                  listening={false}
                                  opacity={previewLook.opacity}
                                  globalCompositeOperation={previewLook.op}
                                />
                              )}
                          </Layer>
                        );
                      })}
                      {/* Editor-only overlays: live drafts and the marquee. Hidden
                  when rendering the map for print. */}
                      <Layer ref={overlayLayerRef} listening={false}>
                        {/* First: what covers the preview is cut out of this canvas. */}
                        {tool === "stamp" && smart.kind && (
                          <Line
                            ref={smartTrailRef}
                            points={[]}
                            visible={false}
                            lineCap="round"
                            lineJoin="round"
                            {...(smart.kind === "city"
                              ? {
                                  closed: true,
                                  fill: "rgba(224,164,88,0.22)",
                                  stroke: "#e0a458",
                                  strokeWidth: 2,
                                  dash: [6, 5],
                                }
                              : {
                                  stroke:
                                    smart.kind === "forest"
                                      ? "rgba(74,124,68,0.4)"
                                      : "rgba(120,96,72,0.4)",
                                  strokeWidth: (activeToolSize() ?? 0) * W,
                                })}
                          />
                        )}
                        {tool === "stamp" && nextStamp && (
                          <>
                            <Group
                              ref={stampGhostRef}
                              name="stampGhost"
                              visible={false}
                              opacity={0.85}
                            >
                              <StampNode
                                o={nextStamp}
                                W={W}
                                H={H}
                                shadow={
                                  active
                                    ? resolveShadow(nextStamp, active)
                                    : null
                                }
                              />
                              {stampTool.placement !== "single" &&
                                stampTool.spread > 0 && (
                                  <Circle
                                    radius={
                                      (stampTool.spread *
                                        stampTool.look.size *
                                        W) /
                                      2
                                    }
                                    stroke="rgba(255,255,255,0.7)"
                                    strokeWidth={1}
                                    dash={[4, 4]}
                                    opacity={
                                      stampTool.placement === "multiple"
                                        ? 1
                                        : 0.45
                                    }
                                  />
                                )}
                            </Group>
                            <StampCovers ref={stampCoversRef} W={W} H={H} />
                          </>
                        )}
                        {globeView.guides && (
                          <GlobeGuides
                            W={W}
                            H={H}
                            place={globePlace}
                            globe={globe}
                            issues={globeIssues}
                          />
                        )}
                        {globePing && (
                          <GlobePing
                            key={globePing.at}
                            x={globePing.x * W}
                            y={globePing.y * H}
                            onDone={() => setGlobePing(null)}
                          />
                        )}
                        {tool === "land" && landTool.erase && (
                          <LandDraftOutline W={W} H={H} />
                        )}
                        {penDraft &&
                          penDraft.map((n, i) => (
                            <Circle
                              key={i}
                              x={n.x * W}
                              y={n.y * H}
                              radius={i === 0 ? 5 : 3.5}
                              fill={i === 0 ? "#f2a65a" : "#ffffff"}
                              stroke="#1b1f24"
                              strokeWidth={1}
                            />
                          ))}
                        {polyDraft && (
                          <>
                            <Line
                              points={flattenPoints(polyDraft, W, H)}
                              stroke="#f2a65a"
                              strokeWidth={1.5}
                              dash={[4, 3]}
                              closed={polyDraft.length >= 3}
                            />
                            {polyDraft.map((p, i) => (
                              <Circle
                                key={i}
                                x={p.x * W}
                                y={p.y * H}
                                radius={i === 0 ? 5 : 4}
                                fill={i === 0 ? "#f2a65a" : "#cfd7de"}
                              />
                            ))}
                          </>
                        )}
                        {(tool === "brush" ||
                          tool === "land" ||
                          (tool === "stamp" && !!smart.kind) ||
                          tool === "line") && (
                          <Circle
                            ref={brushCursorRef}
                            radius={Math.max(
                              1,
                              ((tool === "land"
                                ? landTool.size
                                : tool === "line"
                                  ? lineTool.look.mode === "stamp"
                                    ? lineTool.look.stamp.size
                                    : lineTool.look.stroke.width +
                                      2 * lineTool.look.stroke.casing
                                  : tool === "stamp"
                                    ? (activeToolSize() ?? 0)
                                    : brushState.brush.size) *
                                W) /
                                2,
                            )}
                            stroke="rgba(255,255,255,0.9)"
                            strokeWidth={1}
                            shadowColor="#000"
                            shadowBlur={2}
                            shadowOpacity={0.8}
                            visible={false}
                            dash={
                              tool !== "line" &&
                              tool !== "stamp" &&
                              (tool === "land"
                                ? landTool.erase
                                : brushState.erase)
                                ? [3, 3]
                                : undefined
                            }
                          />
                        )}
                        {/* Masks of the active layer, and the shape a new part
                    joins, as dashed outlines (masks draw nothing themselves). */}
                        {active && (tool === "shape" || tool === "select") && (
                          <ShapeGuides
                            outlines={active.objects
                              .filter(
                                (o): o is MMShape =>
                                  o.kind === "shape" &&
                                  !o.hidden &&
                                  (o.fill.type === "mask" ||
                                    (tool === "shape" &&
                                      o.id === combineTarget?.id)),
                              )
                              .map((o) => shapeOutlineOf(o.parts, W, H, 1))}
                          />
                        )}
                        {/* The outline of a part being drawn, set imperatively. */}
                        {tool === "shape" && (
                          <Shape
                            ref={shapeDraftGuideRef}
                            listening={false}
                            sceneFunc={(ctx, node) => {
                              const nodes = node.getAttr("nodes") as
                                  LineNode[] | null | undefined,
                                w = (node.getAttr("W") as number) || W,
                                h = (node.getAttr("H") as number) || H;
                              if (!nodes || nodes.length < 2) return;
                              const c = (
                                ctx as unknown as {
                                  _context: CanvasRenderingContext2D;
                                }
                              )._context;
                              c.save();
                              c.beginPath();
                              tracePath(c, nodes, true, w, h);
                              c.lineWidth = 1.2;
                              c.strokeStyle = "#f2a65a";
                              c.setLineDash([5, 3]);
                              c.stroke();
                              c.restore();
                            }}
                          />
                        )}
                        {marqueeStart && (
                          <Rect
                            ref={marqueeRectRef}
                            x={marqueeStart.x}
                            y={marqueeStart.y}
                            width={0}
                            height={0}
                            fill="rgba(242,166,90,0.12)"
                            stroke="#f2a65a"
                            strokeWidth={1}
                            dash={[4, 3]}
                          />
                        )}
                      </Layer>
                      <Layer ref={uiLayerRef}>
                        {editedShape && shapeEdit && (
                          <ShapePartsEditor
                            shape={editedShape}
                            W={W}
                            H={H}
                            part={shapeEdit.part}
                            onPickPart={(id) =>
                              setShapeEdit({ ...shapeEdit, part: id, sel: [] })
                            }
                            nodeSel={shapeEdit.sel}
                            onSelectNodes={(sel) =>
                              setShapeEdit({ ...shapeEdit, sel })
                            }
                            onPreview={(pathId, nodes) =>
                              previewShapeNode({
                                ...editedShape,
                                ...withNodes(editedShape, pathId, nodes, W, H),
                              })
                            }
                            onCommit={(pathId, nodes) =>
                              patchShapes([editedShape.id], (cur) =>
                                withNodes(
                                  cur,
                                  pathId,
                                  nodes.map(roundNode),
                                  W,
                                  H,
                                ),
                              )
                            }
                            snap={(p) => snapShapePoint(p)}
                          />
                        )}
                        {doorShape && doorEdit && (
                          <ShapeDoorsEditor
                            shape={doorShape}
                            W={W}
                            H={H}
                            selected={doorEdit.portal}
                            onSelect={(id) =>
                              setDoorEdit({ id: doorShape.id, portal: id })
                            }
                            onPreview={(portals) =>
                              previewShapeNode({ ...doorShape, portals })
                            }
                            onCommit={(portals) =>
                              patchShapes([doorShape.id], () => ({ portals }))
                            }
                            thickness={shapeReach(doorShape, W) * 2}
                          />
                        )}
                        {nodeEditing && editedLine && nodeEdit && (
                          <LineNodeEditor
                            line={editedLine}
                            W={W}
                            H={H}
                            selected={nodeEdit.sel}
                            onSelect={(sel) =>
                              setNodeEdit({ id: editedLine.id, sel })
                            }
                            onPreview={(nodes) => {
                              const n =
                                stageRef.current &&
                                findNode(stageRef.current, editedLine.id);
                              if (!n) return;
                              n.setAttr("line", { ...editedLine, nodes });
                              n.getLayer()?.batchDraw();
                            }}
                            onCommit={(nodes) =>
                              patchLines([editedLine.id], () => ({
                                nodes: nodes.map(roundNode),
                              }))
                            }
                            snap={(p) => snapLinePoint(p, editedLine.id)}
                          />
                        )}
                        {/* The path under a selected text, shown while it's selected. */}
                        {selectedTexts.map((o) =>
                          o.curveMode === "path" && o.path ? (
                            <Line
                              key={`guide-${o.id}`}
                              points={Array.from(
                                flatten(
                                  o.path.reverse
                                    ? [...o.path.nodes].reverse()
                                    : o.path.nodes,
                                  false,
                                  W,
                                  H,
                                  0.5,
                                ).xy,
                              )}
                              stroke="#f2a65a"
                              strokeWidth={1}
                              dash={[5, 4]}
                              opacity={0.8}
                              listening={false}
                            />
                          ) : null,
                        )}
                        {pathText && pathEdit && (
                          <LineNodeEditor
                            line={
                              {
                                ...lineTool.look,
                                id: pathText.id,
                                kind: "line",
                                closed: false,
                                nodes: pathText.path!.nodes,
                              } as MMLine
                            }
                            W={W}
                            H={H}
                            selected={pathEdit.sel}
                            onSelect={(sel) =>
                              setPathEdit({ id: pathText.id, sel })
                            }
                            onPreview={(nodes) => {
                              const n =
                                stageRef.current &&
                                findNode(stageRef.current, pathText.id);
                              if (!n) return;
                              n.setAttr("text", {
                                ...pathText,
                                path: { ...pathText.path!, nodes },
                              });
                              n.getLayer()?.batchDraw();
                            }}
                            onCommit={(nodes) => {
                              const rounded = nodes.map(roundNode),
                                mid = pathMiddle(rounded);
                              patchTexts([pathText.id], (cur) =>
                                cur.path
                                  ? {
                                      path: { ...cur.path, nodes: rounded },
                                      x: mid.x,
                                      y: mid.y,
                                    }
                                  : {},
                              );
                            }}
                            snap={(p) => snapLinePoint(p)}
                          />
                        )}
                        {(tool === "select" || tool === "text") &&
                          selectedIds.length > 0 && (
                            <Transformer
                              ref={transformerRef}
                              rotateEnabled
                              anchorSize={9}
                              keepRatio={selectedObjs.every(
                                (o) => o.kind === "stamp" || o.kind === "text",
                              )}
                              enabledAnchors={
                                selectedObjs.length === 1 &&
                                selectedObjs[0].kind === "text" &&
                                selectedObjs[0].curveMode !== "path"
                                  ? [
                                      "top-left",
                                      "top-right",
                                      "bottom-left",
                                      "bottom-right",
                                      "middle-left",
                                      "middle-right",
                                    ]
                                  : undefined
                              }
                              rotationSnaps={
                                shiftDown
                                  ? Array.from({ length: 24 }, (_, i) => i * 15)
                                  : []
                              }
                              rotationSnapTolerance={shiftDown ? 7.5 : 0}
                              onTransformStart={() => beginGesture([])}
                              onDragStart={() => beginGesture([])}
                            />
                          )}
                      </Layer>
                    </Stage>
                    {textEdit &&
                      (() => {
                        const o = textEdit.id
                          ? selectedTexts.find((x) => x.id === textEdit.id)
                          : null;
                        const look = o ?? textTool.look;
                        const onPath =
                          !!o && o.curveMode === "path" && !!o.path;
                        return (
                          <InlineTextEditor
                            key={textEdit.id ?? "new"}
                            text={textEdit.draft}
                            look={look}
                            x={(o ? o.x : textEdit.x) * W}
                            y={(o ? o.y : textEdit.y) * H}
                            rotation={o && !onPath ? o.rotation : 0}
                            W={W}
                            onChange={typeText}
                            onDone={finishTextEdit}
                            placeholder={t("txTypeHere")}
                          />
                        );
                      })()}
                    {gestureInfo && (
                      <div
                        className="mm-gesture-info"
                        style={{
                          left: gestureInfo.x + 16,
                          top: gestureInfo.y + 16,
                        }}
                      >
                        {gestureInfo.text}
                      </div>
                    )}
                    {/* The size preview's readout, shown/placed imperatively
                (flashSizePreview) so a slider drag adds no renders. */}
                    <div
                      ref={sizeReadoutRef}
                      className="mm-gesture-info"
                      style={{ display: "none" }}
                      aria-hidden
                    />
                  </div>
                </div>
              </div>
              <EditorTour />
              {globeView.panel && (
                <GlobePanel
                  capture={captureMapCanvas}
                  changeKey={project.layers}
                  mapWidth={project.width}
                  mapHeight={project.height}
                  background={project.background}
                  globe={globe}
                  onGlobeChange={setGlobe}
                  guides={globeView.guides}
                  onToggleGuides={() =>
                    setGlobeView({ guides: !globeView.guides })
                  }
                  issues={globeIssues}
                  suggestedOffset={globeSuggestedOffset}
                  onFocusText={focusGlobeIssue}
                  onJump={jumpToMapPoint}
                  onPrint={() => void handlePrint()}
                  printing={printing}
                  onClose={() => setGlobeView({ panel: false })}
                />
              )}
              <div className="mm-status-bar">
                <CloudStatusBar status={sync.status} onSave={sync.saveNow} />
                <div className="mm-status-group mm-status-center">
                  <button
                    onClick={() => nav.zoomAt(1 / 1.25, null, { smooth: true })}
                    title={t("mmZoom")}
                  >
                    <Glyph name="zoomOut" size={15} />
                  </button>
                  <button
                    className="mm-zoom-label"
                    onClick={() => nav.zoomTo(1 / fitScale)}
                    title={t("ctActualSize")}
                  >
                    {Math.round(displayScale * 100)}%
                  </button>
                  <button
                    onClick={() => nav.zoomAt(1.25, null, { smooth: true })}
                    title={t("mmZoom")}
                  >
                    <Glyph name="zoomIn" size={15} />
                  </button>
                  <button onClick={() => nav.fit()} title={t("mmFitScreen")}>
                    <Glyph name="fit" size={15} />
                  </button>
                  <button
                    className={handMode ? "active" : ""}
                    aria-pressed={handMode}
                    onClick={() => setHandMode((h) => !h)}
                    title={`${t("ctHandTool")} (${shortcutLabel("view.hand", keys)})`}
                  >
                    <Glyph name="hand" size={15} />
                  </button>
                  <button
                    onClick={() => setControlsOpen(true)}
                    title={`${t("ctOpenControls")} (${shortcutLabel("help.controls", keys)})`}
                  >
                    <Glyph name="keyboard" size={15} />
                  </button>
                </div>
                <div className="mm-status-group">
                  <span className="mm-res-badge">
                    {resolutionBadge(project.resolutionTier)}
                  </span>
                  <button
                    className={`mm-snap-toggle ${project.snapToGrid ? "on" : ""}`}
                    onClick={() =>
                      setProject((p) => ({ ...p, snapToGrid: !p.snapToGrid }))
                    }
                    title={t("mmSnapToGrid")}
                  >
                    <Glyph name="grid" size={15} />
                    {t("mmSnapToGrid")}
                  </button>
                  <button
                    onClick={() => setShortcutsVisible((v) => !v)}
                    title={t(
                      shortcutsVisible ? "mmHideShortcuts" : "mmShowShortcuts",
                    )}
                  >
                    <Glyph name="keyboard" size={15} />
                  </button>
                </div>
              </div>
              {shortcutsVisible && (
                <div className="mm-shortcut-hint">
                  <span>
                    {tool === "brush"
                      ? t(
                          PAINT_MODES.find((m) => m.key === brushState.mode)!
                            .hintKey,
                        )
                      : tool === "land"
                        ? t(
                            LAND_MODES.find((m) => m.key === landTool.mode)!
                              .hintKey,
                          )
                        : tool === "line"
                          ? t(
                              LINE_DRAW_MODES.find(
                                (m) => m.key === lineTool.draw,
                              )!.hintKey,
                            )
                          : t(
                              tool === "stamp" && smart.kind
                                ? `sbHint_${smart.kind}`
                                : HINT_KEY[tool],
                            )}
                  </span>
                  <span className="mm-shortcut-legend">
                    1–7 {t("mmToolSelect")}/{t("mmToolBrush")}/… ·{" "}
                    {t("mmMultiSelectHint")} ·{" "}
                    {shortcutLabel("edit.undo", keys)} {t("undo")} ·{" "}
                    {shortcutLabel("edit.redo", keys)} {t("redo")} ·{" "}
                    {shortcutLabel("edit.duplicate", keys)}{" "}
                    {t("mmDuplicateObject")} ·{" "}
                    {shortcutLabel("edit.copy", keys)}/
                    {shortcutLabel("edit.paste", keys)} {t("mmCopyObject")}/
                    {t("mmPasteObject")} ·{" "}
                    {shortcutLabel("arrange.front", keys)} /{" "}
                    {shortcutLabel("arrange.back", keys)} {t("mmBringToFront")}/
                    {t("mmSendToBack")} · {t("mmZoomHint")}
                  </span>
                </div>
              )}
            </div>
            <aside className="mm-right-panel">
              <div className="mm-panel-tabs">
                <button
                  className={panelTab === "objects" ? "active" : ""}
                  onClick={() => setPanelTab("objects")}
                >
                  <Glyph name="objects" size={15} />
                  {t("mmPanelObjects")}
                </button>
                <button
                  className={panelTab === "layers" ? "active" : ""}
                  onClick={() => setPanelTab("layers")}
                >
                  <Glyph name="layers" size={15} />
                  {t("mmPanelLayers")}
                </button>
                <button
                  className={panelTab === "history" ? "active" : ""}
                  onClick={() => setPanelTab("history")}
                >
                  <Glyph name="history" size={15} />
                  {t("hsTab")}
                </button>
              </div>
              {panelTab === "history" ? (
                <HistoryPanel
                  past={historyPast}
                  present={doc}
                  future={historyFuture}
                  onJump={jumpToStep}
                />
              ) : panelTab === "objects" ? (
                <div className="mm-objects-tab">
                  <div className="mm-search-row">
                    <Glyph name="search" size={14} />
                    <input
                      placeholder={t("mmSearchObjects")}
                      value={objectSearch}
                      onChange={(e) => setObjectSearch(e.target.value)}
                    />
                  </div>
                  {objectRows.length === 0 && (
                    <p className="mm-empty-note">{t("mmNoObjects")}</p>
                  )}
                  <div className="mm-object-list">
                    {objectRows.map(({ layer, o }) => (
                      <div
                        key={o.id}
                        className={`mm-object-row ${selectedIdSet.has(o.id) ? "selected" : ""} ${o.hidden ? "hidden-object" : ""} ${nameUnseen(o.id) ? "unseen-name" : ""}`}
                        title={nameUnseen(o.id) ? t("nmNotShown") : undefined}
                      >
                        <button
                          className="mm-object-main"
                          onClick={() => {
                            setActiveLayerId(layer.id);
                            selectOnly(o.id);
                            setTool("select");
                          }}
                        >
                          <Glyph
                            name={
                              o.kind === "stamp"
                                ? "stamp"
                                : o.kind === "text"
                                  ? "text"
                                  : o.kind === "shape"
                                    ? o.fill.type === "mask"
                                      ? "mask"
                                      : "shape"
                                    : o.kind === "line"
                                      ? "line"
                                      : o.kind === "land"
                                        ? o.erase
                                          ? "water"
                                          : "land"
                                        : o.kind === "paint"
                                          ? o.erase
                                            ? "eraser"
                                            : (PAINT_MODES.find(
                                                (m) => m.key === o.mode,
                                              )?.glyph ?? "brush")
                                          : "brush"
                            }
                            size={14}
                          />
                          <span>{objectLabel(o)}</span>
                          <small className="mm-layer-badge">{layer.name}</small>
                        </button>
                        <button
                          title={t(o.hidden ? "mmShowObject" : "mmHideObjects")}
                          aria-pressed={!!o.hidden}
                          className={o.hidden ? "on" : ""}
                          onClick={() =>
                            setObjectFlags([o.id], { hidden: !o.hidden })
                          }
                        >
                          <Glyph name={o.hidden ? "eyeOff" : "eye"} size={13} />
                        </button>
                        <button
                          title={t(
                            o.locked ? "mmUnlockObject" : "mmLockObjects",
                          )}
                          aria-pressed={!!o.locked}
                          className={o.locked ? "on" : ""}
                          onClick={() =>
                            setObjectFlags([o.id], { locked: !o.locked })
                          }
                        >
                          <Glyph
                            name={o.locked ? "lock" : "unlock"}
                            size={13}
                          />
                        </button>
                        <button
                          title={t("mmDuplicateObject")}
                          onClick={() => duplicateObject(o.id)}
                        >
                          <Glyph name="duplicate" size={13} />
                        </button>
                        <button
                          title={t("mmDeleteObject")}
                          onClick={() => removeObject(o.id)}
                        >
                          <Glyph name="trash" size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="mm-layers-tab">
                  <div className="mm-layers-header">
                    <span>
                      {doc.layers.length}/{MAX_LAYERS}
                    </span>
                    <div className="mm-add-layer-wrap" ref={layerMenuRef}>
                      <button
                        className="mm-add-layer"
                        onClick={() => setShowLayerMenu((v) => !v)}
                        aria-expanded={showLayerMenu}
                      >
                        <Glyph name="plus" size={14} />
                        {t("mmAddLayer")}
                      </button>
                      {showLayerMenu && (
                        <div className="mm-edit-menu mm-layer-menu">
                          <MenuRow
                            label={t("mmAddLandLayer")}
                            icon="land"
                            onClick={() => {
                              addLayer("land");
                              setShowLayerMenu(false);
                            }}
                          />
                          <MenuRow
                            label={t("mmAddWaterLayer")}
                            icon="water"
                            onClick={() => {
                              addLayer("water");
                              setShowLayerMenu(false);
                            }}
                          />
                          <MenuRow
                            label={t("mmAddCustomLayer")}
                            icon="layers"
                            onClick={() => {
                              addLayer("custom");
                              setShowLayerMenu(false);
                            }}
                          />
                          <MenuRow
                            label={t("mmAddFolder")}
                            icon="folder"
                            onClick={() => {
                              addFolder();
                              setShowLayerMenu(false);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                  <LayerTree
                    project={doc}
                    activeLayerId={active?.id}
                    activeFolderId={activeFolder?.id ?? null}
                    onPickLayer={pickLayer}
                    onPickFolder={setActiveFolderId}
                    onLayer={updateLayer}
                    onFolder={(id, patch) =>
                      setProject((p) => patchFolder(p, id, patch))
                    }
                    onMove={(id, target, where) =>
                      setProject((p) => moveNode(p, id, target, where))
                    }
                    onStep={(id, delta) =>
                      setProject((p) => stepNode(p, id, delta))
                    }
                    onRemove={removeLayers}
                    onDissolve={(id) =>
                      setProject((p) => dissolveFolder(p, id))
                    }
                    t={t}
                  />
                  {activeFolder && (
                    <div className="mm-layer-opacity">
                      <Slider
                        label={t("mmFolderOpacity")}
                        defaultValue={1}
                        value={activeFolder.opacity}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(opacity) =>
                          setProject(
                            (p) => patchFolder(p, activeFolder.id, { opacity }),
                            `folder-opacity:${activeFolder.id}`,
                          )
                        }
                        format={(v) => `${Math.round(v * 100)}%`}
                      />
                    </div>
                  )}
                  {active && !activeFolder && (
                    <div className="mm-layer-opacity">
                      <Slider
                        label={t("mmLayerOpacity")}
                        defaultValue={1}
                        value={ownOpacity}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(v) => updateLayer(active.id, { opacity: v })}
                        format={(v) => `${Math.round(v * 100)}%`}
                      />
                    </div>
                  )}
                  {active && !activeFolder && (
                    <LayerStampSettings
                      layer={active}
                      onChange={(patch) => updateLayer(active.id, patch)}
                      t={t}
                    />
                  )}
                  {landTarget && (
                    <div ref={coastPanelRef}>
                      <CoastEffectPanel
                        layer={landTarget}
                        t={t}
                        mapWidthPx={project.width}
                        busy={coastBusy.has(landTarget.id)}
                        onChange={(coast) =>
                          updateLayer(landTarget.id, { coast })
                        }
                      />
                    </div>
                  )}
                </div>
              )}
            </aside>
          </div>
          {controlsOpen && (
            <ControlsDialog t={t} onClose={() => setControlsOpen(false)} />
          )}
          {exportOpen && (
            <ExportImageDialog
              t={t}
              name={project.name}
              width={project.width}
              height={project.height}
              maxPx={exportMaxPx}
              onExport={exportImage}
              onLocked={() => setExportLimit(exportMaxPx)}
              onClose={() => setExportOpen(false)}
            />
          )}
          {exportLimit !== null && (
            <UpgradeDialog
              limit="export_px"
              planCode={user?.plan.code ?? "explorer"}
              max={exportLimit}
              title={t("exLimitTitle")}
              message={t(user ? "exLimitText" : "exLimitGuest", {
                plan: t(`acPlan_${user?.plan.code ?? "explorer"}`),
                px: exportLimit.toLocaleString(),
              })}
              onClose={() => setExportLimit(null)}
            />
          )}
          {lineLib.limitPrompt && user && (
            <UpgradeDialog
              limit="line_styles"
              planCode={lineLib.limitPrompt.plan ?? user.plan.code}
              max={lineLib.limitPrompt.max ?? lineLib.max}
              used={lineLib.own.length}
              title={t("lnLimitTitle")}
              message={t("lnLimitText", {
                plan: t(`acPlan_${lineLib.limitPrompt.plan ?? user.plan.code}`),
                max: lineLib.limitPrompt.max ?? lineLib.max,
              })}
              onClose={lineLib.closeLimitPrompt}
            />
          )}
          {shapeLib.limitPrompt && user && (
            <UpgradeDialog
              limit="shape_styles"
              planCode={shapeLib.limitPrompt.plan ?? user.plan.code}
              max={shapeLib.limitPrompt.max ?? shapeLib.max}
              used={shapeLib.own.length}
              title={t("shLimitTitle")}
              message={t("shLimitText", {
                plan: t(
                  `acPlan_${shapeLib.limitPrompt.plan ?? user.plan.code}`,
                ),
                max: shapeLib.limitPrompt.max ?? shapeLib.max,
              })}
              onClose={shapeLib.closeLimitPrompt}
            />
          )}
          {textLib.limitPrompt && user && (
            <UpgradeDialog
              limit="text_styles"
              planCode={textLib.limitPrompt.plan ?? user.plan.code}
              max={textLib.limitPrompt.max ?? textLib.max}
              used={textLib.own.length}
              title={t("txLimitTitle")}
              message={t("txLimitText", {
                plan: t(`acPlan_${textLib.limitPrompt.plan ?? user.plan.code}`),
                max: textLib.limitPrompt.max ?? textLib.max,
              })}
              onClose={textLib.closeLimitPrompt}
            />
          )}
          {sync.conflict && (
            <ConflictDialog
              busy={sync.resolving}
              error={sync.resolveError}
              onChoose={(c) => void sync.resolveConflict(c)}
            />
          )}
          {revisionsOpen && cloud && !sync.conflict && (
            <RevisionsDialog
              mapId={cloud.id}
              name={project.name}
              saved={sync.status === "saved"}
              onSaveNow={sync.saveNow}
              onRestore={restoreRevision}
              onClose={() => setRevisionsOpen(false)}
            />
          )}

          {contextMenu && (
            <div
              ref={contextMenuRef}
              className="mm-edit-menu mm-context-menu"
              style={{ left: contextMenu.x, top: contextMenu.y }}
            >
              {singleText && (
                <>
                  <MenuRow
                    label={t("txEditInline")}
                    shortcut={shortcutLabel("text.edit", keys)}
                    icon="text"
                    onClick={() => {
                      editTextInline(singleText.id);
                      setContextMenu(null);
                    }}
                  />
                  {singleText.curveMode === "path" && singleText.path && (
                    <MenuRow
                      label={t("txEditPath")}
                      shortcut={shortcutLabel("line.editNodes", keys)}
                      icon="editNodes"
                      onClick={() => {
                        setPathEdit({ id: singleText.id, sel: [] });
                        setContextMenu(null);
                      }}
                    />
                  )}
                  {singleText.attach && (
                    <MenuRow
                      label={t("txDetach")}
                      onClick={() => {
                        patchTexts([singleText.id], () => ({ attach: null }));
                        setContextMenu(null);
                      }}
                    />
                  )}
                  <div className="mm-menu-divider" />
                </>
              )}
              {selectedTexts.length > 0 &&
                selectedTexts.length === selectedObjs.length && (
                  <>
                    {singleText && (
                      <MenuRow
                        label={t("txCopyStyle")}
                        onClick={() => {
                          copyTextStyle(singleText);
                          setContextMenu(null);
                        }}
                      />
                    )}
                    <MenuRow
                      label={t("txPasteStyle")}
                      onClick={() => {
                        pasteTextStyle(selectedTexts.map((o) => o.id));
                        setContextMenu(null);
                      }}
                    />
                    <div className="mm-menu-divider" />
                  </>
                )}
              {attachPair && (
                <>
                  <MenuRow
                    label={t("txAttachPair")}
                    icon="stamp"
                    onClick={() => {
                      patchTexts([attachPair.text.id], (cur) => ({
                        attach: attachTo(
                          cur,
                          attachPair.stamp.id,
                          attachPair.stamp,
                        ),
                      }));
                      setContextMenu(null);
                    }}
                  />
                  <div className="mm-menu-divider" />
                </>
              )}
              {selectedShapes.length === 1 && selectedObjs.length === 1 && (
                <>
                  <MenuRow
                    label={t("lnEditNodes")}
                    shortcut={shortcutLabel("line.editNodes", keys)}
                    icon="editNodes"
                    onClick={() => {
                      startShapeEdit(selectedShapes[0]);
                      setContextMenu(null);
                    }}
                  />
                  <MenuRow
                    label={t("shDrawDoors")}
                    shortcut={shortcutLabel("shape.doors", keys)}
                    icon="door"
                    onClick={() => {
                      const o = selectedShapes[0];
                      selectTool("shape");
                      setShapeTool((st) => ({ ...st, draw: "doors" }));
                      selectOnly(o.id);
                      setDoorEdit({ id: o.id, portal: null });
                      setContextMenu(null);
                    }}
                  />
                  {selectedShapes[0].parts.length > 1 && (
                    <>
                      <MenuRow
                        label={t("shFlatten")}
                        icon="flatten"
                        onClick={() => {
                          flattenShape(selectedShapes[0]);
                          setContextMenu(null);
                        }}
                      />
                      <MenuRow
                        label={t("shRelease")}
                        icon="release"
                        onClick={() => {
                          releaseShape(selectedShapes[0]);
                          setContextMenu(null);
                        }}
                      />
                    </>
                  )}
                  {selectedShapes[0].parts.length === 1 &&
                    !isGroup(selectedShapes[0].parts[0]) && (
                      <MenuRow
                        label={t("shToLine")}
                        icon="line"
                        onClick={() => {
                          shapeToLine(selectedShapes[0]);
                          setContextMenu(null);
                        }}
                      />
                    )}
                  <div className="mm-menu-divider" />
                </>
              )}
              {selectedShapes.length >= 2 &&
                selectedShapes.length === selectedObjs.length && (
                  <>
                    {(["add", "subtract", "intersect", "exclude"] as const).map(
                      (op) => (
                        <MenuRow
                          key={op}
                          label={t(`shCombine_${op}`)}
                          icon={COMBINE_GLYPH[op]}
                          onClick={() => {
                            combineSelectedShapes(op);
                            setContextMenu(null);
                          }}
                        />
                      ),
                    )}
                    <div className="mm-menu-divider" />
                  </>
                )}
              {singleLine && singleLine.closed && (
                <MenuRow
                  label={t("shFromLine")}
                  icon="shape"
                  onClick={() => {
                    lineToShape(singleLine);
                    setContextMenu(null);
                  }}
                />
              )}
              {lineActions && singleLine && (
                <MenuRow
                  label={t("txAlongLine")}
                  icon="text"
                  onClick={() => {
                    addTextAlongLine(singleLine);
                    setContextMenu(null);
                  }}
                />
              )}
              {lineActions && (
                <>
                  <MenuRow
                    label={t("lnEditNodes")}
                    shortcut={shortcutLabel("line.editNodes", keys)}
                    icon="editNodes"
                    onClick={() => {
                      lineActions.onEditNodes();
                      setContextMenu(null);
                    }}
                  />
                  <MenuRow
                    label={t("lnReverse")}
                    icon="reverse"
                    onClick={() => {
                      lineActions.onReverse();
                      setContextMenu(null);
                    }}
                  />
                  <MenuRow
                    label={t(lineActions.closed ? "lnOpenPath" : "lnClosePath")}
                    icon="closePath"
                    disabled={!lineActions.canClose}
                    onClick={() => {
                      lineActions.onToggleClosed();
                      setContextMenu(null);
                    }}
                  />
                  <div className="mm-menu-divider" />
                </>
              )}
              <MenuRow
                label={t("mmDuplicateObject")}
                shortcut={shortcutLabel("edit.duplicate", keys)}
                disabled={!selectedObjs.length}
                onClick={() => {
                  duplicateObjects(selectedIds);
                  setContextMenu(null);
                }}
              />
              <MenuRow
                label={t("mmCopyObject")}
                shortcut={shortcutLabel("edit.copy", keys)}
                disabled={!selectedObjs.length}
                onClick={() => {
                  copySelection();
                  setContextMenu(null);
                }}
              />
              <MenuRow
                label={t("mmPasteObject")}
                shortcut={shortcutLabel("edit.paste", keys)}
                disabled={!hasClipboard}
                onClick={() => {
                  pasteClipboard();
                  setContextMenu(null);
                }}
              />
              <MenuRow
                label={t("mmDeleteObject")}
                shortcut={shortcutLabel("edit.delete", keys)}
                disabled={!selectedObjs.length}
                onClick={() => {
                  removeObjects(selectedIds);
                  setContextMenu(null);
                }}
              />
              <div className="mm-menu-divider" />
              <MenuRow
                label={t("mmGroup")}
                shortcut={shortcutLabel("edit.group", keys)}
                disabled={selectedObjs.length < 2}
                onClick={() => {
                  groupSelection();
                  setContextMenu(null);
                }}
              />
              <MenuRow
                label={t("mmUngroup")}
                shortcut={shortcutLabel("edit.ungroup", keys)}
                disabled={!selectedObjs.some((o) => o.group)}
                onClick={() => {
                  ungroupSelection();
                  setContextMenu(null);
                }}
              />
              <MenuRow
                label={t("mmLockObjects")}
                disabled={!selectedObjs.length}
                onClick={() => {
                  setObjectFlags(selectedIds, { locked: true });
                  setContextMenu(null);
                }}
              />
              <MenuRow
                label={t("mmHideObjects")}
                disabled={!selectedObjs.length}
                onClick={() => {
                  setObjectFlags(selectedIds, { hidden: true });
                  setContextMenu(null);
                }}
              />
              {user && (
                <MenuRow
                  label={t("stSaveAsStamp")}
                  disabled={!selectedObjs.length}
                  onClick={() => {
                    void saveSelectionAsStamp();
                    setContextMenu(null);
                  }}
                />
              )}
              <div className="mm-menu-divider" />
              <MenuRow
                label={t("mmBringToFront")}
                shortcut={shortcutLabel("arrange.front", keys)}
                disabled={!selectedObjs.length}
                onClick={() => {
                  reorderObjects(selectedIds, "front");
                  setContextMenu(null);
                }}
              />
              <MenuRow
                label={t("mmBringForward")}
                disabled={selectedObjs.length !== 1}
                onClick={() => {
                  if (selectedObj) reorderObject(selectedObj.id, "forward");
                  setContextMenu(null);
                }}
              />
              <MenuRow
                label={t("mmSendBackward")}
                disabled={selectedObjs.length !== 1}
                onClick={() => {
                  if (selectedObj) reorderObject(selectedObj.id, "backward");
                  setContextMenu(null);
                }}
              />
              <MenuRow
                label={t("mmSendToBack")}
                shortcut={shortcutLabel("arrange.back", keys)}
                disabled={!selectedObjs.length}
                onClick={() => {
                  reorderObjects(selectedIds, "back");
                  setContextMenu(null);
                }}
              />
            </div>
          )}
        </div>
      </StampUsageContext.Provider>
    </TextureUsageContext.Provider>
  );
}
