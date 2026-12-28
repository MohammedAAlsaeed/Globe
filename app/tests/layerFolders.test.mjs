// Layer folders (features/mapmaker/layers/folders): the flat list of layers
// and the folders beside it stay in step through every move.
import test from "node:test";
import assert from "node:assert/strict";
import {
  addFolderTo,
  addLayerTo,
  dissolveFolder,
  layerPixelRatio,
  layerTree,
  MAX_FOLDER_DEPTH,
  MAX_LAYERS,
  moveNode,
  normalizeFolders,
  patchFolder,
  removeNode,
  stepNode,
  withFolders,
} from "../features/mapmaker/layers/folders.ts";
import { describeChange } from "../features/mapmaker/hooks/historyLabels.ts";
import { validateProject } from "../features/mapmaker/validation.ts";
import { createProject } from "../features/mapmaker/domain.ts";

const layer = (id, extra = {}) => ({
  id,
  name: id,
  visible: true,
  locked: false,
  opacity: 1,
  objects: [],
  ...extra,
});
const folder = (id, extra = {}) => ({
  id,
  name: id,
  visible: true,
  locked: false,
  opacity: 1,
  ...extra,
});
const base = createProject({
  name: "Test",
  resolutionTier: "low",
  aspect: "square",
  cols: 10,
  rows: 10,
});
const map = (layers, folders) => ({
  ...base,
  layers,
  ...(folders ? { folders } : {}),
});
/** "a F[b c]", bottom to top. */
const show = (p) => {
  const walk = (list) =>
    list
      .map((n) => (n.kind === "layer" ? n.id : `${n.id}[${walk(n.children)}]`))
      .join(" ");
  return walk(layerTree(p));
};
const abc = () => map([layer("a"), layer("b"), layer("c")]);

test("layers and folders move next to each other and into each other", () => {
  let p = addFolderTo(abc(), folder("F"), { above: "a" });
  assert.equal(show(p), "a F[] b c");
  p = moveNode(p, "c", "F", "inside");
  assert.equal(show(p), "a F[c] b");
  p = moveNode(p, "a", "c", "above");
  assert.equal(show(p), "F[c a] b");
  assert.deepEqual(
    p.layers.map((l) => l.id),
    ["c", "a", "b"],
  );
  p = moveNode(p, "F", "b", "above");
  assert.equal(show(p), "b F[c a]");
  assert.equal(show(moveNode(p, "a", null, "above")), "b F[c] a");
});

test("empty folders keep their place, also through a save", () => {
  let p = abc();
  p = addFolderTo(p, folder("X"), { above: "a" });
  p = addFolderTo(p, folder("Y"), { above: "X" });
  p = addFolderTo(p, folder("Z"), { folder: "Y" });
  p = moveNode(p, "Y", "a", "below");
  assert.equal(show(p), "Y[Z[]] a X[] b c");
  const saved = JSON.parse(JSON.stringify(p));
  assert.equal(show(normalizeFolders(validateProject(saved))), show(p));
  // Emptied by moving its only layer out: it stays where it was.
  p = moveNode(p, "b", "X", "inside");
  p = moveNode(p, "b", "c", "above");
  assert.equal(show(p), "Y[Z[]] a X[] c b");
  assert.equal(show(removeNode(p, "a")), "Y[Z[]] X[] c b");
});

test("the arrows walk a layer through folders", () => {
  let p = moveNode(
    addFolderTo(abc(), folder("F"), { above: "b" }),
    "b",
    "F",
    "inside",
  );
  const seen = [show(p)];
  for (let i = 0; i < 4; i++) seen.push(show((p = stepNode(p, "a", 1))));
  assert.deepEqual(seen, [
    "a F[b] c",
    "F[a b] c",
    "F[b a] c",
    "F[b] a c",
    "F[b] c a",
  ]);
  assert.equal(stepNode(p, "a", 1), p);
});

test("a folder never goes into itself, nor too deep", () => {
  let p = addFolderTo(abc(), folder("F0"), {});
  for (let i = 1; i < MAX_FOLDER_DEPTH; i++)
    p = addFolderTo(p, folder(`F${i}`), { folder: `F${i - 1}` });
  assert.equal(p.folders.length, MAX_FOLDER_DEPTH);
  assert.equal(addFolderTo(p, folder("no"), { folder: "F7" }), p);
  assert.equal(moveNode(p, "F0", "F3", "inside"), p);
  assert.equal(show(moveNode(p, "a", "F7", "inside")).includes("F7[a]"), true);
});

test("a folder hides, locks and fades what is in it, and only that", () => {
  const p = map(
    [layer("a"), layer("b", { folder: "In", opacity: 0.5 })],
    [
      folder("Out", { opacity: 0.5, locked: true }),
      folder("In", { parent: "Out" }),
    ],
  );
  const drawn = withFolders(p);
  assert.equal(drawn.layers[0], p.layers[0]);
  assert.equal(drawn.layers[1].opacity, 0.25);
  assert.equal(drawn.layers[1].locked, true);
  assert.equal(p.layers[1].locked, false);
  assert.equal(
    withFolders(patchFolder(p, "Out", { visible: false })).layers[1].visible,
    false,
  );
  assert.equal(withFolders(abc()).folders, undefined);
});

test("removing: a folder with its layers, or only the folder", () => {
  const p = map(
    [layer("a"), layer("b", { folder: "F" }), layer("c", { folder: "F" })],
    [folder("F")],
  );
  assert.equal(show(removeNode(p, "F")), "a");
  assert.equal(show(dissolveFolder(p, "F")), "a b c");
  assert.equal(dissolveFolder(p, "F").folders, undefined);
  // Never the last layer.
  const one = map([layer("a", { folder: "F" })], [folder("F")]);
  assert.equal(removeNode(one, "F"), one);
});

test("broken folders are put right, losing no layer", () => {
  const p = map(
    [
      layer("a", { folder: "A" }),
      layer("b"),
      layer("c", { folder: "A" }),
      layer("d", { folder: "gone" }),
    ],
    [folder("A", { parent: "B" }), folder("B", { parent: "A" })],
  );
  const fixed = normalizeFolders(p);
  assert.deepEqual(fixed.layers.map((l) => l.id).sort(), ["a", "b", "c", "d"]);
  assert.equal(normalizeFolders(fixed), fixed);
  assert.equal(fixed.layers.find((l) => l.id === "d").folder, undefined);
});

test("limits: 100 layers, and coarser canvases only when there are too many", () => {
  let p = abc();
  for (let i = 0; i < 200; i++) p = addLayerTo(p, layer(`n${i}`), {});
  assert.equal(p.layers.length, MAX_LAYERS);
  validateProject(p);
  assert.throws(() =>
    validateProject({ ...p, layers: [...p.layers, layer("more")] }),
  );
  assert.throws(() =>
    validateProject({ ...p, folders: [folder("x"), folder("x")] }),
  );
  assert.equal(layerPixelRatio(1, 1200, 900, 100), 1);
  const r = layerPixelRatio(2, 3000, 2000, 100);
  assert.ok(r < 1 && r * r * 3000 * 2000 * 100 <= 256e6 * 1.001);
});

test("undo steps on folders have names", () => {
  const p = abc(),
    added = addFolderTo(p, folder("F"), {}),
    filled = moveNode(added, "a", "F", "inside");
  assert.equal(describeChange(p, added).key, "hsFolderAdded");
  assert.equal(describeChange(added, filled).key, "hsLayersOrdered");
  assert.equal(
    describeChange(filled, patchFolder(filled, "F", { visible: false })).key,
    "hsFolderHidden",
  );
  assert.equal(
    describeChange(filled, removeNode(filled, "F")).key,
    "hsFolderRemoved",
  );
});
