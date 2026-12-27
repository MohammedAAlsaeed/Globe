// Stamps lower on the map are drawn in front of the ones above them, as they
// are placed and moved (features/mapmaker/stamps/depth).
import test from "node:test";
import assert from "node:assert/strict";
import {
  insertByDepth,
  settleMoved,
  stampsInFront,
} from "../features/mapmaker/stamps/depth.ts";
import {
  initialStampState,
  makeStamp,
} from "../features/mapmaker/stamps/state.ts";
import {
  stampCenter,
  stampExtent,
} from "../features/mapmaker/stamps/geometry.ts";
import { mulberry32 } from "../features/mapmaker/brush/noise.ts";

const W = 1000,
  H = 700,
  tool = initialStampState();
const stamp = (id, x, y) => ({
  ...makeStamp(tool, { x, y }, () => 0.5),
  id,
});
const add = (objects, ...stamps) => insertByDepth(objects, stamps, W, H);
const ids = (objects) => objects.map((o) => o.id).join(" ");
const moveTo = (objects, id, x, y) =>
  settleMoved(
    objects,
    objects.map((o) => (o.id === id ? { ...o, x, y } : o)),
    W,
    H,
  );
/** Touching pairs drawn the wrong way round. */
function wrong(objects) {
  const box = (o) => {
    const { w, h } = stampExtent(o, W),
      c = stampCenter(o, W, H);
    return [c.x - w / 2, c.x + w / 2, c.y - h / 2, c.y + h / 2];
  };
  const boxes = objects.map(box);
  let n = 0;
  objects.forEach((a, i) =>
    objects.slice(i + 1).forEach((b, k) => {
      const p = boxes[i],
        q = boxes[i + 1 + k];
      if (
        p[0] < q[1] - 1e-6 &&
        q[0] < p[1] - 1e-6 &&
        p[2] < q[3] - 1e-6 &&
        q[2] < p[3] - 1e-6 &&
        a.y > b.y
      )
        n++;
    }),
  );
  return n;
}

test("a stamp placed above another goes behind it, below it in front", () => {
  const a = stamp("a", 0.5, 0.5);
  assert.equal(ids(add([a], stamp("up", 0.5, 0.48))), "up a");
  assert.equal(ids(add([a], stamp("down", 0.5, 0.52))), "a down");
  assert.equal(ids(add([a], stamp("same", 0.51, 0.5))), "a same");
  const up = stamp("up", 0.5, 0.48);
  assert.deepEqual(stampsInFront([a], up, W, H), [a]);
  assert.deepEqual(stampsInFront([a], stamp("d", 0.5, 0.52), W, H), []);
});

test("however stamps are placed and moved, touching ones keep their depth", () => {
  const rand = mulberry32(7);
  let list = [];
  for (let i = 0; i < 300; i++)
    list = add(list, stamp(`s${i}`, 0.2 + rand() * 0.6, 0.2 + rand() * 0.6));
  assert.equal(list.length, 300);
  assert.equal(wrong(list), 0);
  for (let i = 0; i < 300; i++) {
    const id = `s${Math.floor(rand() * 300)}`;
    list = moveTo(list, id, 0.2 + rand() * 0.6, 0.2 + rand() * 0.6);
  }
  assert.equal(new Set(list.map((o) => o.id)).size, 300);
  assert.equal(wrong(list), 0);
});

test("an order chosen by hand is kept", () => {
  // "high" was brought to the front of "low".
  const list = [stamp("low", 0.5, 0.52), stamp("high", 0.5, 0.5)];
  assert.equal(ids(moveTo(list, "high", 0.505, 0.5)), "low high");
  // A new one goes behind "low", without disturbing the two.
  assert.equal(ids(add(list, stamp("new", 0.5, 0.51))), "new low high");
});

test("stamps don't slip under paint, and names stay over their stamp", () => {
  const low = stamp("low", 0.5, 0.52),
    paint = { id: "paint", kind: "paint" },
    road = { id: "road", kind: "line" },
    up = stamp("up", 0.5, 0.5);
  assert.equal(ids(add([low, paint], up)), "low paint up");
  // Far from any other stamp, it goes over a road; behind one, under both.
  assert.equal(ids(add([low, road], stamp("far", 0.1, 0.2))), "low road far");
  assert.equal(ids(add([low, road], up)), "up low road");
  const name = { id: "name", kind: "text", attach: { to: "a", dx: 0, dy: 0 } },
    list = [stamp("a", 0.5, 0.4), name, stamp("b", 0.5, 0.5)];
  assert.equal(ids(moveTo(list, "a", 0.5, 0.52)), "b a name");
});

test("a full layer is ordered quickly", () => {
  const rand = mulberry32(3);
  let list = [];
  const many = Array.from({ length: 3000 }, (_, i) =>
    stamp(`s${i}`, rand(), rand()),
  ).sort((a, b) => a.y - b.y);
  list = many;
  const t = performance.now();
  for (let i = 0; i < 20; i++) list = add(list, stamp(`n${i}`, rand(), rand()));
  assert.ok((performance.now() - t) / 20 < 60);
});
