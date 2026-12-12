/**
 * The site's Arabic font (thmanyah), kept out of the repository: its
 * licence forbids uploading or hosting the files anywhere (see
 * assets/fonts/thmanyah/README.md). Run before every install, dev server and
 * build (package.json), this:
 *
 *  1. fetches the files into assets/fonts/thmanyah/ when they are missing
 *     and THMANYAH_FONTS_URL is set (the private folder holding them; see
 *     deploy/README.md, "The site's Arabic font"), and checks each is the
 *     file thmanyah publishes (assets/fonts/thmanyah/checksums.json);
 *  2. writes lib/brandFonts.ts: with all the files, it loads them
 *     (lib/fonts.thmanyah.ts); without them, nothing, and Arabic pages use
 *     the open fonts after thmanyah in app/fonts.css (IBM Plex Sans Arabic,
 *     Amiri).
 *
 * Settings (environment):
 *   THMANYAH_FONTS_URL            the folder's address; each file is fetched
 *                                 as <url>/<file name>
 *   THMANYAH_FONTS_ACCESS_ID      a Cloudflare Access service token in front
 *   THMANYAH_FONTS_ACCESS_SECRET  of that address (optional)
 *   THMANYAH_FONTS_TOKEN          or a bearer token (optional)
 *
 * When THMANYAH_FONTS_URL is set and a file can't be fetched or is not
 * thmanyah's, it stops with an error: a deploy meant to carry the font must
 * not quietly go out without it. Without THMANYAH_FONTS_URL it never fails.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = join(root, "assets/fonts/thmanyah");
const target = join(root, "lib/brandFonts.ts");
const checksums = JSON.parse(readFileSync(join(dir, "checksums.json"), "utf8"));
const files = Object.keys(checksums);

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const missing = () => files.filter((f) => !existsSync(join(dir, f)));

async function fetchFonts(url) {
  const headers = {};
  const { THMANYAH_FONTS_ACCESS_ID: id, THMANYAH_FONTS_ACCESS_SECRET: secret } =
    process.env;
  if (id && secret) {
    headers["CF-Access-Client-Id"] = id;
    headers["CF-Access-Client-Secret"] = secret;
  }
  if (process.env.THMANYAH_FONTS_TOKEN)
    headers.Authorization = `Bearer ${process.env.THMANYAH_FONTS_TOKEN}`;

  for (const file of missing()) {
    const res = await fetch(`${url.replace(/\/+$/, "")}/${file}`, { headers });
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (sha256(bytes) !== checksums[file])
      throw new Error(`${file} is not the file thmanyah publishes`);
    writeFileSync(join(dir, file), bytes);
  }
}

const url = process.env.THMANYAH_FONTS_URL?.trim();
let failed = false;
if (url && missing().length) {
  try {
    await fetchFonts(url);
    console.log("brand fonts: thmanyah fetched");
  } catch (e) {
    console.error(`brand fonts: could not fetch thmanyah (${e.message})`);
    // exitCode, not exit(): open fetch sockets must close first (exit()
    // here aborts Node on Windows).
    process.exitCode = 1;
    failed = true;
  }
}

if (!failed) writeBrandFonts();

function writeBrandFonts() {
  const present = missing().length === 0;
  const source = present
    ? `// Written by scripts/brand-fonts.mjs: the thmanyah files are present.\nexport * from "./fonts.thmanyah";\n`
    : `// Written by scripts/brand-fonts.mjs: no thmanyah files, so Arabic pages\n// use the open fonts after it in app/fonts.css.\nexport {};\n`;
  if (!existsSync(target) || readFileSync(target, "utf8") !== source)
    writeFileSync(target, source);
  console.log(
    `brand fonts: ${present ? "thmanyah" : "fallback (IBM Plex Sans Arabic, Amiri)"}`,
  );
}
