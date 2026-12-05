import test from "node:test";
import assert from "node:assert/strict";
import {
  HISTORY_LIMIT,
  historyReducer,
} from "../features/mapmaker/hooks/useHistory.ts";
import {
  describeChange,
  stepLabel,
} from "../features/mapmaker/hooks/historyLabels.ts";
import { createProject, createLayer } from "../features/mapmaker/domain.ts";
import { stamp, text } from "../features/mapmaker/templates/parts.ts";
import { labelLook } from "../features/mapmaker/templates/parts.ts";

const blank = () =>
  createProject({
    name: "Map",
    resolutionTier: "low",
    aspect: "landscape",
    cols: 40,
    rows: 30,
  });
/** The project with layer `i`'s objects changed by `f`. */
const withObjects = (p, i, f) => ({
  ...p,
  layers: p.layers.map((l, j) =>
    j === i ? { ...l, objects: f(l.objects) } : l,
  ),
});
const word = (w) => text(w, 0.5, 0.5, labelLook("city", 0.01, "en"), "t:city");

test("jumping walks the timeline both ways at once", () => {
  let s = { present: 0, past: [], future: [], run: null };
  for (let i = 1; i <= 5; i++)
    s = historyReducer(s, { type: "update", updater: () => i, at: i * 5000 });
  assert.deepEqual([s.past, s.present, s.future], [[0, 1, 2, 3, 4], 5, []]);
  s = historyReducer(s, { type: "jump", to: 1 });
  assert.deepEqual([s.past, s.present, s.future], [[0], 1, [2, 3, 4, 5]]);
  s = historyReducer(s, { type: "jump", to: 4 });
  assert.deepEqual([s.past, s.present, s.future], [[0, 1, 2, 3], 4, [5]]);
  // Out of range: the nearest end; the current step: nothing changes.
  assert.equal(historyReducer(s, { type: "jump", to: 99 }).present, 5);
  assert.equal(historyReducer(s, { type: "jump", to: 4 }), s);
  // A new change after a jump drops what was ahead, like after an undo.
  s = historyReducer(s, { type: "update", updater: () => 9, at: 1e6 });
  assert.deepEqual(s.future, []);
  assert.equal(HISTORY_LIMIT, 60);
});

test("steps are named after what they did", () => {
  const a = blank(),
    s1 = stamp("tree", 0, 0.2, 0.2),
    s2 = stamp("tree", 1, 0.3, 0.3);
  const b = withObjects(a, 2, (o) => [...o, s1, s2]);
  assert.deepEqual(describeChange(a, b), {
    key: "hsAdded",
    vars: { kind: "stamp", n: 2, name: "" },
  });
  // One text: named by its words.
  const t = word("Highwatch"),
    c = withObjects(b, 2, (o) => [...o, t]);
  assert.equal(describeChange(b, c).key, "hsAddedNamed");
  assert.equal(describeChange(b, c).vars.name, "Highwatch");
  // Dragged: moved; restyled: edited.
  const moved = withObjects(c, 2, (o) =>
    o.map((x) => (x.id === t.id ? { ...x, x: 0.6 } : x)),
  );
  assert.equal(describeChange(c, moved).key, "hsMovedNamed");
  const bigger = withObjects(c, 2, (o) =>
    o.map((x) => (x.id === t.id ? { ...x, size: 0.02 } : x)),
  );
  assert.equal(describeChange(c, bigger).key, "hsEditedNamed");
  // Deleted, and a mix of kinds.
  const gone = withObjects(c, 2, () => []);
  assert.deepEqual(describeChange(c, gone).vars, {
    kind: "objects",
    n: 3,
    name: "",
  });
  assert.equal(describeChange(c, gone).key, "hsRemoved");
  // Reordered within the layer.
  const flipped = withObjects(b, 2, (o) => [...o].reverse());
  assert.equal(describeChange(b, flipped).key, "hsArranged");
});

test("layer and map changes are named too", () => {
  const a = blank(),
    added = { ...a, layers: [...a.layers, createLayer("Roads")] };
  assert.deepEqual(describeChange(a, added), {
    key: "hsLayerAdded",
    vars: { name: "Roads" },
  });
  assert.equal(describeChange(added, a).key, "hsLayerRemoved");
  const hidden = {
    ...a,
    layers: a.layers.map((l, i) => (i === 1 ? { ...l, visible: false } : l)),
  };
  assert.deepEqual(describeChange(a, hidden), {
    key: "hsLayerHidden",
    vars: { name: "Land" },
  });
  const ordered = { ...a, layers: [...a.layers].reverse() };
  assert.equal(describeChange(a, ordered).key, "hsLayersOrdered");
  assert.equal(
    describeChange(a, { ...a, background: "#000" }).key,
    "hsBackground",
  );
  assert.equal(describeChange(a, { ...a, name: "World" }).key, "hsRenamed");
  assert.equal(
    describeChange(a, { ...a, globe: { gores: 12, offset: 4, fit: "contain" } })
      .key,
    "hsGlobe",
  );
  // Moved to another layer.
  const s = stamp("tree", 0, 0.2, 0.2),
    one = withObjects(a, 2, () => [s]),
    other = withObjects(
      withObjects(one, 2, () => []),
      1,
      () => [s],
    );
  assert.deepEqual(describeChange(one, other), {
    key: "hsToLayer",
    vars: { n: 1, name: "Land" },
  });
  // Erasing land reads as water.
  const lake = {
    id: "w",
    kind: "land",
    mode: "polygon",
    erase: true,
    points: [],
    seed: 1,
  };
  assert.equal(
    describeChange(
      a,
      withObjects(a, 1, () => [lake]),
    ).vars.kind,
    "water",
  );
});

test("each pair is worked out once", () => {
  const a = blank(),
    b = { ...a, background: "#111" };
  assert.equal(stepLabel(a, b), stepLabel(a, b));
});
