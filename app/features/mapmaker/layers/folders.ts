/**
 * Layer folders. The map keeps its layers as one flat list, bottom to top
 * (what everything that draws reads), and its folders beside it: a layer
 * names its folder, a folder its parent. Every change goes through a tree
 * built from the two and flattened back, so a folder's layers are always
 * next to each other in the list.
 *
 * A folder's eye, lock and opacity act on everything inside it without
 * touching the layers' own: `withFolders` gives the layers as they are to be
 * drawn, and the saved map keeps both.
 */
import type { MMFolder, MMLayer, MMProject } from "../types";

export const MAX_LAYERS = 100;
export const MAX_FOLDERS = 100;
/** Folders inside folders. */
export const MAX_FOLDER_DEPTH = 8;

export type TreeNode =
  | { kind: "layer"; id: string; layer: MMLayer }
  | { kind: "folder"; id: string; folder: MMFolder; children: TreeNode[] };
type FolderNode = Extract<TreeNode, { kind: "folder" }>;

/** Each folder's parent, leaving out parents that don't exist or go round. */
function parentsOf(folders: MMFolder[]) {
  const known = new Set(folders.map((f) => f.id)),
    parents = new Map<string, string | undefined>();
  for (const f of folders) {
    let parent = f.parent && known.has(f.parent) ? f.parent : undefined;
    // Up through the parents settled so far: back to itself is a loop.
    for (let at = parent; at; at = parents.get(at))
      if (at === f.id) {
        parent = undefined;
        break;
      }
    parents.set(f.id, parent);
  }
  return parents;
}

/** The layers and folders as a tree, bottom to top at every level. */
export function layerTree(p: Pick<MMProject, "layers" | "folders">) {
  const folders = p.folders ?? [],
    parents = parentsOf(folders),
    index = new Map(p.layers.map((l, i) => [l.id, i])),
    nodes = new Map<string, FolderNode>(
      folders.map((f) => [
        f.id,
        { kind: "folder", id: f.id, folder: f, children: [] },
      ]),
    ),
    root: TreeNode[] = [],
    /** Where each folder stands: at its lowest layer. */
    place = new Map<string, number>();
  p.layers.forEach((layer, i) => {
    const home = layer.folder ? nodes.get(layer.folder) : undefined;
    (home?.children ?? root).push({ kind: "layer", id: layer.id, layer });
    for (let at = home?.id; at; at = parents.get(at))
      if (!place.has(at)) place.set(at, i);
  });
  for (const f of folders) {
    const parent = parents.get(f.id);
    (parent ? nodes.get(parent)!.children : root).push(nodes.get(f.id)!);
    // An empty folder: just over the layer it was left above.
    if (!place.has(f.id))
      place.set(
        f.id,
        f.above === null ? -0.5 : (index.get(f.above ?? "") ?? Infinity) + 0.5,
      );
  }
  const at = (n: TreeNode) =>
      n.kind === "layer" ? index.get(n.id)! : place.get(n.id)!,
    order = (list: TreeNode[]) => {
      // Not a subtraction: Infinity − Infinity isn't a number.
      list.sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
      for (const n of list) if (n.kind === "folder") order(n.children);
    };
  order(root);
  return root;
}

const same = (a: MMFolder, b: MMFolder) =>
  a.parent === b.parent && a.above === b.above;

/** A map with its layers and folders taken from a tree. Whatever keeps its
 * place keeps its identity (undo steps are named by comparing them). */
function withTree(p: MMProject, root: TreeNode[]): MMProject {
  const layers: MMLayer[] = [],
    folders: MMFolder[] = [];
  const hasLayer = (n: TreeNode): boolean =>
    n.kind === "layer" || n.children.some(hasLayer);
  const walk = (list: TreeNode[], home: string | undefined) => {
    for (const n of list) {
      if (n.kind === "layer") {
        if (n.layer.folder === home) layers.push(n.layer);
        else {
          const next = { ...n.layer };
          if (home) next.folder = home;
          else delete next.folder;
          layers.push(next);
        }
        continue;
      }
      const next = { ...n.folder };
      if (home) next.parent = home;
      else delete next.parent;
      if (hasLayer(n)) delete next.above;
      else next.above = layers.at(-1)?.id ?? null;
      folders.push(same(n.folder, next) ? n.folder : next);
      walk(n.children, n.id);
    }
  };
  walk(root, undefined);
  const out: MMProject = { ...p, layers };
  if (folders.length) out.folders = folders;
  else delete out.folders;
  return out;
}

const unchanged = (a: MMProject, b: MMProject) =>
  a.layers.length === b.layers.length &&
  a.layers.every((l, i) => l === b.layers[i]) &&
  (a.folders?.length ?? 0) === (b.folders?.length ?? 0) &&
  (a.folders ?? []).every((f, i) => f === b.folders![i]);

/** Runs `change` on the tree; the same map when nothing came of it. */
function edit(p: MMProject, change: (root: TreeNode[]) => boolean | void) {
  const root = layerTree(p);
  if (change(root) === false) return p;
  const next = withTree(p, root);
  return unchanged(p, next) ? p : { ...next, updatedAt: Date.now() };
}

/** Puts a map read from elsewhere in order: folders that are missing or go
 * round are dropped, and each folder's layers brought together. */
export function normalizeFolders(p: MMProject): MMProject {
  if (!p.folders?.length && !p.layers.some((l) => l.folder)) return p;
  const next = withTree(p, layerTree(p));
  return unchanged(p, next) ? p : next;
}

/** Finds a layer or folder: the list it is in, and where. */
function locate(
  list: TreeNode[],
  id: string,
  parent: FolderNode | null = null,
): { list: TreeNode[]; index: number; parent: FolderNode | null } | null {
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    if (n.id === id) return { list, index: i, parent };
    if (n.kind === "folder") {
      const inside = locate(n.children, id, n);
      if (inside) return inside;
    }
  }
  return null;
}
const depthOf = (n: TreeNode): number =>
  n.kind === "layer" ? 0 : 1 + Math.max(0, ...n.children.map(depthOf));
/** How many folders a folder is in, itself included. */
function levelOf(root: TreeNode[], id: string | null | undefined) {
  let level = 0;
  for (let at = id; at; at = locate(root, at)?.parent?.id) level++;
  return level;
}

/** above / below: beside another row. inside: at the top of a folder. */
export type DropWhere = "above" | "below" | "inside";

/** Moves a layer or a folder next to another row, or into a folder (at the
 * top; `null`: out of every folder). */
export function moveNode(
  p: MMProject,
  id: string,
  target: string | null,
  where: DropWhere,
): MMProject {
  if (id === target) return p;
  return edit(p, (root) => {
    const from = locate(root, id);
    if (!from) return false;
    const node = from.list[from.index];
    // Never into itself.
    if (target && node.kind === "folder" && locate(node.children, target))
      return false;
    from.list.splice(from.index, 1);
    const to = target ? locate(root, target) : null;
    if (target && !to) return false;
    let list = root,
      index = root.length,
      home: string | undefined;
    if (to && where === "inside") {
      const folder = to.list[to.index];
      if (folder.kind !== "folder") return false;
      list = folder.children;
      index = list.length;
      home = folder.id;
    } else if (to) {
      list = to.list;
      index = to.index + (where === "above" ? 1 : 0);
      home = to.parent?.id;
    }
    if (levelOf(root, home) + depthOf(node) > MAX_FOLDER_DEPTH) return false;
    list.splice(index, 0, node);
  });
}

/** To the bottom of the map, under every layer and folder. */
export function moveToBottom(p: MMProject, id: string): MMProject {
  const lowest = layerTree(p)[0];
  return lowest ? moveNode(p, id, lowest.id, "below") : p;
}

/** One step up (1) or down (-1): past the row beside it, into a folder
 * there, or out of its own at the edge. */
export function stepNode(p: MMProject, id: string, delta: 1 | -1): MMProject {
  const at = locate(layerTree(p), id);
  if (!at) return p;
  const beside = at.list[at.index + delta];
  if (!beside)
    return at.parent
      ? moveNode(p, id, at.parent.id, delta > 0 ? "above" : "below")
      : p;
  if (beside.kind === "folder" && at.list[at.index].kind === "layer") {
    const edge = delta > 0 ? beside.children[0] : beside.children.at(-1);
    return edge
      ? moveNode(p, id, edge.id, delta > 0 ? "below" : "above")
      : moveNode(p, id, beside.id, "inside");
  }
  return moveNode(p, id, beside.id, delta > 0 ? "above" : "below");
}

/** Adds a layer or a folder: at the top of `folder`, or right above the row
 * `above`; at the top of the map otherwise. */
function addNode(
  p: MMProject,
  node: TreeNode,
  { folder, above }: { folder?: string | null; above?: string | null },
) {
  return edit(p, (root) => {
    const into = folder ? locate(root, folder) : null,
      home = into?.list[into.index],
      beside = above ? locate(root, above) : null;
    let list = root,
      index = root.length,
      parent: string | undefined;
    if (home?.kind === "folder") {
      list = home.children;
      index = list.length;
      parent = home.id;
    } else if (beside) {
      list = beside.list;
      index = beside.index + 1;
      parent = beside.parent?.id;
    }
    if (levelOf(root, parent) + depthOf(node) > MAX_FOLDER_DEPTH) return false;
    list.splice(index, 0, node);
  });
}
export function addLayerTo(
  p: MMProject,
  layer: MMLayer,
  at: { folder?: string | null; above?: string | null },
) {
  if (p.layers.length >= MAX_LAYERS) return p;
  return addNode(p, { kind: "layer", id: layer.id, layer }, at);
}
export function addFolderTo(
  p: MMProject,
  folder: MMFolder,
  at: { folder?: string | null; above?: string | null },
) {
  if ((p.folders?.length ?? 0) >= MAX_FOLDERS) return p;
  return addNode(
    p,
    { kind: "folder", id: folder.id, folder, children: [] },
    at,
  );
}

const layersOf = (n: TreeNode): MMLayer[] =>
  n.kind === "layer" ? [n.layer] : n.children.flatMap(layersOf);
/** Every layer in a folder and the folders inside it. */
export function folderLayers(p: MMProject, id: string): MMLayer[] {
  const at = locate(layerTree(p), id);
  return at ? layersOf(at.list[at.index]) : [];
}

/** Removes a layer, or a folder with everything in it. A map keeps at least
 * one layer. */
export function removeNode(p: MMProject, id: string): MMProject {
  return edit(p, (root) => {
    const at = locate(root, id);
    if (!at) return false;
    const gone = layersOf(at.list[at.index]).length;
    if (gone && gone >= p.layers.length) return false;
    at.list.splice(at.index, 1);
  });
}
/** Removes a folder and leaves what was in it in its place. */
export function dissolveFolder(p: MMProject, id: string): MMProject {
  return edit(p, (root) => {
    const at = locate(root, id),
      node = at?.list[at.index];
    if (!at || node?.kind !== "folder") return false;
    at.list.splice(at.index, 1, ...node.children);
  });
}
export function patchFolder(
  p: MMProject,
  id: string,
  patch: Partial<Pick<MMFolder, "name" | "visible" | "locked" | "opacity">>,
): MMProject {
  if (!p.folders?.some((f) => f.id === id)) return p;
  return {
    ...p,
    folders: p.folders.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    updatedAt: Date.now(),
  };
}

/** The map as it is drawn and edited: each layer hidden, locked and faded by
 * the folders it is in. Layers no folder changes are the very same objects. */
export function withFolders(p: MMProject): MMProject {
  if (!p.folders?.length) return p;
  const byId = new Map(p.folders.map((f) => [f.id, f])),
    parents = parentsOf(p.folders);
  let changed = false;
  const layers = p.layers.map((l) => {
    let { visible, locked, opacity } = l;
    for (let at = l.folder; at; at = parents.get(at)) {
      const f = byId.get(at);
      if (!f) break;
      visible &&= f.visible;
      locked ||= f.locked;
      opacity *= f.opacity;
    }
    if (visible === l.visible && locked === l.locked && opacity === l.opacity)
      return l;
    changed = true;
    return { ...l, visible, locked, opacity };
  });
  return changed ? { ...p, layers } : p;
}

/** Pixels all the layers' canvases may take together (about 1 GB). */
const CANVAS_PIXELS = 256e6;
/** How finely the layers are drawn on screen: at the screen's own ratio
 * until so many are shown, so large, that the browser would run out of
 * memory; then a little coarser. Prints and exports are always full size. */
export function layerPixelRatio(
  screen: number,
  width: number,
  height: number,
  canvases: number,
) {
  const full = width * height * screen * screen * canvases;
  return full <= CANVAS_PIXELS
    ? screen
    : Math.max(0.4, screen * Math.sqrt(CANVAS_PIXELS / full));
}
