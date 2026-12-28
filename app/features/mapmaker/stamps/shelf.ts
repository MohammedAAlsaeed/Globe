/**
 * The person's own shelf in the Stamp Catalog:
 *
 *   recently used  the sets placed last on this device, whichever the map
 *   collections    named lists of sets ("My desert map"), from any pack,
 *                  kept on the device and with the account
 *
 * A collection holds set ids only; sets that are gone just aren't shown.
 */
import { useSyncExternalStore } from "react";
import { stamps as stampsApi } from "../../account/api";

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
function read(key: string): unknown {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null");
  } catch {
    return null; // unreadable: start afresh
  }
}
function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: kept for this page
  }
}
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

// ---- recently used ---------------------------------------------------------------------
const RECENT_KEY = "idrisi.stamps.recent.v1";
const MAX_RECENT = 24;
let recent = strings(read(RECENT_KEY)).slice(0, MAX_RECENT);
const NONE: string[] = [];
/** Stamps of these sets were placed (the last one is the newest). */
export function noteRecent(sets: string[]) {
  const next = [...new Set([...sets].reverse().concat(recent))].slice(
    0,
    MAX_RECENT,
  );
  if (next.every((id, i) => id === recent[i]) && next.length === recent.length)
    return;
  recent = next;
  write(RECENT_KEY, recent);
  changed();
}
export const useRecentSets = () =>
  useSyncExternalStore(
    subscribe,
    () => recent,
    () => NONE,
  );

// ---- collections -----------------------------------------------------------------------
export interface StampCollection {
  id: string;
  name: string;
  sets: string[];
}
/** What the device keeps. `owner`: the account it was last the same as. */
export interface Shelf {
  items: StampCollection[];
  updatedAt: number;
  owner: string | null;
}
/** As the server allows (StampCollectionsController). */
export const MAX_COLLECTIONS = 40,
  MAX_COLLECTION_SETS = 500,
  MAX_COLLECTION_NAME = 60;

const cleanName = (name: string) => name.trim().slice(0, MAX_COLLECTION_NAME);
/** Any value → valid collections. */
export function readCollections(v: unknown): StampCollection[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(
      (x): x is StampCollection =>
        !!x &&
        typeof x.id === "string" &&
        typeof x.name === "string" &&
        !!x.name.trim(),
    )
    .slice(0, MAX_COLLECTIONS)
    .map((x) => ({
      id: x.id,
      name: cleanName(x.name),
      sets: [...new Set(strings(x.sets))].slice(0, MAX_COLLECTION_SETS),
    }));
}

/**
 * The device's shelf meets the account's. The same person: the newer copy
 * stands. Made signed out: both are kept. Someone else's: the account's.
 * `push`: the account's copy is to be brought up to date.
 */
export function mergeShelves(
  local: Shelf,
  remote: { items: StampCollection[]; updated_at: number },
  user: string,
  now: number,
): { shelf: Shelf; push: boolean } {
  const theirs: Shelf = {
    items: remote.items,
    updatedAt: remote.updated_at,
    owner: user,
  };
  if (local.owner === user)
    return local.updatedAt > remote.updated_at
      ? { shelf: local, push: true }
      : { shelf: theirs, push: false };
  if (local.owner !== null || !local.items.length)
    return { shelf: theirs, push: false };
  const known = new Set(remote.items.map((c) => c.id)),
    added = local.items.filter((c) => !known.has(c.id));
  return added.length
    ? {
        shelf: {
          items: [...remote.items, ...added].slice(0, MAX_COLLECTIONS),
          updatedAt: now,
          owner: user,
        },
        push: true,
      }
    : { shelf: theirs, push: false };
}

const SHELF_KEY = "idrisi.stamps.collections.v1";
const EMPTY: Shelf = { items: [], updatedAt: 0, owner: null };
let shelf: Shelf = (() => {
  const raw = read(SHELF_KEY) as Partial<Shelf> | null;
  return raw && typeof raw === "object"
    ? {
        items: readCollections(raw.items),
        updatedAt: Number(raw.updatedAt) || 0,
        owner: typeof raw.owner === "string" ? raw.owner : null,
      }
    : EMPTY;
})();
let user: string | null = null,
  pushTimer: ReturnType<typeof setTimeout> | null = null;

function keep(next: Shelf) {
  shelf = next;
  write(SHELF_KEY, shelf);
  changed();
}
function schedulePush() {
  if (!user) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    if (!user || shelf.owner !== user) return;
    void stampsApi
      .saveCollections({ items: shelf.items, updated_at: shelf.updatedAt })
      .catch(() => {
        // kept on this device; sent again with the next change
      });
  }, 800);
}
function change(items: StampCollection[]) {
  keep({ ...shelf, items, updatedAt: Date.now() });
  schedulePush();
}

export const collections = () => shelf.items;
export const useCollections = () =>
  useSyncExternalStore(
    subscribe,
    () => shelf.items,
    () => EMPTY.items,
  );
/** Makes a collection; its id, or null when there are too many (or no name). */
export function addCollection(
  name: string,
  sets: string[] = [],
): string | null {
  if (!cleanName(name) || shelf.items.length >= MAX_COLLECTIONS) return null;
  const id = `c${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
  change([
    ...shelf.items,
    {
      id,
      name: cleanName(name),
      sets: [...new Set(sets)].slice(0, MAX_COLLECTION_SETS),
    },
  ]);
  return id;
}
export function renameCollection(id: string, name: string) {
  if (cleanName(name))
    change(
      shelf.items.map((c) =>
        c.id === id ? { ...c, name: cleanName(name) } : c,
      ),
    );
}
export function removeCollection(id: string) {
  change(shelf.items.filter((c) => c.id !== id));
}
/** Puts a set in a collection, or takes it out. */
export function toggleInCollection(id: string, set: string) {
  change(
    shelf.items.map((c) =>
      c.id !== id
        ? c
        : {
            ...c,
            sets: c.sets.includes(set)
              ? c.sets.filter((x) => x !== set)
              : [...c.sets, set].slice(0, MAX_COLLECTION_SETS),
          },
    ),
  );
}

/** Signed in (or out: null): the account's collections come and go. */
export async function syncCollections(userId: string | null) {
  user = userId;
  if (!userId) return;
  try {
    const remote = await stampsApi.collections();
    if (user !== userId) return;
    const merged = mergeShelves(
      shelf,
      { items: readCollections(remote.items), updated_at: remote.updated_at },
      userId,
      Date.now(),
    );
    keep(merged.shelf);
    if (merged.push) schedulePush();
  } catch {
    // offline, or an older API: the device's copy stands
  }
}
