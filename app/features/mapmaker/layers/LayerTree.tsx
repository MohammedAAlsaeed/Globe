"use client";
/**
 * The Layers tab's list: layers and folders, top of the map first. Rows are
 * dragged by their grip (mouse, pen or finger) next to other rows or into
 * folders; the arrows do the same a step at a time.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Glyph } from "../glyphs";
import { useStoredState } from "../hooks/useStoredState";
import type { MMFolder, MMLayer, MMProject } from "../types";
import {
  folderLayers,
  layerTree,
  type DropWhere,
  type TreeNode,
} from "./folders";

type T = (k: string, opts?: Record<string, unknown>) => string;
type Drop = { id: string; where: DropWhere };

/** Closed folders: how the list looks on this device, not part of the map. */
const CLOSED_KEY = "mm-closed-folders";
function loadClosed(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function saveClosed(ids: string[]) {
  try {
    localStorage.setItem(CLOSED_KEY, JSON.stringify(ids.slice(-500)));
  } catch {}
}

export function LayerTree({
  project,
  activeLayerId,
  activeFolderId,
  onPickLayer,
  onPickFolder,
  onLayer,
  onFolder,
  onMove,
  onStep,
  onRemove,
  onDissolve,
  t,
}: {
  /** The map as saved: each layer's and folder's own eye and lock. */
  project: MMProject;
  activeLayerId: string | undefined;
  activeFolderId: string | null;
  onPickLayer: (id: string) => void;
  onPickFolder: (id: string) => void;
  onLayer: (id: string, patch: Partial<MMLayer>) => void;
  onFolder: (id: string, patch: Partial<MMFolder>) => void;
  onMove: (id: string, target: string | null, where: DropWhere) => void;
  onStep: (id: string, delta: 1 | -1) => void;
  onRemove: (id: string) => void;
  onDissolve: (id: string) => void;
  t: T;
}) {
  const root = useMemo(() => layerTree(project), [project]);
  const [closed, setClosed] = useStoredState(loadClosed, saveClosed);
  const toggle = (id: string) =>
    setClosed((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  // ---- Dragging a row by its grip ----
  const listRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; drop: Drop | null } | null>(
    null,
  );
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);
  function dropAt(id: string, x: number, y: number): Drop | null {
    const row = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>("[data-node]");
    if (!row || !listRef.current?.contains(row)) return null;
    // Not onto itself, nor into what is being dragged.
    if (row.closest(`[data-tree="${CSS.escape(id)}"]`)) return null;
    const box = row.getBoundingClientRect(),
      f = (y - box.top) / box.height,
      folder = row.dataset.kind === "folder";
    return {
      id: row.dataset.node!,
      where: folder
        ? f < 0.28
          ? "above"
          : // Under an open folder's row is its inside, not what follows it.
            f > 0.72 && row.dataset.open !== "true"
            ? "below"
            : "inside"
        : f < 0.5
          ? "above"
          : "below",
    };
  }
  function startDrag(e: React.PointerEvent, id: string) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    stopDrag.current?.();
    let drop: Drop | null = null;
    const scroller = listRef.current?.closest<HTMLElement>(".mm-layers-tab");
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      if (scroller) {
        const box = scroller.getBoundingClientRect();
        if (ev.clientY < box.top + 28) scroller.scrollTop -= 10;
        else if (ev.clientY > box.bottom - 28) scroller.scrollTop += 10;
      }
      drop = dropAt(id, ev.clientX, ev.clientY);
      setDrag({ id, drop });
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      stopDrag.current = null;
      setDrag(null);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      end();
      if (drop) onMove(id, drop.id, drop.where);
    };
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId === e.pointerId) end();
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      end();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    stopDrag.current = end;
    setDrag({ id, drop: null });
  }
  const dropClass = (id: string) =>
    drag?.drop?.id === id ? ` drop-${drag.drop.where}` : "";

  const iconButton = (
    glyph: string,
    title: string,
    onClick: () => void,
    extra: { size?: number; disabled?: boolean; pressed?: boolean } = {},
  ) => (
    <button
      type="button"
      className="mm-layer-icon"
      title={title}
      aria-label={title}
      aria-pressed={extra.pressed}
      disabled={extra.disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <Glyph name={glyph} size={extra.size ?? 13} />
    </button>
  );
  const grip = (id: string) => (
    <span
      className="mm-layer-grip"
      title={t("mmDragLayer")}
      onPointerDown={(e) => startDrag(e, id)}
      onClick={(e) => e.stopPropagation()}
    >
      <Glyph name="grip" size={12} />
    </span>
  );
  const nameInput = (
    id: string,
    name: string,
    pick: () => void,
    rename: (name: string) => void,
    label: string,
  ) => (
    <input
      className="mm-layer-name"
      key={id + name}
      defaultValue={name}
      maxLength={60}
      dir="auto"
      title={name}
      aria-label={label}
      onClick={(e) => {
        // Editing a name also picks its row.
        e.stopPropagation();
        pick();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={(e) => {
        if (e.target.value !== name) rename(e.target.value);
      }}
    />
  );

  /** `off`: inside a hidden folder. `held`: inside a locked one. */
  function rows(list: TreeNode[], off: boolean, held: boolean) {
    return [...list].reverse().map((n) => {
      if (n.kind === "layer") {
        const l = n.layer;
        return (
          <div key={l.id} data-tree={l.id}>
            <div
              data-node={l.id}
              data-kind="layer"
              className={`mm-layer-row${activeLayerId === l.id ? " active" : ""}${off || !l.visible ? " off" : ""}${drag?.id === l.id ? " dragging" : ""}${dropClass(l.id)}`}
              onClick={() => onPickLayer(l.id)}
            >
              {grip(l.id)}
              {l.role && l.role !== "custom" && (
                <span
                  className={`mm-layer-role mm-role-${l.role}`}
                  title={t(l.role === "water" ? "mmLayerWater" : "mmLayerLand")}
                >
                  <Glyph name={l.role} size={12} />
                </span>
              )}
              {iconButton(
                l.visible ? "eye" : "eyeOff",
                t("mmVisible"),
                () => onLayer(l.id, { visible: !l.visible }),
                { size: 14, pressed: l.visible },
              )}
              {iconButton(
                l.locked || held ? "lock" : "unlock",
                held ? t("mmFolderLocks") : t("mmLocked"),
                () => onLayer(l.id, { locked: !l.locked }),
                { size: 14, pressed: l.locked, disabled: held },
              )}
              {nameInput(
                l.id,
                l.name,
                () => onPickLayer(l.id),
                (name) => onLayer(l.id, { name }),
                t("mmLayerDefaultName"),
              )}
              <small>{l.objects.length}</small>
              <span className="mm-layer-more">
                {iconButton("up", t("mmMoveUp"), () => onStep(l.id, 1))}
                {iconButton("down", t("mmMoveDown"), () => onStep(l.id, -1))}
                {iconButton("trash", t("mmRemoveLayer"), () => onRemove(l.id), {
                  disabled: project.layers.length <= 1,
                })}
              </span>
            </div>
          </div>
        );
      }
      const f = n.folder,
        open = !closed.includes(f.id),
        count = folderLayers(project, f.id).length;
      return (
        <div key={f.id} data-tree={f.id}>
          <div
            data-node={f.id}
            data-kind="folder"
            data-open={open}
            className={`mm-layer-row mm-folder-row${activeFolderId === f.id ? " active" : ""}${off || !f.visible ? " off" : ""}${drag?.id === f.id ? " dragging" : ""}${dropClass(f.id)}`}
            onClick={() => onPickFolder(f.id)}
          >
            {grip(f.id)}
            <button
              type="button"
              className={`mm-layer-icon mm-folder-toggle${open ? " open" : ""}`}
              aria-expanded={open}
              aria-label={t(open ? "mmCloseFolder" : "mmOpenFolder")}
              title={t(open ? "mmCloseFolder" : "mmOpenFolder")}
              onClick={(e) => {
                e.stopPropagation();
                toggle(f.id);
              }}
            >
              <Glyph name="chevronDown" size={12} />
              <Glyph name="folder" size={14} />
            </button>
            {iconButton(
              f.visible ? "eye" : "eyeOff",
              t("mmVisible"),
              () => onFolder(f.id, { visible: !f.visible }),
              { size: 14, pressed: f.visible },
            )}
            {iconButton(
              f.locked || held ? "lock" : "unlock",
              held ? t("mmFolderLocks") : t("mmLocked"),
              () => onFolder(f.id, { locked: !f.locked }),
              { size: 14, pressed: f.locked, disabled: held },
            )}
            {nameInput(
              f.id,
              f.name,
              () => onPickFolder(f.id),
              (name) => onFolder(f.id, { name }),
              t("mmFolder"),
            )}
            <small>{count}</small>
            <span className="mm-layer-more">
              {iconButton("up", t("mmMoveUp"), () => onStep(f.id, 1))}
              {iconButton("down", t("mmMoveDown"), () => onStep(f.id, -1))}
              {iconButton("ungroup", t("mmDissolveFolder"), () =>
                onDissolve(f.id),
              )}
              {iconButton("trash", t("mmRemoveFolder"), () => onRemove(f.id), {
                disabled: count >= project.layers.length,
              })}
            </span>
          </div>
          {open && (
            <div className="mm-folder-body">
              {n.children.length ? (
                rows(n.children, off || !f.visible, held || f.locked)
              ) : (
                <p className="mm-folder-empty">{t("mmFolderEmpty")}</p>
              )}
            </div>
          )}
        </div>
      );
    });
  }

  return (
    <div
      ref={listRef}
      className={`mm-layer-list${drag ? " dragging-row" : ""}`}
    >
      {rows(root, false, false)}
      <div className="mm-layer-row mm-base-row">
        <Glyph name="eye" size={14} />
        <span>{t("mmBaseLayer")}</span>
      </div>
    </div>
  );
}
