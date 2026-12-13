import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import fontkit from "@pdf-lib/fontkit";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => readFileSync(join(root, p), "utf8");
const DIR = "assets/fonts/thmanyah";

/** The files exactly as thmanyah publishes them (the licence forbids
 * changing them: no subsetting, no re-encoding). */
const PUBLISHED = JSON.parse(read(`${DIR}/checksums.json`));

/** The files are not in the repository (scripts/brand-fonts.mjs fetches
 * them at build time): the checks on the files themselves run only where
 * they are, such as a developer's machine or a build that fetched them. */
const PRESENT = Object.keys(PUBLISHED).every((f) =>
  existsSync(join(root, DIR, f)),
);
const needsFiles = PRESENT
  ? {}
  : { skip: "thmanyah's files are not here (THMANYAH_FONTS_URL unset)" };

const source = read("lib/fonts.thmanyah.ts");
/** Every `{ path, weight }` in lib/fonts.thmanyah.ts. */
const declared = [
  ...source.matchAll(/path:\s*"([^"]+)",\s*weight:\s*"(\d+)"/g),
].map(([, path, weight]) => ({
  file: path.split("/").pop(),
  path: join(root, "lib", path),
  weight: Number(weight),
}));

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

test(
  "the font files are thmanyah's own, unchanged, and all used",
  needsFiles,
  () => {
    const present = readdirSync(join(root, DIR)).filter((f) =>
      f.endsWith(".woff2"),
    );
    assert.deepEqual(present.sort(), Object.keys(PUBLISHED).sort());
    for (const [file, sha] of Object.entries(PUBLISHED)) {
      const bytes = readFileSync(join(root, DIR, file));
      assert.equal(
        createHash("sha256").update(bytes).digest("hex"),
        sha,
        `${file} was changed`,
      );
    }
    assert.deepEqual(
      [...new Set(declared.map((d) => d.file))].sort(),
      Object.keys(PUBLISHED).sort(),
    );
    // Its licence travels with it.
    assert.ok(statSync(join(root, DIR, "LICENSE.pdf")).size > 0);
  },
);

test("lib/fonts.thmanyah.ts declares every published file, and only those", () => {
  assert.deepEqual(
    [...new Set(declared.map((d) => d.file))].sort(),
    Object.keys(PUBLISHED).sort(),
  );
});

test("the files stay out of the repository", () => {
  const ignore = read(".gitignore");
  assert.match(ignore, /^\/assets\/fonts\/thmanyah\/\*\.woff2$/m);
  assert.match(ignore, /^\/lib\/brandFonts\.ts$/m);
  // Fetched before every install, dev server and build.
  const { scripts } = JSON.parse(read("package.json"));
  for (const name of ["postinstall", "predev", "prebuild", "pretypecheck"])
    assert.equal(scripts[name], "node scripts/brand-fonts.mjs", name);
  // The site loads them only through the file the script writes.
  assert.match(read("lib/fonts.ts"), /^import "\.\/brandFonts";$/m);
});

test("each file is declared with its own weight and family", needsFiles, () => {
  for (const { file, path, weight } of declared) {
    const font = fontkit.create(readFileSync(path));
    assert.equal(font["OS/2"].usWeightClass, weight, file);
    assert.match(
      font.familyName,
      file.startsWith("thmanyahsans")
        ? /^thmanyah sans/
        : /^thmanyah serif display/,
    );
  }
});

test("it stays out of public/, the Text Tool and exports", () => {
  // public/ is served as plain downloadable files.
  const pub = walk(join(root, "public")).map((p) => relative(root, p));
  assert.deepEqual(
    pub.filter((p) => /thmanyah/i.test(p)),
    [],
  );
  // The Text Tool's fonts are drawn into maps and embedded in exported
  // SVG and PDF: thmanyah's licence doesn't allow that.
  for (const dir of ["features/mapmaker", "features/studio", "public/fonts"]) {
    for (const p of walk(join(root, dir))) {
      if (!/\.(ts|tsx|json|mjs)$/.test(p)) continue;
      assert.ok(
        !/thmanyah/i.test(readFileSync(p, "utf8")),
        `${relative(root, p)} mentions thmanyah`,
      );
    }
  }
  // Only lib/fonts.thmanyah.ts loads the files.
  for (const dir of ["app", "features", "lib", "components"]) {
    for (const p of walk(join(root, dir))) {
      if (
        !/\.(ts|tsx|css|mjs)$/.test(p) ||
        p.replaceAll("\\", "/").endsWith("lib/fonts.thmanyah.ts")
      )
        continue;
      assert.ok(
        !/thmanyah[\w-]*\.woff2/i.test(readFileSync(p, "utf8")),
        `${relative(root, p)} loads a font file`,
      );
    }
  }
});

test("other sites can't use the files (no CORS on static assets)", () => {
  const headers = read("public/_headers");
  assert.ok(!/access-control-allow-origin/i.test(headers));
});

test("Arabic pages use thmanyah throughout; English pages never load it", () => {
  const fonts = read("app/fonts.css");
  const base = fonts.match(/:root\s*{([^}]*)}/)[1];
  const ar = fonts.match(/html\[lang="ar"]\s*{([^}]*)}/)[1];
  // The names lib/fonts.thmanyah.ts gives the families, then their fallbacks.
  const named = (family) =>
    new RegExp(`value: "${family}"`).test(source) ? family : null;
  assert.match(
    ar,
    new RegExp(
      `--ui-sans:\\s*${named("thmanyahSans")}, "thmanyahSans Fallback",`,
    ),
  );
  assert.match(
    ar,
    new RegExp(
      `--ui-display:\\s*${named("thmanyahDisplay")}, "thmanyahDisplay Fallback",`,
    ),
  );
  // English: its own fonts, which draw Arabic words too.
  assert.match(base, /--ui-sans:\s*"IBM Plex Sans Arabic"/);
  assert.match(base, /--ui-display:\s*"Amiri"/);
  assert.ok(!/thmanyah/.test(base));
  assert.match(read("app/globals.css"), /@import "\.\/fonts\.css";/);

  // Nothing outside the Arabic rules points at thmanyah directly, so an
  // English page never downloads it.
  for (const p of walk(join(root, "app"))
    .concat(walk(join(root, "features")))
    .filter((p) => p.endsWith(".css"))) {
    const css = readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rel = relative(root, p).replaceAll("\\", "/");
    if (rel === "app/fonts.css") continue;
    assert.ok(!/thmanyah/i.test(css), `${rel} uses thmanyah directly`);
    // ...and no stylesheet names the English fonts directly either.
    assert.ok(!/IBM Plex|Amiri/.test(css), `${rel} names a font directly`);
  }

  // The editor and the print studio follow the page's language.
  const atelier = read("app/atelier.css");
  assert.match(
    atelier,
    /\[dir="rtl"] {\s*--serif: var\(--ui-display\);\s*--sans: var\(--ui-sans\);/,
  );

  // The fonts are part of every page, the last-resort one included, and
  // not preloaded (English pages don't need them).
  for (const p of ["app/layout.tsx", "app/global-error.tsx"])
    assert.match(read(p), /^import "@\/lib\/fonts";/m, p);
  assert.match(
    read("app/global-error.tsx"),
    /ar: `--sans: thmanyahSans, "thmanyahSans Fallback",/,
  );
  assert.equal([...source.matchAll(/preload: false/g)].length, 2);
  assert.equal([...source.matchAll(/localFont\(/g)].length, 2);
});
