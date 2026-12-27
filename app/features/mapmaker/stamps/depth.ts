/**
 * Depth: a stamp standing lower on the map is nearer, so it is drawn in
 * front of the ones above it, and a stamp placed above another goes behind.
 *
 * A layer draws its objects in order, so depth is only where a stamp is put
 * in that order: when it is placed (insertByDepth) and when it is moved
 * (settleMoved). Nothing else is re-sorted, so an order the person chose
 * ("Bring to front") stays, and older maps look as they did.
 */
import type { MMObject, MMStamp } from "../types";
import { setOfAsset } from "./catalog";
import { stampCenter, stampExtent } from "./geometry";

interface Place {
  /** Where it meets the ground, px down the map. */
  ground: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
/** Tells apart real differences from rounding (px of the map). */
const EPS = 1e-6;

function placeOf(o: MMStamp, W: number, H: number): Place {
  const { w, h } = stampExtent(o, W),
    c = stampCenter(o, W, H),
    // Anchored at its middle: things lying flat (a lake) are where their
    // middle is; a standing one (as older maps have them) is at its foot.
    ground =
      o.pivot === "base" || setOfAsset(o.asset)?.pivot === "center"
        ? o.y * H
        : c.y + h / 2;
  return {
    ground,
    x0: c.x - w / 2,
    x1: c.x + w / 2,
    y0: c.y - h / 2,
    y1: c.y + h / 2,
  };
}
const touch = (a: Place, b: Place) =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Painted or filled areas: a stamp never slips under one of these, where it
 * would vanish. (Roads, names and outlines don't hide it.) */
const covers = (o: MMObject) =>
  o.kind === "paint" ||
  o.kind === "land" ||
  o.kind === "brush" ||
  (o.kind === "shape" && o.fill.type !== "none" && o.fill.type !== "mask");

/** One layer's objects while stamps are put in their place among them. */
class Order {
  private places = new Map<string, Place>();
  constructor(
    public list: MMObject[],
    private W: number,
    private H: number,
  ) {}
  place(o: MMStamp) {
    let p = this.places.get(o.id);
    if (!p) this.places.set(o.id, (p = placeOf(o, this.W, this.H)));
    return p;
  }
  /** Stamps touching the one at `i`, up to a painted area on either side:
   * those that belong in front of it, and those that belong behind. */
  private around(i: number) {
    const me = this.place(this.list[i] as MMStamp),
      front: number[] = [],
      behind: number[] = [];
    for (const step of [-1, 1])
      for (let j = i + step; j >= 0 && j < this.list.length; j += step) {
        const o = this.list[j];
        if (covers(o)) break;
        if (o.kind !== "stamp") continue;
        const p = this.place(o);
        if (Math.abs(p.ground - me.ground) < EPS || !touch(p, me)) continue;
        (p.ground > me.ground ? front : behind).push(j);
      }
    return { front, behind };
  }
  /** Whether the stamp is where its depth puts it (`but`: not looked at). */
  settled(id: string, but?: string) {
    const i = this.index(id),
      { front, behind } = this.around(i),
      wrong = (j: number) => this.list[j].id !== but;
    return !(
      front.some((j) => j < i && wrong(j)) ||
      behind.some((j) => j > i && wrong(j))
    );
  }
  private index(id: string) {
    return this.list.findIndex((o) => o.id === id);
  }
  /** Moves a stamp, with the names attached to it that are drawn over it,
   * to just before or just after another object. */
  private move(id: string, side: "before" | "after", other: string) {
    const i = this.index(id),
      goes = (o: MMObject, j: number) =>
        j === i || (j > i && o.kind === "text" && o.attach?.to === id),
      moving = this.list.filter(goes),
      rest = this.list.filter((o, j) => !goes(o, j)),
      at = rest.findIndex((o) => o.id === other);
    if (at < 0) return;
    rest.splice(side === "before" ? at : at + 1, 0, ...moving);
    this.list = rest;
  }
  /** Puts a stamp behind the ones it touches that stand lower, and in front
   * of the ones that stand higher. */
  settle(id: string) {
    const i = this.index(id),
      { front, behind } = this.around(i),
      over = behind.filter((j) => j > i),
      under = front.filter((j) => j < i);
    if (under.length) this.move(id, "before", this.list[Math.min(...under)].id);
    else if (over.length) {
      const last = Math.max(...over);
      if (!front.some((j) => j < last))
        return this.move(id, "after", this.list[last].id);
    }
    // Stamps that belong behind it but are still over it go under it, unless
    // they were brought there on purpose. Each stands higher than the last,
    // so this ends.
    for (const j of this.around(this.index(id)).behind.map(
      (k) => this.list[k].id,
    ))
      if (this.index(j) > this.index(id) && this.settled(j, id)) {
        this.move(j, "before", id);
        this.settle(j);
      }
  }
  /** Adds a new stamp on top of the layer, then puts it in its place. */
  add(s: MMStamp) {
    const ground = this.place(s).ground;
    let at = this.list.length;
    for (; at > 0; at--) {
      const o = this.list[at - 1];
      if (o.kind !== "stamp" || this.place(o).ground <= ground + EPS) break;
    }
    this.list = [...this.list.slice(0, at), s, ...this.list.slice(at)];
    this.settle(s.id);
  }
}

/** A layer's objects with new stamps added, each at its depth. */
export function insertByDepth(
  objects: MMObject[],
  stamps: MMStamp[],
  W: number,
  H: number,
): MMObject[] {
  const order = new Order(objects, W, H);
  for (const s of stamps) order.add(s);
  return order.list;
}

/** The stamps a new one would be drawn behind (to preview it so). */
export function stampsInFront(
  objects: MMObject[],
  s: MMStamp,
  W: number,
  H: number,
): MMStamp[] {
  const list = insertByDepth(objects, [s], W, H),
    at = list.indexOf(s),
    me = placeOf(s, W, H);
  return list
    .slice(at + 1)
    .filter(
      (o): o is MMStamp =>
        o.kind === "stamp" && !o.hidden && touch(placeOf(o, W, H), me),
    );
}

/**
 * A layer's objects after some were moved: moved stamps take the place their
 * new position gives them. One that was out of order before the move was put
 * there by hand, and stays.
 */
export function settleMoved(
  before: MMObject[],
  after: MMObject[],
  W: number,
  H: number,
): MMObject[] {
  const old = new Map(before.map((o) => [o.id, o])),
    moved = after.filter((o): o is MMStamp => {
      const was = old.get(o.id);
      return (
        o.kind === "stamp" &&
        was?.kind === "stamp" &&
        (was.x !== o.x || was.y !== o.y)
      );
    });
  if (!moved.length) return after;
  const was = new Order(before, W, H),
    now = new Order(after, W, H);
  for (const s of moved) if (was.settled(s.id)) now.settle(s.id);
  return now.list;
}
