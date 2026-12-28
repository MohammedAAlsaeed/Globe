/**
 * What a stamp suits: the environments and the civilizations it belongs to,
 * worked out from its tags (in English or Arabic), so a pack someone uploads
 * is classified by the words its stamps already carry. Pure.
 *
 * A stamp can suit several (a snowy wood: snow and woodland), or none (a
 * compass rose). Its style is the pack's own (see ./stampCatalog).
 */
import { plainWord } from "../brush/textureSearch";
import type { StampSet } from "./catalog";

export const ENVIRONMENTS = [
  "mountain",
  "woodland",
  "desert",
  "snow",
  "tropical",
  "volcanic",
  "sea",
] as const;
export type Environment = (typeof ENVIRONMENTS)[number];
export const CULTURES = ["arab", "european", "asian", "ancient"] as const;
export type Culture = (typeof CULTURES)[number];
export const environmentLabel = (e: Environment) => `stcEnv_${e}`;
export const cultureLabel = (c: Culture) => `stcCulture_${c}`;

const words = (text: string) => new Set(text.split(" ").map(plainWord));
const ENVIRONMENT_WORDS: Record<Environment, Set<string>> = {
  mountain: words(
    "mountain mountains hill hills peak peaks highland alpine جبل جبال تل تلال قمة قمم هضبة",
  ),
  woodland: words(
    "tree trees forest woods woodland grove شجر شجرة أشجار غابة غابات",
  ),
  desert: words(
    "desert dune dunes sand oasis صحراء صحراوي رمل رمال كثبان واحة",
  ),
  snow: words("snow ice winter arctic glacier ثلج ثلوج جليد شتاء قطبي"),
  tropical: words("tropical jungle palm palms استوائي أدغال نخلة نخيل"),
  volcanic: words("volcanic volcano lava بركان بركاني براكين حمم"),
  sea: words(
    "sea ocean coast harbour harbor ship ships island بحر محيط ساحل ميناء سفينة سفن جزيرة",
  ),
};
const CULTURE_WORDS: Record<Culture, Set<string>> = {
  arab: words(
    "arab arabic arabian islamic moorish andalusian عربي عربية إسلامي إسلامية أندلسي",
  ),
  european: words(
    "european medieval gothic norse viking أوروبي أوروبية قوطي إسكندنافي",
  ),
  asian: words(
    "asian chinese japanese indian persian آسيوي صيني ياباني هندي فارسي",
  ),
  ancient: words(
    "ancient roman greek egyptian babylonian قديم روماني يوناني إغريقي مصري فرعوني بابلي",
  ),
};
/** The Idrisi collection's towns and forts outside its Arab group are drawn
 * after medieval Europe; their tags don't say so. */
const EUROPEAN_GROUPS = new Set(["settlements", "fortresses"]);

export interface StampFacets {
  environments: Environment[];
  cultures: Culture[];
}
export function stampFacets(
  s: Pick<StampSet, "tags" | "category" | "group">,
): StampFacets {
  const own = new Set(s.tags.map(plainWord)),
    has = (list: Set<string>) => [...own].some((w) => list.has(w));
  const environments = ENVIRONMENTS.filter((e) => has(ENVIRONMENT_WORDS[e])),
    cultures = CULTURES.filter((c) => has(CULTURE_WORDS[c]));
  if (s.category === "water" && !environments.length) environments.push("sea");
  if (s.group && EUROPEAN_GROUPS.has(s.group) && !cultures.length)
    cultures.push("european");
  return {
    // Palms are trees, but nobody looks for them in a wood.
    environments: environments.includes("tropical")
      ? environments.filter((e) => e !== "woodland")
      : environments,
    cultures,
  };
}
