/**
 * Stamp pack files (.stamps): a pack or a collection to keep, or to give to
 * someone. A zip holding
 *
 *   pack.json   the pack's name and style, and its sets — each with its
 *               category, tags, how it is placed, and its variants
 *   art/…       the variants' pictures (only pictures the person uploaded)
 *
 * Stamps the app offers anyway (built in, official) are listed by id, never
 * copied. Files come from anywhere, so reading one trusts nothing: sizes and
 * counts are bounded before anything is unpacked, and pictures are told by
 * their bytes. Pure (no DOM, no network).
 */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { STAMP_CATEGORIES, type StampCategory } from "./catalog";

export const PACK_EXTENSION = "stamps";
const FORMAT = "idrisi-stamps",
  VERSION = 1,
  MB = 1024 * 1024;
export const PACK_LIMITS = {
  file: 200 * MB,
  pictures: 500,
  picture: 10 * MB,
  manifest: 2 * MB,
};

export interface PackVariant {
  /** Its picture's name in the file. */
  file: string;
  name: string;
  tags: string[];
}
export interface PackSet {
  /** The set's id where it was exported. */
  id: string;
  name: string;
  /** null: not filed under any. */
  category: StampCategory | null;
  size: number;
  pivot: "base" | "center";
  shadow: boolean;
  variants: PackVariant[];
}
export interface PackManifest {
  name: string;
  style: string;
  /** Comes back as a collection (else as a pack of uploads only). */
  collection: boolean;
  /** Stamps the app offers, by set id. */
  refs: string[];
  sets: PackSet[];
}
export type PackProblem = "notPack" | "tooNew" | "tooBig" | "broken";
export class PackError extends Error {
  constructor(readonly problem: PackProblem) {
    super(problem);
  }
}

const CATEGORIES = new Set<string>(
  STAMP_CATEGORIES.map((c) => c.key).filter(
    (k) => k !== "library" && k !== "custom",
  ),
);
/** The category as it is filed (uploads not filed anywhere have none). */
export const filedCategory = (c: string): StampCategory | null =>
  CATEGORIES.has(c) ? (c as StampCategory) : null;

/** A picture's type, from its first bytes; null when it is something else. */
export function pictureType(b: Uint8Array): "png" | "webp" | "jpeg" | null {
  const at = (i: number, text: string) =>
    [...text].every((ch, k) => b[i + k] === ch.charCodeAt(0));
  if (b[0] === 0x89 && at(1, "PNG")) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (at(0, "RIFF") && at(8, "WEBP")) return "webp";
  return null;
}

export function writePack(
  manifest: PackManifest,
  pictures: ReadonlyMap<string, Uint8Array>,
): Uint8Array {
  const json = JSON.stringify(
    { format: FORMAT, version: VERSION, ...manifest },
    null,
    1,
  );
  return zipSync({
    "pack.json": strToU8(json),
    // Pictures are compressed already.
    ...Object.fromEntries(
      [...pictures].map(([name, bytes]) => [name, [bytes, { level: 0 }]]),
    ),
  });
}

const text = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const tagsOf = (v: unknown) =>
  [
    ...new Set(
      list(v)
        .map((x) => text(x, 32))
        .filter(Boolean),
    ),
  ].slice(0, 20);
const record = (v: unknown) => (v ?? {}) as Record<string, unknown>;

export function readPack(bytes: Uint8Array): {
  manifest: PackManifest;
  pictures: Map<string, Uint8Array>;
} {
  if (bytes.length > PACK_LIMITS.file) throw new PackError("tooBig");
  let files: Record<string, Uint8Array>,
    total = 0,
    count = 0;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        const json = f.name === "pack.json";
        if (!json && !/^art\/[\w-]+\.(png|webp|jpe?g)$/.test(f.name))
          return false;
        total += f.originalSize;
        if (
          f.originalSize >
            (json ? PACK_LIMITS.manifest : PACK_LIMITS.picture) ||
          total > PACK_LIMITS.file ||
          (!json && ++count > PACK_LIMITS.pictures)
        )
          throw new PackError("tooBig");
        return true;
      },
    });
  } catch (e) {
    throw e instanceof PackError ? e : new PackError("notPack");
  }
  if (!files["pack.json"]) throw new PackError("notPack");
  let raw: Record<string, unknown>;
  try {
    raw = record(JSON.parse(strFromU8(files["pack.json"])));
  } catch {
    throw new PackError("notPack");
  }
  if (raw.format !== FORMAT) throw new PackError("notPack");
  if (typeof raw.version !== "number" || raw.version > VERSION)
    throw new PackError("tooNew");

  const pictures = new Map<string, Uint8Array>();
  const sets = list(raw.sets).map((x): PackSet => {
    const s = record(x),
      name = text(s.name, 80) || "Stamp";
    return {
      id: text(s.id, 120),
      name,
      category: filedCategory(text(s.category, 32)),
      size:
        typeof s.size === "number" && s.size >= 0.003 && s.size <= 0.5
          ? s.size
          : 0.05,
      pivot: s.pivot === "base" ? "base" : "center",
      shadow: s.shadow === true,
      variants: list(s.variants).map((y) => {
        const v = record(y),
          file = text(v.file, 200),
          picture = Object.hasOwn(files, file) ? files[file] : undefined;
        if (!picture || !pictureType(picture)) throw new PackError("broken");
        pictures.set(file, picture);
        return {
          file,
          name: text(v.name, 80) || name,
          tags: tagsOf(v.tags),
        };
      }),
    };
  });
  const manifest: PackManifest = {
    name: text(raw.name, 60) || "Stamps",
    style: text(raw.style, 40),
    collection: raw.collection === true,
    refs: [
      ...new Set(
        list(raw.refs)
          .map((x) => text(x, 120))
          .filter((x) => /^[\w:.-]+$/.test(x)),
      ),
    ].slice(0, 500),
    sets: sets.filter((s) => s.variants.length),
  };
  if (!manifest.sets.length && !manifest.refs.length)
    throw new PackError("broken");
  return { manifest, pictures };
}
