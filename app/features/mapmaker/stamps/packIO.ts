/**
 * Exporting stamps to a pack file, and importing one (see ./packFile).
 *
 * Imported pictures become a new pack of the person's own uploads, sent one
 * by one like any upload: each is decoded and drawn anew in the browser, and
 * counts towards the plan. The server takes a limited number a minute, so a
 * large pack waits its turn; its progress is kept here, not in the catalog,
 * so closing the catalog doesn't lose sight of it.
 */
import { useSyncExternalStore } from "react";
import { ApiError } from "@/lib/api/client";
import { library } from "../../account/api";
import { downloadBlob } from "../export/encodeImage";
import { stampAsset, stampSet, type StampSet } from "./catalog";
import { isBuiltinSet } from "./stampCatalog";
import {
  PACK_EXTENSION,
  PACK_LIMITS,
  PackError,
  filedCategory,
  pictureType,
  readPack,
  writePack,
  type PackManifest,
} from "./packFile";
import { loadLibrary } from "./remote";
import { addCollection } from "./shelf";
import { uploadStampFile } from "./upload";

const isOwn = (s: StampSet) => !isBuiltinSet(s) && s.creator === "me";

/** Saves sets as a pack file (a download). */
export async function exportPack(
  name: string,
  sets: StampSet[],
  options: { collection: boolean; style?: string },
) {
  const own = sets.filter(isOwn),
    pictures = new Map<string, Uint8Array>(),
    jobs: { file: string; url: string }[] = [];
  const manifest: PackManifest = {
    name,
    style: options.style ?? "",
    collection: options.collection,
    refs: sets.filter((s) => !isOwn(s)).map((s) => s.id),
    sets: own.map((s, n) => ({
      id: s.id,
      name: s.name ?? "Stamp",
      category: filedCategory(s.category),
      size: s.size,
      pivot: s.pivot,
      shadow: s.shadow,
      variants: s.assets.flatMap((key, i) => {
        const a = stampAsset(key);
        if (a?.kind !== "image") return [];
        const file = `art/${n + 1}-${i + 1}`;
        jobs.push({ file, url: a.url });
        return [
          {
            file,
            name: s.variantNames?.[i] ?? s.name ?? "Stamp",
            tags: s.variantTags?.[i] ?? s.tags,
          },
        ];
      }),
    })),
  };
  if (jobs.length > PACK_LIMITS.pictures) throw new PackError("tooBig");
  const names = new Map<string, string>();
  const next = async (): Promise<void> => {
    const job = jobs.shift();
    if (!job) return;
    const res = await fetch(job.url);
    if (!res.ok) throw new Error("download");
    const bytes = new Uint8Array(await res.arrayBuffer()),
      type = pictureType(bytes);
    if (!type) throw new Error("download");
    names.set(job.file, `${job.file}.${type}`);
    pictures.set(`${job.file}.${type}`, bytes);
    return next();
  };
  await Promise.all(Array.from({ length: 6 }, next));
  for (const s of manifest.sets)
    for (const v of s.variants) v.file = names.get(v.file)!;
  downloadBlob(
    new Blob([writePack(manifest, pictures) as BlobPart], {
      type: "application/zip",
    }),
    `${name.replace(/[^\p{L}\p{N}_ -]+/gu, "_").trim() || "stamps"}.${PACK_EXTENSION}`,
  );
}

// ---- importing -------------------------------------------------------------------------
export type ImportProblem =
  | PackError["problem"]
  /** It holds pictures, and only an account can keep them. */
  | "signIn"
  /** The plan's storage is full. */
  | "quota"
  | "failed"
  /** Too many collections. */
  | "full";
export type ImportState =
  | { kind: "busy"; done: number; total: number; waiting: boolean }
  | { kind: "done"; name: string; missing: number; collection: string | null }
  | { kind: "error"; problem: ImportProblem; done: number; total: number };
let state: ImportState | null = null;
const listeners = new Set<() => void>();
function show(next: ImportState | null) {
  state = next;
  listeners.forEach((l) => l());
}
export const clearImport = () => show(null);
export const useImport = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => state,
    () => null,
  );

const RETRY_MS = 10_000,
  RETRIES = 12;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function importPack(file: File, signedIn: boolean) {
  if (state?.kind === "busy") return;
  let done = 0,
    total = 0,
    uploaded = false;
  const busy = (waiting = false) =>
    show({ kind: "busy", done, total, waiting });
  busy();
  try {
    if (file.size > PACK_LIMITS.file) throw new PackError("tooBig");
    const { manifest, pictures } = readPack(
      new Uint8Array(await file.arrayBuffer()),
    );
    total = manifest.sets.reduce((n, s) => n + s.variants.length, 0);
    if (total && !signedIn)
      return show({ kind: "error", problem: "signIn", done, total });
    const made: string[] = [];
    if (total) {
      const pack = await library.createPack({
        name: manifest.name,
        style: manifest.style || null,
      });
      uploaded = true;
      for (const [n, s] of manifest.sets.entries()) {
        const key = s.variants.length > 1 ? `set-${n + 1}` : null;
        for (const v of s.variants) {
          const bytes = pictures.get(v.file)!,
            picture = new File([bytes as BlobPart], v.name, {
              type: `image/${pictureType(bytes)}`,
            });
          for (let tries = 0; ; tries++) {
            busy(tries > 0);
            try {
              const asset = await uploadStampFile(pack.id, picture, {
                name: v.name,
                set_key: key,
                category: s.category,
                tags: v.tags,
                meta: { pivot: s.pivot, size: s.size, shadow: s.shadow },
              });
              if (!key) made.push(`s:${pack.id}:one-${asset.id}`);
              break;
            } catch (e) {
              const limited = e instanceof ApiError && e.status === 429;
              if (!limited || tries >= RETRIES) throw e;
              busy(true);
              await wait(RETRY_MS);
            }
          }
          done++;
          busy();
        }
        if (key) made.push(`s:${pack.id}:${key}`);
      }
      await loadLibrary();
      uploaded = false;
    }
    // Stamps this copy of the app doesn't offer (an official pack since withdrawn).
    const known = manifest.refs.filter((id) => stampSet(id)),
      missing = manifest.refs.length - known.length;
    let collection: string | null = null;
    if (manifest.collection) {
      collection = addCollection(manifest.name, [...known, ...made]);
      if (!collection)
        return show({ kind: "error", problem: "full", done, total });
    }
    show({ kind: "done", name: manifest.name, missing, collection });
  } catch (e) {
    // What made it up stays, and is listed.
    if (uploaded) await loadLibrary();
    show({
      kind: "error",
      problem:
        e instanceof PackError
          ? e.problem
          : e instanceof ApiError && e.code === "plan_limit_reached"
            ? "quota"
            : "failed",
      done,
      total,
    });
  }
}
