import type React from "react";
import type {
  MMLayer,
  MMLine,
  MMObject,
  MMProject,
  MMShape,
  PaintPoint,
} from "./types";
import { prefersReducedMotion, type ControlSettings } from "./controls";
import { pressed, type Bindings, type ShortcutId } from "./shortcuts";
import { stampSet } from "./stamps/catalog";
import type { StampToolState } from "./stamps/state";
import { SHAPE_COMBINES, type ShapeToolState } from "./shapes/state";
import type { LineToolState } from "./lines/state";
import type { LineNode } from "./lines/geometry";
import type { BrushState } from "./brush/state";
import type { LandToolState } from "./brush/land";
import type { GlobeView } from "./globe/view";
import type { ViewNavigation } from "./hooks/useViewNavigation";
import { TOOLS, type Tool } from "./tools";

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;
type NodeEdit = { id: string; sel: number[] } | null;
type ShapeEdit = { id: string; part: string | null; sel: number[] } | null;
type DoorEdit = { id: string; portal: string | null } | null;

/**
 * What a keyboard shortcut can read and do in the editor: its state as of
 * the latest render, and the same actions its menus and toolbars use.
 */
export interface EditorKeyContext {
  // ---- What is going on ----
  tool: Tool;
  project: MMProject;
  active: MMLayer | undefined;
  selectedIds: string[];
  selectedObjs: MMObject[];
  selectedObj: MMObject | undefined;
  selectedLines: MMLine[];
  selectedShapes: MMShape[];
  keys: Bindings;
  ctl: ControlSettings;
  nav: ViewNavigation;
  fitScale: number;
  spaceHeld: boolean;
  controlsOpen: boolean;
  stampCatalog: "pick" | "replace" | null;
  stampTool: StampToolState;
  lineTool: LineToolState;
  shapeTool: ShapeToolState;
  penDraft: LineNode[] | null;
  polyDraft: PaintPoint[] | null;
  nodeEdit: NodeEdit;
  shapeEdit: ShapeEdit;
  doorEdit: DoorEdit;
  doorShape: MMShape | null;
  sync: { saveNow: () => void };
  canPaste: () => boolean;
  stampStepsActive: () => boolean;
  // ---- Actions ----
  undo: () => void;
  redo: () => void;
  selectTool: (next: Tool) => void;
  cancelDrafts: () => void;
  cancelGesture: () => boolean;
  copySelection: () => void;
  pasteClipboard: () => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  duplicateObjects: (ids: string[]) => void;
  removeObjects: (ids: string[]) => void;
  reorderObjects: (ids: string[], dir: "front" | "back") => void;
  nudgeSelection: (dx: number, dy: number) => void;
  editTextInline: (id: string) => void;
  finishPen: (closeIt: boolean) => void;
  commitPolygon: () => void;
  removeEditedNodes: () => void;
  removeShapeNodes: () => void;
  removeDoor: () => void;
  toggleNodeEdit: (id: string) => void;
  toggleShapeEdit: (o: MMShape) => void;
  changeLineTool: (next: LineToolState) => void;
  changeShapeTool: (next: ShapeToolState) => void;
  scaleLineWidth: (k: number) => void;
  scaleShapeStroke: (k: number) => void;
  scaleStamps: (k: number) => void;
  turnStamps: (deg: number) => void;
  setProject: (updater: (p: MMProject) => MMProject, coalesce?: string) => void;
  setGlobeView: (
    patch: Partial<GlobeView> | ((v: GlobeView) => Partial<GlobeView>),
  ) => void;
  setSelectedIds: SetState<string[]>;
  setSpaceHeld: SetState<boolean>;
  setControlsOpen: SetState<boolean>;
  setHandMode: SetState<boolean>;
  setAttachPick: SetState<string | null>;
  setContextMenu: SetState<{
    x: number;
    y: number;
    targetId: string | null;
  } | null>;
  setPenDraft: SetState<LineNode[] | null>;
  setNodeEdit: SetState<NodeEdit>;
  setPathEdit: SetState<NodeEdit>;
  setShapeEdit: SetState<ShapeEdit>;
  setDoorEdit: SetState<DoorEdit>;
  setStampCatalog: SetState<"pick" | "replace" | null>;
  setStampTool: SetState<StampToolState>;
  setBrushState: SetState<BrushState>;
  setLandTool: SetState<LandToolState>;
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

/**
 * The editor's keyboard shortcuts: one key press, acted on or let through.
 *
 * Every key comes from the shortcut table (./shortcuts), which the Controls
 * dialog lets people change. Earlier rules win, so the order matters: drafts
 * and node edits take Delete and Backspace before whole objects do.
 */
export function handleEditorKey(e: KeyboardEvent, c: EditorKeyContext): void {
  const target = e.target as HTMLElement | null,
    tag = target?.tagName;
  if (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target?.isContentEditable
  )
    return;
  // The controls dialog takes the keyboard (it records new shortcuts).
  if (c.controlsOpen) return;
  // So do the Texture and Stamp catalogs while open.
  if (target?.closest?.(".mm-txc") || c.stampCatalog) return;
  // Every key below comes from the shortcut table (./shortcuts), so the
  // texts that name keys, and custom shortcuts later on, always agree.
  const is = (id: ShortcutId) => pressed(e, id, c.keys);
  if (is("view.pan") && c.ctl.spacePan) {
    e.preventDefault();
    if (!c.spaceHeld) c.setSpaceHeld(true);
    return;
  }
  // ---- The view ----
  if (is("help.controls")) {
    e.preventDefault();
    c.setControlsOpen(true);
    return;
  }
  if (is("view.zoomIn") || is("view.zoomOut")) {
    e.preventDefault();
    c.nav.zoomAt(is("view.zoomIn") ? 1.25 : 1 / 1.25, null, {
      smooth: c.ctl.smoothZoom && !prefersReducedMotion(),
    });
    return;
  }
  if (is("view.fit")) {
    e.preventDefault();
    c.nav.fit();
    return;
  }
  if (is("view.actual")) {
    e.preventDefault();
    c.nav.zoomTo(1 / c.fitScale);
    return;
  }
  if (is("view.hand")) {
    e.preventDefault();
    c.setHandMode((h) => !h);
    return;
  }
  if (is("view.grid")) {
    e.preventDefault();
    c.setProject((p) => ({ ...p, snapToGrid: !p.snapToGrid }));
    return;
  }
  if (is("view.globeGuides")) {
    e.preventDefault();
    c.setGlobeView((v) => ({ guides: !v.guides }));
    return;
  }
  if (is("view.globe")) {
    e.preventDefault();
    c.setGlobeView((v) => ({ panel: !v.panel }));
    return;
  }
  if (is("edit.undo")) {
    e.preventDefault();
    c.undo();
    return;
  }
  if (is("edit.redo")) {
    e.preventDefault();
    c.redo();
    return;
  }
  if (is("file.save")) {
    e.preventDefault();
    c.sync.saveNow();
    return;
  }
  if (is("edit.copy") && c.selectedObjs.length) {
    e.preventDefault();
    c.copySelection();
    return;
  }
  if (is("edit.group") && c.selectedIds.length) {
    e.preventDefault();
    c.groupSelection();
    return;
  }
  if (is("edit.ungroup") && c.selectedIds.length) {
    e.preventDefault();
    c.ungroupSelection();
    return;
  }
  if (is("edit.paste") && c.canPaste()) {
    e.preventDefault();
    c.pasteClipboard();
    return;
  }
  if (is("arrange.front") && c.selectedIds.length) {
    e.preventDefault();
    c.reorderObjects(c.selectedIds, "front");
    return;
  }
  if (is("arrange.back") && c.selectedIds.length) {
    e.preventDefault();
    c.reorderObjects(c.selectedIds, "back");
    return;
  }
  // ---- Line Tool: Pen and Edit Nodes keys come before object deletion ----
  if (c.penDraft && is("line.removeLast")) {
    e.preventDefault();
    if (c.penDraft.length <= 1) c.cancelDrafts();
    else c.setPenDraft(c.penDraft.slice(0, -1));
    return;
  }
  if (c.penDraft && is("line.finish")) {
    e.preventDefault();
    c.finishPen(false);
    return;
  }
  if (c.nodeEdit && c.nodeEdit.sel.length && is("line.removeLast")) {
    e.preventDefault();
    c.removeEditedNodes();
    return;
  }
  // ---- Shape Tool: nodes and doors come before object deletion ----
  if (c.shapeEdit && c.shapeEdit.sel.length && is("line.removeLast")) {
    e.preventDefault();
    c.removeShapeNodes();
    return;
  }
  if (c.doorShape && c.doorEdit?.portal && is("edit.delete")) {
    e.preventDefault();
    c.removeDoor();
    return;
  }
  if (
    c.tool === "shape" &&
    c.shapeTool.draw !== "edit" &&
    c.shapeTool.draw !== "doors" &&
    c.selectedIds.length &&
    is("edit.delete")
  ) {
    e.preventDefault();
    c.removeObjects(c.selectedIds);
    return;
  }
  if (c.tool === "select" && c.selectedIds.length && is("edit.delete")) {
    e.preventDefault();
    c.removeObjects(c.selectedIds);
    return;
  }
  if (is("edit.duplicate") && c.selectedIds.length) {
    e.preventDefault();
    c.duplicateObjects(c.selectedIds);
    return;
  }
  if (is("edit.cancel")) {
    // A drag or a resize in progress goes back to where it started.
    if (c.cancelGesture()) return;
    c.cancelDrafts();
    c.setNodeEdit(null);
    c.setPathEdit(null);
    c.setAttachPick(null);
    c.setContextMenu(null);
    // A picked door lets go first; then the shape's doors and nodes.
    if (c.doorEdit?.portal) c.setDoorEdit({ ...c.doorEdit, portal: null });
    else c.setDoorEdit(null);
    c.setShapeEdit(null);
    return;
  }
  if (is("edit.selectAll")) {
    e.preventDefault();
    if (c.active)
      c.setSelectedIds(
        c.active.objects
          .filter(
            (o) =>
              o.kind !== "paint" && o.kind !== "land" && !o.hidden && !o.locked,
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
    !c.selectedIds.length &&
    !c.penDraft &&
    !c.nodeEdit &&
    !c.shapeEdit
  ) {
    e.preventDefault();
    const step = c.ctl.panStep * (e.shiftKey ? 4 : 1);
    c.nav.panBy(nudge[0] * step, nudge[1] * step);
    return;
  }
  if (
    nudge &&
    c.selectedIds.length &&
    (c.tool === "select" ||
      c.tool === "text" ||
      c.tool === "stamp" ||
      c.tool === "line" ||
      c.tool === "shape")
  ) {
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    c.nudgeSelection(
      (nudge[0] * step) / c.project.width,
      (nudge[1] * step) / c.project.height,
    );
    return;
  }
  if (
    is("text.edit") &&
    c.selectedObj?.kind === "text" &&
    (c.tool === "select" || c.tool === "text")
  ) {
    e.preventDefault();
    c.editTextInline(c.selectedObj.id);
    return;
  }
  // ---- Stamp Catalog (F) and the stamp's variants ----
  if (c.tool === "stamp" && is("stamp.catalog")) {
    e.preventDefault();
    c.setStampCatalog("pick");
    return;
  }
  if (
    c.tool === "stamp" &&
    (is("stamp.nextVariant") || is("stamp.prevVariant"))
  ) {
    const n = stampSet(c.stampTool.set)?.assets.length ?? 1;
    if (n > 1) {
      e.preventDefault();
      const step = is("stamp.nextVariant") ? 1 : -1;
      c.setStampTool((st) => ({
        ...st,
        randomVariant: false,
        variant: ((st.randomVariant ? -step : st.variant) + step + n) % n,
      }));
      return;
    }
  }
  // ---- Stamp size & direction (Alt: fine steps) ----
  if (c.stampStepsActive()) {
    const fine = e.altKey;
    if (is("stamp.bigger") || is("stamp.smaller")) {
      e.preventDefault();
      c.scaleStamps(
        is("stamp.bigger") ? (fine ? 1.01 : 1.1) : 1 / (fine ? 1.01 : 1.1),
      );
      return;
    }
    if (is("stamp.turnLeft") || is("stamp.turnRight")) {
      e.preventDefault();
      c.turnStamps(
        (is("stamp.turnRight") ? 1 : -1) * (fine ? 1 : c.ctl.rotateStep),
      );
      return;
    }
  }
  // ---- Tools ----
  const toolHit = TOOLS.find((tl) => is(`tool.${tl.key}` as ShortcutId));
  if (toolHit) {
    e.preventDefault();
    c.selectTool(toolHit.key);
    return;
  }
  // ---- Line Tool ----
  if (
    is("line.editNodes") &&
    c.selectedObj?.kind === "text" &&
    c.selectedObj.curveMode === "path" &&
    (c.tool === "select" || c.tool === "text")
  ) {
    e.preventDefault();
    const id = c.selectedObj.id;
    c.setPathEdit((cur) => (cur?.id === id ? null : { id, sel: [] }));
    return;
  }
  if (
    is("line.editNodes") &&
    c.selectedLines.length === 1 &&
    (c.tool === "select" || c.tool === "line")
  ) {
    e.preventDefault();
    c.toggleNodeEdit(c.selectedLines[0].id);
    return;
  }
  // ---- Shape Tool ----
  if (
    is("line.editNodes") &&
    c.selectedShapes.length === 1 &&
    c.selectedObjs.length === 1 &&
    (c.tool === "select" || c.tool === "shape")
  ) {
    e.preventDefault();
    if (c.tool === "shape")
      c.changeShapeTool({
        ...c.shapeTool,
        draw: c.shapeTool.draw === "edit" ? "rect" : "edit",
      });
    else c.toggleShapeEdit(c.selectedShapes[0]);
    return;
  }
  if (c.tool === "shape") {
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
      c.changeShapeTool({
        ...c.shapeTool,
        draw: mode,
        // Polygon again: polygon ⇄ star.
        ...(mode === "polygon" && c.shapeTool.draw === "polygon"
          ? { star: !c.shapeTool.star }
          : {}),
      });
      return;
    }
    if (is("shape.combine")) {
      e.preventDefault();
      const order = SHAPE_COMBINES,
        at = order.indexOf(c.shapeTool.combine);
      c.changeShapeTool({
        ...c.shapeTool,
        combine:
          order[(at + (e.shiftKey ? order.length - 1 : 1)) % order.length],
      });
      return;
    }
  }
  if (
    (c.tool === "shape" || c.selectedShapes.length > 0) &&
    (is("shape.wider") || is("shape.thinner"))
  ) {
    e.preventDefault();
    const k = e.altKey ? 1.02 : e.shiftKey ? 1.5 : 1.15;
    c.scaleShapeStroke(is("shape.wider") ? k : 1 / k);
    return;
  }
  if (
    c.tool === "line" &&
    (is("line.free") || is("line.pen") || is("line.editNodes"))
  ) {
    e.preventDefault();
    c.changeLineTool({
      ...c.lineTool,
      draw: is("line.free") ? "free" : is("line.pen") ? "pen" : "edit",
    });
    return;
  }
  if (
    (c.tool === "line" || c.selectedLines.length > 0) &&
    (is("line.wider") || is("line.thinner"))
  ) {
    e.preventDefault();
    const k = e.altKey ? 1.02 : e.shiftKey ? 1.5 : 1.15;
    c.scaleLineWidth(is("line.wider") ? k : 1 / k);
    return;
  }
  // ---- Brush and Land ----
  if (c.tool !== "brush" && c.tool !== "land") return;
  if (is("paint.erase")) {
    e.preventDefault();
    if (c.tool === "land") c.setLandTool((st) => ({ ...st, erase: !st.erase }));
    else c.setBrushState((st) => ({ ...st, erase: !st.erase }));
  } else if (is("paint.bigger") || is("paint.smaller")) {
    e.preventDefault();
    const k = is("paint.bigger") ? 1.12 : 1 / 1.12;
    if (c.tool === "land")
      c.setLandTool((st) => ({
        ...st,
        size: clamp(st.size * k, 2 / c.project.width, 0.3),
      }));
    else
      c.setBrushState((st) => ({
        ...st,
        presetId: null,
        brush: {
          ...st.brush,
          size: clamp(st.brush.size * k, 1 / c.project.width, 0.25),
        },
      }));
  } else if (is("paint.finishShape") && c.polyDraft) {
    e.preventDefault();
    c.commitPolygon();
  }
}
