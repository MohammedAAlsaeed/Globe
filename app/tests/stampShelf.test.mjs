// The Stamp Catalog's library features: what environments and civilizations
// stamps suit, which stamps a replacement reaches, collections meeting the
// account's, and pack files (which come from anywhere, so nothing in them is
// trusted).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { allSets } from "../features/mapmaker/stamps/catalog.ts";
import {
  CULTURES,
  ENVIRONMENTS,
  stampFacets,
} from "../features/mapmaker/stamps/facets.ts";
import { catalogStamps } from "../features/mapmaker/stamps/stampCatalog.ts";
import { replaceTargets } from "../features/mapmaker/stamps/replace.ts";
import {
  mergeShelves,
  readCollections,
} from "../features/mapmaker/stamps/shelf.ts";
import {
  PACK_LIMITS,
  readPack,
  writePack,
} from "../features/mapmaker/stamps/packFile.ts";
import { stampsAr, stampsEn } from "../lib/locales/stamps.ts";

const facetsOf = (id) => stampFacets(allSets().find((s) => s.id === id));

test("stamps are classified by the environment and civilization they suit", () => {
  assert.deepEqual(facetsOf("id-dunes").environments, ["desert"]);
  assert.deepEqual(facetsOf("id-snowWoods").environments, ["woodland", "snow"]);
  assert.deepEqual(facetsOf("id-palms").environments, ["tropical"]);
  assert.deepEqual(facetsOf("id-desertForts").cultures, ["arab"]);
  assert.deepEqual(facetsOf("id-castles").cultures, ["european"]);
  assert.deepEqual(facetsOf("id-peaks").cultures, []);
  // Every choice of the built-in ones leads somewhere.
  const all = allSets().map(stampFacets);
  for (const e of ENVIRONMENTS)
    assert.ok(
      all.some((f) => f.environments.includes(e)),
      e,
    );
  // An uploaded stamp, by its own words, in either language and any spelling.
  const up = (tags, category = "custom") => stampFacets({ tags, category });
  assert.deepEqual(up(["صحراء", "Roman"]), {
    environments: ["desert"],
    cultures: ["ancient"],
  });
  assert.deepEqual(up(["اسلامية"]).cultures, ["arab"]);
  assert.deepEqual(up([], "water").environments, ["sea"]);
  assert.deepEqual(up(["dragon"]), { environments: [], cultures: [] });
});

test("every classification has a name in both languages, and is searched by", () => {
  for (const k of [
    ...ENVIRONMENTS.map((e) => `stcEnv_${e}`),
    ...CULTURES.map((c) => `stcCulture_${c}`),
  ]) {
    assert.ok(stampsEn[k], k);
    assert.ok(stampsAr[k], k);
  }
  const castles = catalogStamps(allSets(), (k) => [
    stampsEn[k] ?? k,
    stampsAr[k] ?? k,
  ]).find((x) => x.id === "id-castles");
  assert.ok(castles.index.all.includes("european"));
});

test("replacing reaches the similar stamps of unlocked layers only", () => {
  const s = (id, asset) => ({ id, kind: "stamp", asset });
  const layers = [
    {
      id: "A",
      locked: false,
      objects: [
        s("1", "b:id-pines:0"),
        s("2", "b:id-pines:2"),
        s("3", "b:id-oaks:0"),
        { id: "4", kind: "text" },
      ],
    },
    {
      id: "B",
      locked: false,
      objects: [s("5", "b:id-pines:1"), s("6", "u:gone")],
    },
    { id: "C", locked: true, objects: [s("7", "b:id-pines:1")] },
  ];
  const ids = (selected, scope) =>
    replaceTargets(layers, new Set(selected), scope).map((o) => o.id);
  assert.deepEqual(ids(["1"], "selected"), ["1"]);
  assert.deepEqual(ids(["1"], "layer"), ["1", "2"]);
  assert.deepEqual(ids(["1"], "map"), ["1", "2", "5"]);
  assert.deepEqual(ids(["1", "3"], "map"), ["1", "2", "3", "5"]);
  // A picture no longer in the library is similar only to itself.
  assert.deepEqual(ids(["6"], "map"), ["6"]);
  assert.deepEqual(ids([], "map"), []);
});

test("collections made signed out are never lost to the account's", () => {
  const c = (id, name = id) => ({ id, name, sets: ["id-dunes"] });
  const remote = { items: [c("a")], updated_at: 100 };
  const meet = (items, updatedAt, owner) =>
    mergeShelves({ items, updatedAt, owner }, remote, "me", 999);
  const ids = (m) => m.shelf.items.map((x) => x.id);
  // Made as a guest, later than the account's copy: both are kept.
  const both = meet([c("b")], 500, null);
  assert.deepEqual(ids(both), ["a", "b"]);
  assert.equal(both.push, true);
  assert.equal(both.shelf.updatedAt, 999);
  assert.equal(both.shelf.owner, "me");
  // The same person: the newer copy, so deletions last.
  assert.deepEqual(ids(meet([], 500, "me")), []);
  assert.equal(meet([], 500, "me").push, true);
  assert.deepEqual(ids(meet([c("b")], 50, "me")), ["a"]);
  // Somebody else's device copy never reaches this account.
  const other = meet([c("b")], 500, "them");
  assert.deepEqual(ids(other), ["a"]);
  assert.equal(other.push, false);
  // A new device takes the account's.
  assert.deepEqual(ids(meet([], 0, null)), ["a"]);

  assert.deepEqual(readCollections([{ id: 1 }, null, c("x", "  ")]), []);
  assert.deepEqual(
    readCollections([{ id: "x", name: " N ", sets: ["p", "p", 3] }]),
    [{ id: "x", name: "N", sets: ["p"] }],
  );
});

const art = new Uint8Array(
  readFileSync(
    new URL("../public/stamps/idrisi-v1/peaks-1.webp", import.meta.url),
  ),
);
const set = {
  id: "s:P:forts",
  name: "حصون",
  category: "settlements",
  size: 0.06,
  pivot: "base",
  shadow: true,
  variants: [
    { file: "art/1-1.webp", name: "Ribat", tags: ["fort", "قلعة"] },
    { file: "art/1-2.webp", name: "Qasr", tags: [] },
  ],
};
const manifest = {
  name: "المغرب",
  style: "Idrisi",
  collection: true,
  refs: ["id-dunes", "s:01JC:palms"],
  sets: [set],
};
const pictures = new Map([
  ["art/1-1.webp", art],
  ["art/1-2.webp", art],
]);

test("a pack file comes back as it was: pictures, categories and tags", () => {
  const back = readPack(writePack(manifest, pictures));
  assert.deepEqual(back.manifest, manifest);
  assert.deepEqual(back.pictures.get("art/1-2.webp"), art);
});

test("a pack file that isn't right is refused, or put right", () => {
  const file = (json, files = {}) =>
    zipSync({
      "pack.json": strToU8(
        typeof json === "string"
          ? json
          : JSON.stringify({ format: "idrisi-stamps", version: 1, ...json }),
      ),
      ...files,
    });
  const refused = (bytes, problem) =>
    assert.throws(
      () => readPack(bytes),
      (e) => e.problem === problem,
      problem,
    );
  refused(strToU8("not a zip"), "notPack");
  refused(zipSync({ "a.txt": strToU8("x") }), "notPack");
  refused(file("{"), "notPack");
  refused(file("null"), "notPack");
  refused(file({ format: "other" }), "notPack");
  refused(file({ version: 2 }), "tooNew");
  refused(file({}), "broken");
  refused(file({ sets: [set] }), "broken"); // no pictures
  refused(file({ sets: [{ variants: [{ file: "constructor" }] }] }), "broken");
  // What says it is a picture and isn't.
  const script = { "art/1-1.webp": strToU8("<svg onload=alert(1)>") };
  refused(
    file({ sets: [{ variants: [{ file: "art/1-1.webp" }] }] }, script),
    "broken",
  );
  // Small in the file, huge once unpacked.
  const bomb = new Uint8Array(PACK_LIMITS.picture + 1);
  refused(file({ refs: ["id-dunes"] }, { "art/1-1.webp": bomb }), "tooBig");

  const { manifest: m } = readPack(
    file(
      {
        name: "x".repeat(200),
        refs: ["id-dunes", "bad id", 5, "id-dunes"],
        sets: [
          {
            category: "nonsense",
            size: 90,
            pivot: "up",
            variants: [{ file: "art/1-1.webp", tags: ["a", "a", 1, " "] }],
          },
        ],
      },
      { "art/1-1.webp": art, "../evil.webp": art },
    ),
  );
  assert.equal(m.name.length, 60);
  assert.deepEqual(m.refs, ["id-dunes"]);
  assert.equal(m.sets[0].category, null);
  assert.equal(m.sets[0].size, 0.05);
  assert.equal(m.sets[0].pivot, "center");
  assert.deepEqual(m.sets[0].variants[0].tags, ["a"]);
});
