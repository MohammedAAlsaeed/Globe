"use client";
/**
 * The Stamp Catalog's parts for the person's own shelf (see ./shelf) and for
 * pack files (see ./packIO): their branch of the hierarchy, the bar above an
 * opened collection or pack, the "Collections" box beside a stamp, the state
 * of an import — and the large preview, whose variants the wheel turns.
 */
import { useEffect, useRef, useState } from "react";
import { Glyph } from "../glyphs";
import { StampThumb } from "./StampThumb";
import { clearImport, useImport } from "./packIO";
import {
  MAX_COLLECTIONS,
  MAX_COLLECTION_NAME,
  addCollection,
  removeCollection,
  renameCollection,
  toggleInCollection,
  type StampCollection,
} from "./shelf";

type T = (key: string, opts?: Record<string, unknown>) => string;

/** What the hierarchy shows of the shelf (null: the packs are browsed). */
export type ShelfNode =
  | { kind: "recent" }
  | { kind: "favorites" }
  | { kind: "collection"; id: string };

/** A name typed in place: Enter keeps it, Escape or leaving it drops it. */
function NameField({
  t,
  initial = "",
  label,
  onDone,
}: {
  t: T;
  initial?: string;
  label: string;
  onDone: (name: string | null) => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <form
      className="mm-stc-name"
      onSubmit={(e) => {
        e.preventDefault();
        onDone(name.trim() || null);
      }}
    >
      <input
        autoFocus
        value={name}
        maxLength={MAX_COLLECTION_NAME}
        aria-label={label}
        placeholder={label}
        onChange={(e) => setName(e.target.value)}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          onDone(null);
        }}
        onBlur={(e) => {
          if (!e.currentTarget.form?.contains(e.relatedTarget)) onDone(null);
        }}
      />
      <button
        type="submit"
        disabled={!name.trim()}
        aria-label={t("stcSaveName")}
      >
        <Glyph name="check" size={12} />
      </button>
    </form>
  );
}

export function ShelfTree({
  t,
  node,
  onNode,
  counts,
  collections,
}: {
  t: T;
  node: ShelfNode | null;
  onNode: (node: ShelfNode) => void;
  counts: {
    recent: number;
    favorites: number;
    of: (c: StampCollection) => number;
  };
  collections: StampCollection[];
}) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="mm-txc-branch mm-stc-shelf">
      <button
        className={node?.kind === "recent" ? "active" : ""}
        onClick={() => onNode({ kind: "recent" })}
      >
        <span>
          <Glyph name="history" size={12} />
          {t("stcRecent")}
        </span>
        <small>{counts.recent}</small>
      </button>
      <button
        className={node?.kind === "favorites" ? "active" : ""}
        onClick={() => onNode({ kind: "favorites" })}
      >
        <span>
          <Glyph name="star" size={12} />
          {t("stcFavorites")}
        </span>
        <small>{counts.favorites}</small>
      </button>
      <div className="mm-stc-shelf-head">
        <b>{t("stcCollections")}</b>
        <button
          title={t("stcNewCollection")}
          aria-label={t("stcNewCollection")}
          disabled={collections.length >= MAX_COLLECTIONS}
          onClick={() => setAdding(true)}
        >
          <Glyph name="plus" size={12} />
        </button>
      </div>
      {adding && (
        <NameField
          t={t}
          label={t("stcCollectionName")}
          onDone={(name) => {
            setAdding(false);
            const id = name && addCollection(name);
            if (id) onNode({ kind: "collection", id });
          }}
        />
      )}
      {collections.map((c) => (
        <button
          key={c.id}
          className={`mm-txc-pack ${node?.kind === "collection" && node.id === c.id ? "active" : ""}`}
          onClick={() => onNode({ kind: "collection", id: c.id })}
        >
          <span>
            <Glyph name="folder" size={12} />
            {c.name}
          </span>
          <small>{counts.of(c)}</small>
        </button>
      ))}
      {!collections.length && !adding && (
        <p className="mm-txc-empty-note">{t("stcNoCollections")}</p>
      )}
    </div>
  );
}

/** Above the grid while one collection (or one pack of one's own) is open. */
export function ShelfBar({
  t,
  title,
  collection,
  onRemoved,
  onExport,
}: {
  t: T;
  title: string;
  /** null: a pack (managed on the My stamps page). */
  collection: StampCollection | null;
  onRemoved: () => void;
  /** null: there is nothing in it yet. */
  onExport: (() => Promise<void>) | null;
}) {
  const [renaming, setRenaming] = useState(false),
    [sure, setSure] = useState(false),
    [busy, setBusy] = useState(false);
  return (
    <div className="mm-stc-bar">
      {collection && renaming ? (
        <NameField
          t={t}
          initial={collection.name}
          label={t("stcCollectionName")}
          onDone={(name) => {
            setRenaming(false);
            if (name) renameCollection(collection.id, name);
          }}
        />
      ) : (
        <b>{title}</b>
      )}
      {collection && !renaming && (
        <button className="mm-pill" onClick={() => setRenaming(true)}>
          <Glyph name="pen" size={12} />
          {t("stcRename")}
        </button>
      )}
      <button
        className="mm-pill"
        title={t("stcExportHint")}
        disabled={!onExport || busy}
        onClick={async () => {
          setBusy(true);
          await onExport?.();
          setBusy(false);
        }}
      >
        <Glyph name="download" size={12} />
        {t(busy ? "stcExporting" : "stcExport")}
      </button>
      {collection && (
        <button
          className={`mm-pill ${sure ? "danger" : ""}`}
          title={t("stcDeleteCollectionHint")}
          onBlur={() => setSure(false)}
          onClick={() => {
            if (!sure) return setSure(true);
            removeCollection(collection.id);
            onRemoved();
          }}
        >
          <Glyph name="trash" size={12} />
          {t(sure ? "stcDeleteSure" : "stcDeleteCollection")}
        </button>
      )}
    </div>
  );
}

/** Beside a stamp: the collections it is in. */
export function CollectionPicker({
  t,
  set,
  collections,
}: {
  t: T;
  set: string;
  collections: StampCollection[];
}) {
  const [adding, setAdding] = useState(false);
  return (
    <div
      className="mm-stc-picker"
      role="group"
      aria-label={t("stcCollections")}
    >
      <span className="mm-tx-label">{t("stcCollections")}</span>
      <div>
        {collections.map((c) => {
          const inside = c.sets.includes(set);
          return (
            <button
              key={c.id}
              className={`mm-pill ${inside ? "selected" : ""}`}
              aria-pressed={inside}
              onClick={() => toggleInCollection(c.id, set)}
            >
              <Glyph name={inside ? "check" : "plus"} size={11} />
              {c.name}
            </button>
          );
        })}
        {!adding && collections.length < MAX_COLLECTIONS && (
          <button className="mm-pill" onClick={() => setAdding(true)}>
            <Glyph name="folder" size={11} />
            {t("stcNewCollection")}
          </button>
        )}
      </div>
      {adding && (
        <NameField
          t={t}
          label={t("stcCollectionName")}
          onDone={(name) => {
            setAdding(false);
            if (name) addCollection(name, [set]);
          }}
        />
      )}
    </div>
  );
}

/** How an import is going, or how it went. */
export function ImportNote({
  t,
  onShow,
}: {
  t: T;
  /** Opens what was imported: a collection, or (null) one's own packs. */
  onShow: (collection: string | null) => void;
}) {
  const state = useImport();
  if (!state) return null;
  const partly =
    state.kind === "error" && state.done > 0
      ? ` ${t("stcImportPartly", { done: state.done, total: state.total })}`
      : "";
  return (
    <div
      className={`mm-stc-import ${state.kind === "error" ? "warn" : ""}`}
      role={state.kind === "error" ? "alert" : "status"}
    >
      <span>
        {state.kind === "busy"
          ? `${t("stcImporting", { done: state.done, total: state.total })}${state.waiting ? ` ${t("stcImportWaiting")}` : ""}`
          : state.kind === "done"
            ? `${t("stcImported", { name: state.name })}${state.missing ? ` ${t("stcImportMissing", { n: state.missing })}` : ""}`
            : `${t(`stcImportError_${state.problem}`)}${partly}`}
      </span>
      {state.kind === "done" && (
        <button
          className="mm-pill selected"
          onClick={() => {
            onShow(state.collection);
            clearImport();
          }}
        >
          {t("stcImportShow")}
        </button>
      )}
      {state.kind !== "busy" && (
        <button
          className="mm-pill"
          onClick={clearImport}
          aria-label={t("close")}
        >
          <Glyph name="close" size={11} />
        </button>
      )}
    </div>
  );
}

/** A stamp, large; the wheel over it goes through its variants. */
export function BigPreview({
  asset,
  full,
  onStep,
  hint,
}: {
  asset: string;
  full: boolean;
  /** null: it has only one. */
  onStep: ((by: 1 | -1) => void) | null;
  hint?: string;
}) {
  const box = useRef<HTMLDivElement>(null),
    step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
  });
  useEffect(() => {
    // A native listener: React's can't stop the column from scrolling.
    const el = box.current!;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (!step.current || !e.deltaY) return;
      e.preventDefault();
      if (e.timeStamp - last < 80) return;
      last = e.timeStamp;
      step.current(e.deltaY > 0 ? 1 : -1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  return (
    <div className="mm-stc-big" ref={box} title={onStep ? hint : undefined}>
      <StampThumb asset={asset} size={256} full={full} />
    </div>
  );
}
