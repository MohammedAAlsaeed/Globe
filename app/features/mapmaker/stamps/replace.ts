/**
 * Which stamps "Replace…" changes: the selected ones, or every similar one —
 * the same stamp, in any variant — in their layers or on the whole map.
 * Locked layers are left alone. Pure.
 */
import type { MMLayer, MMStamp } from "../types";
import { setOfAsset } from "./catalog";

export type ReplaceScope = "selected" | "layer" | "map";

/** What makes stamps similar: their set (or, no longer known, the picture). */
const kindOf = (o: MMStamp) => setOfAsset(o.asset)?.id ?? o.asset;

/** `layers`: as they are edited, locked by their folders too. */
export function replaceTargets(
  layers: MMLayer[],
  selected: ReadonlySet<string>,
  scope: ReplaceScope,
): MMStamp[] {
  const open = layers.filter((l) => !l.locked),
    stampsOf = (l: MMLayer) =>
      l.objects.filter((o): o is MMStamp => o.kind === "stamp"),
    chosen = open.flatMap((l) => stampsOf(l).filter((o) => selected.has(o.id)));
  if (scope === "selected") return chosen;
  const kinds = new Set(chosen.map(kindOf));
  return (
    scope === "map"
      ? open
      : open.filter((l) => l.objects.some((o) => selected.has(o.id)))
  ).flatMap((l) => stampsOf(l).filter((o) => kinds.has(kindOf(o))));
}
