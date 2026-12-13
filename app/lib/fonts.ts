/**
 * The site's Arabic typefaces. Importing this module (app/layout.tsx,
 * app/global-error.tsx) adds their @font-face rules.
 *
 * thmanyah's licence forbids uploading or hosting its font files, so they
 * are not in the repository. scripts/brand-fonts.mjs runs before every
 * install, dev server and build: it fetches them from private storage when
 * THMANYAH_FONTS_URL is set (deploy/README.md), then writes ./brandFonts
 * (not in the repository either):
 *
 *  - with the files:    it loads ./fonts.thmanyah (thmanyah sans and display);
 *  - without them:      it loads nothing. app/fonts.css names thmanyah first
 *                       and the open fonts after it (IBM Plex Sans Arabic,
 *                       Amiri), so Arabic pages are set in those instead.
 *
 * Builds without the fonts (CI, a fresh clone) therefore work unchanged.
 */
import "./brandFonts";
