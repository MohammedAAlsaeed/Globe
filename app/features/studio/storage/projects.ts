import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { validateDocument } from "../domain/validation";
import type { StudioDocument } from "../domain/types";
/** Where a print studio source came from (a map handed off from the editor). */
export interface SourceOrigin {
  kind: "editor";
  /** The map's name in the editor. */
  name: string;
  /** Its cloud id, for the way back to the editor (null: on this device). */
  mapId: string | null;
  /** The map's background (its sea), to fill the globe around a non-2:1 map. */
  background: string;
  /** Designed as a globe in the editor (with its gores set there): it opens
   * on the globe whatever its shape. */
  globe?: boolean;
}
export interface SavedProject {
  document: StudioDocument;
  source: Blob;
  filename: string;
  origin?: SourceOrigin;
}
/** A stored or imported origin, if it is a valid one (untrusted input). */
export function validOrigin(v: unknown): SourceOrigin | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  return o.kind === "editor" &&
    typeof o.name === "string" &&
    o.name.length <= 100 &&
    (o.mapId === null ||
      (typeof o.mapId === "string" && /^[\w-]{1,64}$/.test(o.mapId))) &&
    typeof o.background === "string" &&
    /^#[0-9a-f]{6}$/i.test(o.background) &&
    (o.globe === undefined || typeof o.globe === "boolean")
    ? {
        kind: "editor",
        name: o.name,
        mapId: o.mapId as string | null,
        background: o.background,
        ...(o.globe ? { globe: true } : {}),
      }
    : undefined;
}
export async function checkImage(blob: Blob) {
  if (blob.size > 40 * 1024 * 1024) throw new Error("errorImage");
  const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const png =
      head[0] === 137 && head[1] === 80 && head[2] === 78 && head[3] === 71,
    jpg = head[0] === 255 && head[1] === 216,
    webp =
      String.fromCharCode(...head.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...head.slice(8, 12)) === "WEBP";
  if (!png && !jpg && !webp) throw new Error("errorImage");
  const bitmap = await createImageBitmap(blob);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  if (size.width * size.height > 60e6) throw new Error("errorImage");
  return size;
}
export async function encodeProject(project: SavedProject) {
  const meta = {
    version: 1,
    document: project.document,
    filename: project.filename,
    mime: project.source.type,
    origin: project.origin,
  };
  return new Blob(
    [
      new Uint8Array(
        zipSync(
          {
            "project.json": strToU8(JSON.stringify(meta)),
            "source.image": new Uint8Array(await project.source.arrayBuffer()),
          },
          { level: 0 },
        ),
      ),
    ],
    { type: "application/zip" },
  );
}
export async function decodeProject(file: File): Promise<SavedProject> {
  if (file.size > 60 * 1024 * 1024) throw new Error("invalidProject");
  let total = 0;
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => {
      if (!["project.json", "source.image"].includes(entry.name)) return false;
      total += entry.originalSize;
      if (
        total > 60 * 1024 * 1024 ||
        (entry.name === "project.json" && entry.originalSize > 8 * 1024 * 1024)
      )
        throw new Error("invalidProject");
      return true;
    },
  });
  if (!entries["project.json"] || !entries["source.image"])
    throw new Error("invalidProject");
  const meta = JSON.parse(strFromU8(entries["project.json"]));
  if (
    meta.version !== 1 ||
    !["image/png", "image/jpeg", "image/webp"].includes(meta.mime) ||
    typeof meta.filename !== "string"
  )
    throw new Error("invalidProject");
  const document = validateDocument(meta.document),
    source = new Blob([new Uint8Array(entries["source.image"])], {
      type: meta.mime,
    });
  await checkImage(source);
  return {
    document,
    source,
    filename: meta.filename.slice(0, 200),
    origin: validOrigin(meta.origin),
  };
}
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("al-idrisi-atelier", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("projects");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("storageError"));
  });
}
export async function saveLocal(project: SavedProject) {
  const database = await db();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction("projects", "readwrite");
      tx.objectStore("projects").put(project, "draft");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error("storageError"));
    });
  } finally {
    database.close();
  }
}
export async function loadLocal(): Promise<SavedProject | null> {
  const database = await db();
  try {
    return await new Promise((resolve, reject) => {
      const request = database
        .transaction("projects")
        .objectStore("projects")
        .get("draft");
      request.onsuccess = () => {
        try {
          if (!request.result) return resolve(null);
          resolve({
            ...request.result,
            document: validateDocument(request.result.document),
            origin: validOrigin(request.result.origin),
          });
        } catch {
          reject(new Error("invalidProject"));
        }
      };
      request.onerror = () => reject(new Error("storageError"));
    });
  } finally {
    database.close();
  }
}
/**
 * Hands a rasterized map off from the standalone map creator into the
 * print studio: the drawn map becomes the studio's new source image,
 * under its own key so it never collides with the "draft" auto-save.
 */
export async function saveHandoff(project: SavedProject) {
  const database = await db();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction("projects", "readwrite");
      tx.objectStore("projects").put(project, "handoff");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error("storageError"));
    });
  } finally {
    database.close();
  }
}
export async function loadHandoff(): Promise<SavedProject | null> {
  const database = await db();
  try {
    return await new Promise((resolve, reject) => {
      const request = database
        .transaction("projects")
        .objectStore("projects")
        .get("handoff");
      request.onsuccess = () => {
        try {
          if (!request.result) return resolve(null);
          resolve({
            ...request.result,
            document: validateDocument(request.result.document),
            origin: validOrigin(request.result.origin),
          });
        } catch {
          reject(new Error("invalidProject"));
        }
      };
      request.onerror = () => reject(new Error("storageError"));
    });
  } finally {
    database.close();
  }
}
export async function clearHandoff() {
  const database = await db();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction("projects", "readwrite");
      tx.objectStore("projects").delete("handoff");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error("storageError"));
    });
  } finally {
    database.close();
  }
}
