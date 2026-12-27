/**
 * The Idrisi collection: the stamps the app offers by default. 192 painted
 * pictures in 51 sets, lit from the upper left, one hand throughout.
 *
 * Unlike the drawings in ./builtin they are pictures (WebP files under
 * public/stamps, made by scripts/build-idrisi-stamps.mjs): nothing of them
 * is in the app's code but this list, the catalog shows small previews, and
 * a picture is downloaded only when a map or the tool needs it. They keep
 * their own colours: hue, saturation, brightness, contrast and clip textures
 * recolour them, ink and fill don't.
 *
 * It took the place of the Atelier drawings and of the classic symbols it
 * has a picture for (IDRISI_REPLACES). Those are no longer offered, but
 * their art stays in the app, so every map that uses them looks the same.
 */
import type { StampCategory } from "./catalog";
import { IDRISI_SIZES } from "./idrisi.generated";

/** The collection's own division: one pack each in the Stamp Catalog. */
export const IDRISI_GROUPS = [
  "mountains",
  "snow",
  "volcanic",
  "desert",
  "rocks",
  "trees",
  "woods",
  "tropical",
  "settlements",
  "fortresses",
  "arabia",
  "sea",
] as const;
export type IdrisiGroup = (typeof IDRISI_GROUPS)[number];
export const idrisiGroupLabel = (g: string) => `stcGroup_${g}`;

export interface IdrisiSet {
  id: string;
  pack: "idrisi";
  group: IdrisiGroup;
  category: StampCategory;
  labelKey: string;
  /** Shown and filtered by; translated (stTag_<tag>). */
  tags: string[];
  /** Other words that find it, in English and Arabic (never shown). */
  keywords: string[];
  variants: number;
  /** Default width, fraction of the map's width. */
  size: number;
  shadow: boolean;
  randomFlip: boolean;
  pivot: "base" | "center";
}

/** Raised with the pictures (they are cached for good, public/_headers). */
const FILES = "/stamps/idrisi-v1";
const PREFIX = "id-";
/** One picture of a set: its files and its size in pixels. */
export function idrisiPicture(set: string, variant: number) {
  const name = set.slice(PREFIX.length),
    [w, h] = IDRISI_SIZES[name][variant],
    file = `${FILES}/${name}-${variant + 1}`;
  return { url: `${file}.webp`, thumbUrl: `${file}.thumb.webp`, w, h };
}

const set = (
  name: string,
  group: IdrisiGroup,
  category: StampCategory,
  size: number,
  tags: string,
  keywords: string,
  look: Partial<Pick<IdrisiSet, "shadow" | "randomFlip" | "pivot">> = {},
): IdrisiSet => ({
  id: `${PREFIX}${name}`,
  pack: "idrisi",
  group,
  category,
  labelKey: `stId_${name}`,
  tags: tags.split(" "),
  keywords: keywords.split(" "),
  variants: IDRISI_SIZES[name].length,
  size,
  shadow: true,
  randomFlip: true,
  pivot: "base",
  ...look,
});
/** Lies flat on the ground, or stands in water: no shadow cast around it. */
const FLAT = { shadow: false };
/** Landmarks keep the side they were painted from. */
const AS_PAINTED = { randomFlip: false };

export const IDRISI_SETS: IdrisiSet[] = [
  // ---- mountains
  set("peaks", "mountains", "terrain", 0.07, "mountain rock", "summit جبل قمة"),
  set(
    "sharpPeaks",
    "mountains",
    "terrain",
    0.07,
    "mountain rock",
    "spire horn needle جبل قمة",
  ),
  set(
    "ranges",
    "mountains",
    "terrain",
    0.09,
    "mountain rock",
    "ridge chain جبل سلسلة",
  ),
  set("hills", "mountains", "terrain", 0.065, "hill", "mound highland تل هضبة"),
  // ---- snow
  set(
    "snowPeaks",
    "snow",
    "terrain",
    0.07,
    "mountain snow",
    "alpine glacier جبل ثلج",
  ),
  set(
    "snowRanges",
    "snow",
    "terrain",
    0.09,
    "mountain snow",
    "ridge alpine جبل ثلج",
  ),
  set(
    "icebergs",
    "snow",
    "terrain",
    0.05,
    "snow sea",
    "ice glacier arctic ثلج جليد",
    FLAT,
  ),
  set("snowHills", "snow", "terrain", 0.07, "hill snow", "tundra ثلج هضبة"),
  // ---- volcanic
  set(
    "volcanoes",
    "volcanic",
    "terrain",
    0.075,
    "volcanic mountain",
    "lava fire smoke بركان دخان",
  ),
  set("craters", "volcanic", "terrain", 0.07, "volcanic", "caldera فوهة", {
    shadow: false,
    pivot: "center",
  }),
  set(
    "basalt",
    "volcanic",
    "terrain",
    0.05,
    "volcanic rock",
    "columns causeway أعمدة",
  ),
  set("lava", "volcanic", "terrain", 0.065, "volcanic", "fire magma نار حمم", {
    shadow: false,
    pivot: "center",
  }),
  // ---- desert
  set("dunes", "desert", "terrain", 0.07, "desert", "sand رمل كثيب", FLAT),
  set(
    "mesas",
    "desert",
    "terrain",
    0.065,
    "desert rock",
    "butte plateau canyon هضبة",
  ),
  set("arches", "desert", "terrain", 0.05, "desert rock", "arch natural قوس"),
  set(
    "hoodoos",
    "desert",
    "terrain",
    0.045,
    "desert rock",
    "pillar spire عمود",
  ),
  set(
    "oases",
    "desert",
    "vegetation",
    0.055,
    "desert water tropical",
    "palm spring pool واحة نخلة نبع",
    { shadow: false, pivot: "center" },
  ),
  // ---- rocks
  set("boulders", "rocks", "terrain", 0.03, "rock", "stone صخرة حجر"),
  set("cliffs", "rocks", "terrain", 0.055, "rock", "bluff crag منحدر"),
  set(
    "caves",
    "rocks",
    "terrain",
    0.042,
    "rock",
    "cavern den grotto كهف مغارة",
  ),
  set(
    "seaStacks",
    "rocks",
    "water",
    0.045,
    "rock sea",
    "islet coast reef جزيرة ساحل",
    FLAT,
  ),
  // ---- trees
  set("oaks", "trees", "vegetation", 0.034, "tree", "broadleaf شجرة بلوط"),
  set("pines", "trees", "vegetation", 0.032, "tree", "conifer fir شجرة"),
  set("cypresses", "trees", "vegetation", 0.018, "tree", "conifer شجرة"),
  set("olives", "trees", "vegetation", 0.03, "tree", "orchard شجرة زيتونة"),
  set(
    "ancientTrees",
    "trees",
    "vegetation",
    0.042,
    "tree",
    "gnarled roots sacred شجرة",
  ),
  // ---- woods
  set(
    "pineWoods",
    "woods",
    "vegetation",
    0.045,
    "tree forest",
    "conifer fir taiga غابة",
  ),
  set(
    "groves",
    "woods",
    "vegetation",
    0.045,
    "tree forest",
    "wood broadleaf غابة شجر",
  ),
  set(
    "autumnWoods",
    "woods",
    "vegetation",
    0.045,
    "tree forest",
    "birch fall yellow غابة بتولا",
  ),
  set(
    "snowWoods",
    "woods",
    "vegetation",
    0.045,
    "tree forest snow",
    "winter conifer taiga غابة شتاء",
  ),
  // ---- tropical
  set(
    "palms",
    "tropical",
    "vegetation",
    0.03,
    "tree tropical",
    "coconut date نخلة",
  ),
  set(
    "palmGroves",
    "tropical",
    "vegetation",
    0.042,
    "tree forest tropical",
    "coconut island نخلة نخيل",
  ),
  set(
    "jungle",
    "tropical",
    "vegetation",
    0.046,
    "tree forest tropical",
    "rainforest mangrove غابة دغل",
  ),
  set("grasses", "tropical", "vegetation", 0.018, "plant", "reeds tuft عشب"),
  set(
    "flowers",
    "tropical",
    "vegetation",
    0.018,
    "plant tropical",
    "bush shrub زهرة شجيرة",
  ),
  // ---- settlements
  set(
    "houses",
    "settlements",
    "settlements",
    0.028,
    "building",
    "home farm timber بيت منزل",
  ),
  set(
    "cottages",
    "settlements",
    "settlements",
    0.028,
    "building",
    "hut thatched farm كوخ",
  ),
  set(
    "villages",
    "settlements",
    "settlements",
    0.05,
    "building town",
    "hamlet قرية بلدة",
    AS_PAINTED,
  ),
  set(
    "cities",
    "settlements",
    "settlements",
    0.06,
    "building town",
    "capital walled church مدينة عاصمة",
    AS_PAINTED,
  ),
  // ---- fortresses
  set(
    "towers",
    "fortresses",
    "settlements",
    0.034,
    "building fortress",
    "watchtower برج مراقبة",
  ),
  set(
    "forts",
    "fortresses",
    "settlements",
    0.044,
    "building fortress",
    "keep stronghold حصن",
    AS_PAINTED,
  ),
  set(
    "castles",
    "fortresses",
    "settlements",
    0.06,
    "building fortress",
    "palace capital قلعة قصر",
    AS_PAINTED,
  ),
  set(
    "gates",
    "fortresses",
    "settlements",
    0.04,
    "building fortress",
    "gatehouse بوابة باب",
    AS_PAINTED,
  ),
  // ---- arabia
  set(
    "mosques",
    "arabia",
    "settlements",
    0.05,
    "building arab",
    "dome minaret مسجد جامع قبة مئذنة",
    AS_PAINTED,
  ),
  set(
    "desertForts",
    "arabia",
    "settlements",
    0.058,
    "building fortress arab desert",
    "kasbah castle قلعة حصن قصبة",
    AS_PAINTED,
  ),
  set(
    "arabTowns",
    "arabia",
    "settlements",
    0.055,
    "building town arab desert",
    "medina souk city مدينة سوق",
    AS_PAINTED,
  ),
  set(
    "tents",
    "arabia",
    "settlements",
    0.036,
    "arab desert",
    "camp nomad bedouin خيمة مخيم",
  ),
  // ---- the sea
  set(
    "lighthouses",
    "sea",
    "water",
    0.036,
    "building sea",
    "beacon coast منارة فنار",
    AS_PAINTED,
  ),
  set(
    "docks",
    "sea",
    "water",
    0.042,
    "building sea",
    "pier jetty wharf رصيف مرسى",
    FLAT,
  ),
  set(
    "harbours",
    "sea",
    "water",
    0.06,
    "building town sea",
    "harbor port ميناء مرفأ",
    AS_PAINTED,
  ),
  set(
    "ships",
    "sea",
    "water",
    0.045,
    "sea",
    "sail galleon dhow boat سفينة مركب شراع",
    FLAT,
  ),
];

/**
 * The older built-in sets this collection took the place of, and by what.
 * They are not offered any more; maps, favourites and lines that use them
 * still draw them. What has no counterpart here (waves, whirlpools, small
 * boats, the compass, the bridge…) is still offered, as classic symbols.
 */
export const IDRISI_REPLACES: Record<string, string> = {
  mountain: "id-peaks",
  snowMountain: "id-snowPeaks",
  hill: "id-hills",
  volcano: "id-volcanoes",
  rock: "id-boulders",
  dune: "id-dunes",
  tree: "id-oaks",
  pine: "id-pines",
  palm: "id-palms",
  bush: "id-flowers",
  grass: "id-grasses",
  house: "id-houses",
  village: "id-villages",
  castle: "id-castles",
  tower: "id-towers",
  mosque: "id-mosques",
  tent: "id-tents",
  ship: "id-ships",
  "classic-mountain": "id-peaks",
  "classic-hill": "id-hills",
  "classic-volcano": "id-volcanoes",
  "classic-forest": "id-groves",
  "classic-tree": "id-oaks",
  "classic-desert": "id-dunes",
  "classic-cave": "id-caves",
  "classic-town": "id-villages",
  "classic-city": "id-cities",
  "classic-capital": "id-cities",
  "classic-castle": "id-castles",
  "classic-tower": "id-towers",
  "classic-temple": "id-mosques",
  "classic-lighthouse": "id-lighthouses",
  "classic-ship": "id-ships",
  "classic-camp": "id-tents",
};
