/**
 * Prepares the Idrisi collection (the Stamp Tool's own painted stamps) from
 * its source pictures:
 *
 *   public/stamps/idrisi-v1/<set>-<n>.webp         the picture, trimmed
 *   public/stamps/idrisi-v1/<set>-<n>.thumb.webp   its preview (catalog, panel)
 *   features/mapmaker/stamps/idrisi.generated.ts   each picture's size
 *
 * The source is a folder of PNG/<Group>/<Group>-NN.png, 192 pictures drawn
 * on square canvases at one scale. Transparent edges are trimmed so a stamp
 * stands exactly on its base and its selection box hugs it. A stamp's size
 * is its width, so within a set the narrow pictures (a lone pine among broad
 * ones) keep clear sides, as wide as the widest: every variant is then drawn
 * at the same scale.
 *
 * The files are cached for good (public/_headers): when a picture changes,
 * raise VERSION here and in features/mapmaker/stamps/idrisi.ts.
 *
 * Run (sharp comes with Next.js):
 *   npm run stamps:idrisi -- "<folder of the collection>"
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const VERSION = "v1";
const THUMB = 144;

/** Each set's pictures: [source group, numbers]. */
const SOURCES = {
  peaks: ["Mountains", [1, 2, 3, 4]],
  sharpPeaks: ["Mountains", [5, 6, 7, 8]],
  ranges: ["Mountains", [9, 10, 11, 12]],
  hills: ["Mountains", [13, 14, 15, 16]],
  snowPeaks: ["Snow", [2, 3, 4, 1]],
  snowRanges: ["Snow", [5, 6, 7, 8]],
  icebergs: ["Snow", [9, 10, 11, 12]],
  snowHills: ["Snow", [13, 14, 15, 16]],
  volcanoes: ["Volcanic", [1, 2, 3, 4]],
  craters: ["Volcanic", [5, 6, 7, 8]],
  basalt: ["Volcanic", [9, 10, 11, 12]],
  lava: ["Volcanic", [13, 14, 15, 16]],
  dunes: ["Desert", [1, 2, 3, 4]],
  mesas: ["Desert", [5, 6, 7, 8]],
  arches: ["Desert", [9, 10]],
  hoodoos: ["Desert", [11, 12]],
  oases: ["Desert", [13, 14, 15, 16]],
  boulders: ["Rocks", [1, 2, 3, 4]],
  cliffs: ["Rocks", [5, 6, 7, 8]],
  caves: ["Rocks", [9, 10, 11, 12]],
  seaStacks: ["Rocks", [13, 14, 15, 16]],
  oaks: ["Trees", [1, 2, 3, 4]],
  pines: ["Trees", [5, 6, 7, 8]],
  cypresses: ["Trees", [9, 12]],
  olives: ["Trees", [10, 11]],
  ancientTrees: ["Trees", [13, 14, 15, 16]],
  pineWoods: ["Woods", [1, 2, 3, 4]],
  groves: ["Woods", [5, 6, 7, 8]],
  autumnWoods: ["Woods", [9, 10, 11, 12]],
  snowWoods: ["Woods", [13, 14, 15, 16]],
  palms: ["Tropical", [1, 2, 3, 4]],
  palmGroves: ["Tropical", [5, 6, 7, 8]],
  jungle: ["Tropical", [9, 10, 11, 12]],
  grasses: ["Tropical", [13]],
  flowers: ["Tropical", [14, 15, 16]],
  houses: ["Village", [1, 2, 3, 4]],
  cottages: ["Village", [5, 6, 7, 8]],
  villages: ["Village", [9, 10, 11, 12]],
  cities: ["Village", [13, 14, 15, 16]],
  towers: ["Fortress", [1, 2, 3, 4]],
  forts: ["Fortress", [5, 6, 7, 8]],
  castles: ["Fortress", [9, 10, 11, 12]],
  gates: ["Fortress", [13, 14, 15, 16]],
  mosques: ["Arabia", [1, 2, 3, 4]],
  desertForts: ["Arabia", [5, 6, 7, 8]],
  arabTowns: ["Arabia", [9, 10, 11, 12]],
  tents: ["Arabia", [13, 14, 15, 16]],
  lighthouses: ["Ports", [1, 2, 3, 4]],
  docks: ["Ports", [5, 6, 7, 8]],
  harbours: ["Ports", [9, 10, 11, 12]],
  ships: ["Ports", [13, 14, 15, 16]],
};

const source = process.argv[2];
if (!source) {
  console.error('Usage: npm run stamps:idrisi -- "<folder of the collection>"');
  process.exit(1);
}
const root = fileURLToPath(new URL("..", import.meta.url)),
  out = join(root, "public", "stamps", `idrisi-${VERSION}`),
  CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** The box of what is really visible (alpha above a faint fringe). */
async function visibleBox(file) {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let x0 = info.width,
    y0 = info.height,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if (data[(y * info.width + x) * 4 + 3] > 12) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  if (x1 < 0) throw new Error(`${file} is empty`);
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const sizes = {};
let bytes = 0,
  thumbBytes = 0;
for (const [set, [group, numbers]] of Object.entries(SOURCES)) {
  const files = numbers.map((n) =>
      join(source, "PNG", group, `${group}-${String(n).padStart(2, "0")}.png`),
    ),
    boxes = await Promise.all(files.map(visibleBox)),
    width = Math.max(...boxes.map((b) => b.width));
  sizes[set] = [];
  for (const [i, file] of files.entries()) {
    const box = boxes[i],
      left = Math.floor((width - box.width) / 2),
      picture = await sharp(file)
        .ensureAlpha()
        .extract(box)
        .extend({ left, right: width - box.width - left, background: CLEAR })
        .png()
        .toBuffer(),
      name = join(out, `${set}-${i + 1}`);
    bytes += (
      await sharp(picture)
        .webp({
          quality: 86,
          alphaQuality: 95,
          effort: 6,
          smartSubsample: true,
        })
        .toFile(`${name}.webp`)
    ).size;
    thumbBytes += (
      await sharp(picture)
        .resize({ width: THUMB, height: THUMB, fit: "inside" })
        .webp({ quality: 74, alphaQuality: 85, effort: 6 })
        .toFile(`${name}.thumb.webp`)
    ).size;
    sizes[set].push([width, box.height]);
  }
}
writeFileSync(
  join(root, "features", "mapmaker", "stamps", "idrisi.generated.ts"),
  `// Written by scripts/build-idrisi-stamps.mjs: don't edit by hand.
/** Each Idrisi set's pictures, [width, height] in pixels. */
export const IDRISI_SIZES: Record<string, [number, number][]> = {
${Object.entries(sizes)
  .map(([set, list]) => {
    const each = list.map(([w, h]) => `[${w}, ${h}]`);
    return each.length === 1
      ? `  ${set}: [${each[0]}],\n`
      : `  ${set}: [\n${each.map((x) => `    ${x},\n`).join("")}  ],\n`;
  })
  .join("")}};
`,
);
const kib = (n) => `${Math.round(n / 1024)} KiB`;
console.log(
  `${Object.values(sizes).flat().length} stamps in ${Object.keys(sizes).length} sets: ${kib(bytes)}, previews ${kib(thumbBytes)}`,
);
