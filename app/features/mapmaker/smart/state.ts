/**
 * Smart brushes of the Stamp Tool: one stroke makes a whole forest, a
 * mountain range or a town (./generate). What they place are ordinary
 * stamps and lines, each edited, moved or deleted on its own.
 *
 * Here: their settings, the ready-made mixes, and remembering both.
 */
import { stampSet } from "../stamps/catalog";

export type SmartKind = "forest" | "mountains" | "city";
export const SMART_KINDS: SmartKind[] = ["forest", "mountains", "city"];

/** A stamp set and its share among the others (any positive numbers). */
export interface MixItem {
  set: string;
  weight: number;
}
export type Mix = MixItem[];

/** Lengths are fractions of the map width; sizes multiply each stamp's own. */
export interface ForestSettings {
  trees: Mix;
  /** Brush diameter. */
  area: number;
  size: number;
  /** 0..1 */
  density: number;
  /** 0..1: clearings and thinner parts. */
  patchy: number;
  /** 0..1: how much smaller trees get at the forest's edge. */
  edge: number;
}
export interface MountainSettings {
  peaks: Mix;
  hills: Mix;
  /** Width of the range, foothills included. */
  breadth: number;
  size: number;
  density: number;
  /** 0..1: how many foothills. */
  foothills: number;
}
export interface CitySettings {
  buildings: Mix;
  /** The landmark at the centre (a stamp set), or none. */
  landmark: string | null;
  size: number;
  density: number;
  /** 0 none … 1 many. */
  streets: number;
  walls: boolean;
}
export interface SmartState {
  /** null: the Stamp Tool places stamps as usual. */
  kind: SmartKind | null;
  /** Leave water, rivers, roads and buildings free. */
  avoid: boolean;
  forest: ForestSettings;
  mountains: MountainSettings;
  city: CitySettings;
}

const mix = (text: string): Mix =>
  text.split(" ").map((part) => {
    const [set, weight] = part.split(":");
    return { set: `id-${set}`, weight: Number(weight) };
  });

export const FOREST_MIXES: Record<string, Mix> = {
  broadleaf: mix("oaks:60 groves:30 ancientTrees:10"),
  pine: mix("pines:65 pineWoods:35"),
  mixed: mix("oaks:45 pines:45 ancientTrees:10"),
  autumn: mix("autumnWoods:75 oaks:25"),
  snow: mix("snowWoods:80 pines:20"),
  palms: mix("palms:70 palmGroves:30"),
  jungle: mix("jungle:60 palms:30 flowers:10"),
};
export const MOUNTAIN_MIXES: Record<string, { peaks: Mix; hills: Mix }> = {
  rocky: {
    peaks: mix("peaks:60 sharpPeaks:20 ranges:20"),
    hills: mix("hills:85 boulders:15"),
  },
  snowy: {
    peaks: mix("snowPeaks:70 snowRanges:30"),
    hills: mix("snowHills:100"),
  },
  volcanic: {
    peaks: mix("volcanoes:35 peaks:65"),
    hills: mix("basalt:50 hills:50"),
  },
  desert: {
    peaks: mix("mesas:100"),
    hills: mix("dunes:60 hoodoos:40"),
  },
};
export const CITY_MIXES: Record<
  string,
  { buildings: Mix; landmark: string | null }
> = {
  medieval: {
    buildings: mix("houses:70 cottages:22 towers:8"),
    landmark: "id-castles",
  },
  arabian: {
    buildings: mix("arabTowns:92 mosques:8"),
    landmark: "id-mosques",
  },
  camp: { buildings: mix("tents:100"), landmark: "id-desertForts" },
};

export const SMART_DEFAULTS: SmartState = {
  kind: null,
  avoid: true,
  forest: {
    trees: FOREST_MIXES.mixed,
    area: 0.12,
    size: 0.7,
    density: 0.6,
    patchy: 0.35,
    edge: 0.5,
  },
  mountains: {
    ...MOUNTAIN_MIXES.rocky,
    breadth: 0.11,
    size: 1.15,
    density: 0.6,
    foothills: 0.6,
  },
  city: {
    ...CITY_MIXES.medieval,
    size: 0.6,
    density: 0.6,
    streets: 0.5,
    walls: true,
  },
};
/** What the sliders allow, and what a remembered value is kept within. */
export const SMART_RANGES = {
  area: [0.02, 0.5],
  breadth: [0.03, 0.4],
  size: [0.2, 2.5],
  share: [0, 1],
} as const;
export const MAX_MIX = 8;

/** The sets of a mix that can be placed now. */
export const usable = (m: Mix): Mix =>
  m.filter((i) => {
    const set = stampSet(i.set);
    return i.weight > 0 && !!set && !set.locked && set.assets.length > 0;
  });
export const sameMix = (a: Mix, b: Mix) =>
  a.length === b.length &&
  a.every((x, i) => x.set === b[i].set && x.weight === b[i].weight);
/** The share a set has in the ready-made mix of the same stamps (what its
 * reset returns to). */
export function presetWeight(m: Mix, set: string): number {
  const all = [
      ...Object.values(FOREST_MIXES),
      ...Object.values(MOUNTAIN_MIXES).flatMap((x) => [x.peaks, x.hills]),
      ...Object.values(CITY_MIXES).map((x) => x.buildings),
    ],
    same = all.find(
      (p) => p.length === m.length && p.every((x, i) => x.set === m[i].set),
    );
  return same?.find((i) => i.set === set)?.weight ?? 50;
}
/** Adds a set with an average share (once). */
export function addToMix(m: Mix, set: string): Mix {
  if (m.length >= MAX_MIX || m.some((i) => i.set === set)) return m;
  const total = m.reduce((n, i) => n + i.weight, 0);
  return [
    ...m,
    { set, weight: m.length ? Math.max(1, Math.round(total / m.length)) : 50 },
  ];
}

/** Settings as saved, with anything missing or out of range put right. */
export function readSmart(v: unknown): SmartState {
  const d = SMART_DEFAULTS,
    rec = (x: unknown) =>
      (x && typeof x === "object" ? x : {}) as Record<string, unknown>,
    s = rec(v),
    f = rec(s.forest),
    m = rec(s.mountains),
    c = rec(s.city);
  const num = (
    x: unknown,
    [lo, hi]: readonly [number, number],
    fallback: number,
  ) =>
    typeof x === "number" && Number.isFinite(x)
      ? Math.max(lo, Math.min(hi, x))
      : fallback;
  const mixOf = (x: unknown, fallback: Mix): Mix => {
    if (!Array.isArray(x)) return fallback;
    const list = x
      .map(rec)
      .filter((i) => typeof i.set === "string" && typeof i.weight === "number")
      .slice(0, MAX_MIX)
      .map((i) => ({
        set: i.set as string,
        weight: num(i.weight, [0, 100], 0),
      }));
    return list.length ? list : fallback;
  };
  const R = SMART_RANGES;
  return {
    kind: SMART_KINDS.includes(s.kind as SmartKind)
      ? (s.kind as SmartKind)
      : null,
    avoid: typeof s.avoid === "boolean" ? s.avoid : d.avoid,
    forest: {
      trees: mixOf(f.trees, d.forest.trees),
      area: num(f.area, R.area, d.forest.area),
      size: num(f.size, R.size, d.forest.size),
      density: num(f.density, R.share, d.forest.density),
      patchy: num(f.patchy, R.share, d.forest.patchy),
      edge: num(f.edge, R.share, d.forest.edge),
    },
    mountains: {
      peaks: mixOf(m.peaks, d.mountains.peaks),
      hills: mixOf(m.hills, d.mountains.hills),
      breadth: num(m.breadth, R.breadth, d.mountains.breadth),
      size: num(m.size, R.size, d.mountains.size),
      density: num(m.density, R.share, d.mountains.density),
      foothills: num(m.foothills, R.share, d.mountains.foothills),
    },
    city: {
      buildings: mixOf(c.buildings, d.city.buildings),
      landmark:
        c.landmark === null || typeof c.landmark === "string"
          ? c.landmark
          : d.city.landmark,
      size: num(c.size, R.size, d.city.size),
      density: num(c.density, R.share, d.city.density),
      streets: num(c.streets, R.share, d.city.streets),
      walls: typeof c.walls === "boolean" ? c.walls : d.city.walls,
    },
  };
}

const KEY = "mapmaker-smart-brushes";
export function loadSmart(): SmartState {
  try {
    return readSmart(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return SMART_DEFAULTS;
  }
}
export function saveSmart(s: SmartState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}
