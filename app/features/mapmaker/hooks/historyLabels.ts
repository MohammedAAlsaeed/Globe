/**
 * Names for undo steps ("Added stamp ×12", "Edited text “Highwatch”",
 * "Moved line"), worked out by comparing the two snapshots a step joins —
 * so no edit anywhere in the editor has to say what it is doing, and every
 * past and future change gets a name, however it was made.
 *
 * Snapshots are immutable and share whatever didn't change, so the
 * comparison only walks the layers and objects that are new objects, and
 * each pair is worked out once (cached on the later snapshot).
 */
import type { MMFolder, MMLayer, MMObject, MMProject } from "../types";

export interface StepLabel {
  /** i18n key (hs*). */
  key: string;
  vars: Record<string, string | number>;
}

/** The kind of an object as the History panel names it (hsKind_*). */
export function kindOf(o: MMObject) {
  if (o.kind === "land") return o.erase ? "water" : "land";
  if (o.kind === "paint" && o.erase) return "erasure";
  return o.kind;
}

/** The kinds of a list: one kind, or "objects" when they differ. */
function kinds(list: MMObject[]) {
  const k = new Set(list.map(kindOf));
  return k.size === 1 ? [...k][0] : "objects";
}

/** A text's words, shortened, to tell it apart in the list. */
function quote(list: MMObject[]) {
  if (list.length !== 1) return null;
  const o = list[0];
  const words =
    o.kind === "text"
      ? o.text
      : (o.kind === "line" || o.kind === "shape") && o.name
        ? o.name
        : "";
  const w = words.replace(/\s+/g, " ").trim();
  return w ? (w.length > 24 ? `${w.slice(0, 23)}…` : w) : null;
}

const POSITION = new Set(["x", "y", "nodes", "points", "parts", "frame"]);
/** Only where it is changed (dragged, nudged), not how it looks. */
function onlyMoved(a: MMObject, b: MMObject) {
  const ra = a as unknown as Record<string, unknown>,
    rb = b as unknown as Record<string, unknown>;
  let moved = false;
  for (const k of new Set([...Object.keys(ra), ...Object.keys(rb)])) {
    if (ra[k] === rb[k]) continue;
    if (!POSITION.has(k)) return false;
    moved = true;
  }
  return moved;
}

function objectsOf(layers: MMLayer[]) {
  const m = new Map<string, MMObject>();
  for (const l of layers) for (const o of l.objects) m.set(o.id, o);
  return m;
}

const label = (key: string, vars: StepLabel["vars"] = {}): StepLabel => ({
  key,
  vars,
});

/** What a step did to the folders themselves (null: only to their layers). */
function describeFolders(a: MMFolder[], b: MMFolder[]): StepLabel | null {
  const before = new Map(a.map((f) => [f.id, f])),
    after = new Set(b.map((f) => f.id)),
    added = b.find((f) => !before.has(f.id)),
    removed = a.filter((f) => !after.has(f.id));
  if (added) return label("hsFolderAdded", { name: added.name });
  // Folders inside it went with it: the outermost is the one removed.
  const gone = new Set(removed.map((f) => f.id)),
    outer = removed.find((f) => !f.parent || !gone.has(f.parent));
  if (outer) return label("hsFolderRemoved", { name: outer.name });
  for (const f of b) {
    const old = before.get(f.id)!;
    if (old === f) continue;
    if (old.name !== f.name) return label("hsFolderRenamed", { name: f.name });
    if (old.visible !== f.visible)
      return label(f.visible ? "hsFolderShown" : "hsFolderHidden", {
        name: f.name,
      });
    if (old.locked !== f.locked)
      return label(f.locked ? "hsFolderLocked" : "hsFolderUnlocked", {
        name: f.name,
      });
    if (old.opacity !== f.opacity)
      return label("hsFolderChanged", { name: f.name });
    if (old.parent !== f.parent) return label("hsLayersOrdered");
  }
  return null;
}

/** What the step from `a` to `b` did. */
export function describeChange(a: MMProject, b: MMProject): StepLabel {
  if (a.folders !== b.folders) {
    const step = describeFolders(a.folders ?? [], b.folders ?? []);
    if (step) return step;
  }
  if (a.layers !== b.layers) {
    const before = new Map(a.layers.map((l) => [l.id, l])),
      after = new Map(b.layers.map((l) => [l.id, l])),
      addedL = b.layers.filter((l) => !before.has(l.id)),
      removedL = a.layers.filter((l) => !after.has(l.id));
    if (addedL.length && !removedL.length)
      return addedL.length === 1 && !addedL[0].objects.length
        ? label("hsLayerAdded", { name: addedL[0].name })
        : addedL.length === 1
          ? label("hsLayerCopied", { name: addedL[0].name })
          : label("hsLayersAdded", { n: addedL.length });
    if (removedL.length && !addedL.length)
      return removedL.length === 1
        ? label("hsLayerRemoved", { name: removedL[0].name })
        : label("hsLayersRemoved", { n: removedL.length });

    // The objects of the layers that changed.
    const changedA = a.layers.filter((l) => after.get(l.id) !== l),
      changedB = b.layers.filter((l) => before.get(l.id) !== l),
      objA = objectsOf(
        changedA.filter((l) => after.get(l.id)?.objects !== l.objects),
      ),
      objB = objectsOf(
        changedB.filter((l) => before.get(l.id)?.objects !== l.objects),
      );
    if (objA.size || objB.size) {
      // An object moved to another layer is in both: not added, not removed.
      const all = objectsOf(a.layers);
      const added = [...objB.values()].filter((o) => !all.has(o.id)),
        allB = objectsOf(b.layers),
        removed = [...objA.values()].filter((o) => !allB.has(o.id)),
        edited = [...objB.values()].filter((o) => {
          const old = all.get(o.id);
          return old && old !== o;
        });
      if (added.length && !removed.length) return made("hsAdded", added);
      if (removed.length && !added.length) return made("hsRemoved", removed);
      if (added.length && removed.length)
        return label("hsReplaced", { n: added.length + removed.length });
      if (edited.length) {
        const moved = edited.every((o) => onlyMoved(all.get(o.id)!, o));
        return made(moved ? "hsMoved" : "hsEdited", edited);
      }
      // Same objects, new order: arranged (to front, to back…), or moved
      // between layers.
      const layerOf = (ls: MMLayer[]) =>
        new Map(ls.flatMap((l) => l.objects.map((o) => [o.id, l.id] as const)));
      const la = layerOf(a.layers),
        lb = layerOf(b.layers),
        crossed = [...lb].filter(([id, l]) => la.get(id) !== l);
      if (crossed.length)
        return label("hsToLayer", {
          n: crossed.length,
          name: b.layers.find((l) => l.id === crossed[0][1])?.name ?? "",
        });
      return label("hsArranged");
    }
    // Only the layers themselves: their order, or one's settings.
    if (
      a.layers.length === b.layers.length &&
      a.layers.some((l, i) => l.id !== b.layers[i].id)
    )
      return label("hsLayersOrdered");
    const changed = changedB[0];
    if (changed) {
      const old = before.get(changed.id)!;
      if (old.folder !== changed.folder) return label("hsLayersOrdered");
      if (old.name !== changed.name)
        return label("hsLayerRenamed", { name: changed.name });
      if (old.visible !== changed.visible)
        return label(changed.visible ? "hsLayerShown" : "hsLayerHidden", {
          name: changed.name,
        });
      if (old.locked !== changed.locked)
        return label(changed.locked ? "hsLayerLocked" : "hsLayerUnlocked", {
          name: changed.name,
        });
      if (old.coast !== changed.coast)
        return label("hsCoast", { name: changed.name });
      return label("hsLayerChanged", { name: changed.name });
    }
  }
  if (a.background !== b.background) return label("hsBackground");
  if (a.name !== b.name) return label("hsRenamed", { name: b.name });
  if (a.names !== b.names) return label("hsNames");
  if (a.globe !== b.globe) return label("hsGlobe");
  return label("hsChanged");
}

function made(key: string, list: MMObject[]): StepLabel {
  const name = quote(list);
  return label(name ? `${key}Named` : key, {
    kind: kinds(list),
    n: list.length,
    name: name ?? "",
  });
}

const cache = new WeakMap<MMProject, { from: MMProject; label: StepLabel }>();
/** describeChange, worked out once per pair of snapshots. */
export function stepLabel(a: MMProject, b: MMProject): StepLabel {
  const hit = cache.get(b);
  if (hit && hit.from === a) return hit.label;
  const l = describeChange(a, b);
  cache.set(b, { from: a, label: l });
  return l;
}
