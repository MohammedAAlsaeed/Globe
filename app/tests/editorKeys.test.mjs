import test from "node:test";
import assert from "node:assert/strict";
import { handleEditorKey } from "../features/mapmaker/editorKeys.ts";
import { resolveBindings } from "../features/mapmaker/shortcuts.ts";
import { DEFAULT_CONTROLS } from "../features/mapmaker/controls.ts";
import { defaultShapeToolState } from "../features/mapmaker/shapes/state.ts";
import { createProject } from "../features/mapmaker/domain.ts";

/**
 * The editor's shortcuts as a plain function: a key press and the editor's
 * state go in; which actions ran comes out. Every action is a spy.
 */
function editor(state = {}) {
  const calls = [];
  const project = createProject({
    name: "Map",
    resolutionTier: "low",
    aspect: "landscape",
    cols: 40,
    rows: 30,
  });
  const base = {
    tool: "select",
    project,
    active: project.layers[0],
    selectedIds: [],
    selectedObjs: [],
    selectedObj: undefined,
    selectedLines: [],
    selectedShapes: [],
    keys: resolveBindings(),
    ctl: DEFAULT_CONTROLS,
    fitScale: 1,
    spaceHeld: false,
    controlsOpen: false,
    stampCatalog: null,
    stampTool: { set: "none", variant: 0, randomVariant: false },
    lineTool: { draw: "free" },
    shapeTool: defaultShapeToolState(),
    penDraft: null,
    polyDraft: null,
    nodeEdit: null,
    shapeEdit: null,
    doorEdit: null,
    doorShape: null,
    canPaste: () => false,
    stampStepsActive: () => false,
    cancelGesture: () => false,
    ...state,
  };
  const spy =
    (name) =>
    (...args) => {
      calls.push([name, ...args]);
    };
  const nav = new Proxy({}, { get: (_, k) => spy(`nav.${String(k)}`) });
  const sync = { saveNow: spy("saveNow") };
  const c = new Proxy(
    { nav, sync, ...base },
    { get: (t, k) => (k in t ? t[k] : spy(String(k))) },
  );
  return {
    calls,
    names: () => calls.map((x) => x[0]),
    press(code, mods = {}, target = null) {
      let prevented = false;
      handleEditorKey(
        {
          code,
          ctrlKey: !!mods.ctrl,
          metaKey: false,
          shiftKey: !!mods.shift,
          altKey: !!mods.alt,
          target,
          preventDefault: () => (prevented = true),
        },
        c,
      );
      return prevented;
    },
  };
}

test("typing in a field never reaches the shortcuts", () => {
  const ed = editor({ selectedIds: ["a"] });
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT"])
    assert.equal(ed.press("Delete", {}, { tagName }), false);
  ed.press("KeyZ", { ctrl: true }, { tagName: "DIV", isContentEditable: true });
  assert.deepEqual(ed.calls, []);
});

test("an open Controls dialog or catalog takes the keyboard", () => {
  assert.deepEqual(
    editor({ controlsOpen: true }).press("KeyZ", { ctrl: true }),
    false,
  );
  const ed = editor({ stampCatalog: "pick" });
  ed.press("KeyZ", { ctrl: true });
  assert.deepEqual(ed.calls, []);
});

test("undo, redo and save", () => {
  const ed = editor();
  assert.equal(ed.press("KeyZ", { ctrl: true }), true);
  ed.press("KeyZ", { ctrl: true, shift: true });
  ed.press("KeyS", { ctrl: true });
  assert.deepEqual(ed.names(), ["undo", "redo", "saveNow"]);
});

test("Delete removes the selection with the Select tool only", () => {
  const sel = editor({ selectedIds: ["a", "b"] });
  sel.press("Delete");
  assert.deepEqual(sel.calls, [["removeObjects", ["a", "b"]]]);

  const brush = editor({ tool: "brush", selectedIds: ["a"] });
  brush.press("Delete");
  assert.deepEqual(brush.calls, []);

  const none = editor({ selectedIds: [] });
  none.press("Delete");
  assert.deepEqual(none.calls, []);
});

test("Delete takes a Pen point before any object", () => {
  const one = editor({ selectedIds: ["a"], penDraft: [{ x: 0, y: 0 }] });
  one.press("Backspace");
  assert.deepEqual(one.names(), ["cancelDrafts"]);

  const two = editor({
    penDraft: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
  });
  two.press("Backspace");
  assert.deepEqual(two.calls, [["setPenDraft", [{ x: 0, y: 0 }]]]);
});

test("arrows move the view with nothing selected, the selection otherwise", () => {
  const view = editor();
  view.press("ArrowLeft");
  assert.deepEqual(view.calls, [["nav.panBy", -DEFAULT_CONTROLS.panStep, 0]]);

  const fast = editor();
  fast.press("ArrowDown", { shift: true });
  assert.deepEqual(fast.calls, [
    ["nav.panBy", 0, DEFAULT_CONTROLS.panStep * 4],
  ]);

  const moved = editor({ selectedIds: ["a"] });
  moved.press("ArrowRight", { shift: true });
  const [name, dx, dy] = moved.calls[0];
  assert.equal(name, "nudgeSelection");
  assert.ok(dx > 0 && dy === 0);
});

test("tool keys pick tools; Escape cancels what is in progress", () => {
  const ed = editor();
  ed.press("KeyL");
  ed.press("Digit6");
  assert.deepEqual(ed.calls, [
    ["selectTool", "land"],
    ["selectTool", "shape"],
  ]);

  const esc = editor();
  esc.press("Escape");
  assert.deepEqual(esc.names(), [
    "cancelDrafts",
    "setNodeEdit",
    "setPathEdit",
    "setAttachPick",
    "setContextMenu",
    "setDoorEdit",
    "setShapeEdit",
  ]);

  // A drag in progress goes back first, and nothing else is cancelled.
  const drag = editor({ cancelGesture: () => true });
  drag.press("Escape");
  assert.deepEqual(drag.calls, []);
});

test("Space held pans only when the setting allows it", () => {
  const on = editor({ ctl: { ...DEFAULT_CONTROLS, spacePan: true } });
  on.press("Space");
  assert.deepEqual(on.calls, [["setSpaceHeld", true]]);
  const off = editor({ ctl: { ...DEFAULT_CONTROLS, spacePan: false } });
  off.press("Space");
  assert.ok(!off.names().includes("setSpaceHeld"));
});

test("a changed shortcut is the one that works", () => {
  const ed = editor({ keys: resolveBindings({ "tool.line": ["KeyI"] }) });
  ed.press("KeyN");
  ed.press("KeyI");
  assert.deepEqual(ed.calls, [["selectTool", "line"]]);
});
