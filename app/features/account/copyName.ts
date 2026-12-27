/** The longest name the editor's name field takes. */
const MAX_NAME = 80;

/**
 * A name for a copy: "Atlas (copy)", then "Atlas (copy 2)" and so on, the
 * first that isn't `taken`. A copy of a copy counts on from the same name.
 * `suffix` is the translated "(copy)".
 */
export function copyName(name: string, suffix: string, taken: string[]) {
  const word = suffix.replace(/^\(|\)$/g, ""),
    escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    base =
      name.trim().replace(new RegExp(`\\s*\\(${escaped}(?: \\d+)?\\)$`), "") ||
      name.trim(),
    used = new Set(taken);
  for (let n = 1; ; n++) {
    const end = n === 1 ? ` (${word})` : ` (${word} ${n})`,
      made =
        [...base]
          .slice(0, MAX_NAME - end.length)
          .join("")
          .trimEnd() + end;
    if (!used.has(made)) return made;
  }
}
