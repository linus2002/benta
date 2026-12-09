/**
 * Query expansion for product search: Filipino ↔ English synonyms, common
 * shopper shorthand, and simple plural folding. Pure functions (unit-tested).
 */
const SYNONYM_GROUPS: string[][] = [
  ["cellphone", "phone", "smartphone", "selpon", "cp", "mobile"],
  ["laptop", "notebook"],
  ["earphones", "earbuds", "headphones", "headset", "earphone"],
  ["charger", "charging", "adapter"],
  ["powerbank", "power-bank"],
  ["watch", "relo", "smartwatch"],
  ["shoes", "sapatos", "sneakers", "rubber shoes"],
  ["slippers", "tsinelas", "sandals", "sandalyas"],
  ["clothes", "damit", "apparel", "clothing"],
  ["shirt", "tshirt", "t-shirt", "tee", "kamiseta"],
  ["pants", "pantalon", "jeans", "trousers"],
  ["dress", "bestida"],
  ["bag", "bags", "backpack", "bayong", "tote"],
  ["rice", "bigas"],
  ["coffee", "kape"],
  ["mango", "mangga", "mangoes"],
  ["fish", "isda"],
  ["chicken", "manok"],
  ["pork", "baboy"],
  ["beef", "baka"],
  ["egg", "eggs", "itlog"],
  ["bread", "tinapay"],
  ["sugar", "asukal"],
  ["salt", "asin"],
  ["vinegar", "suka"],
  ["soy sauce", "toyo"],
  ["noodles", "pancit", "pansit"],
  ["snacks", "chichirya", "kutkutin"],
  ["kitchen", "kusina"],
  ["pan", "kawali"],
  ["pot", "kaldero"],
  ["toys", "laruan", "toy"],
  ["makeup", "cosmetics", "pampaganda"],
  ["soap", "sabon"],
  ["fan", "electric fan", "bentilador"],
  ["bed", "kama"],
  ["pillow", "unan"],
  ["blanket", "kumot"],
  ["umbrella", "payong"],
  ["vitamins", "bitamina", "supplements"],
];

const INDEX = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) for (const w of group) INDEX.set(w, group);

/** Single-word variants only (multi-word synonyms are skipped for word matching). */
export function expandTerm(term: string): string[] {
  const t = term.toLowerCase();
  const out = new Set<string>([t]);
  // Fold simple plurals: "bags" → "bag", "mangoes" → "mango".
  if (t.length > 4 && t.endsWith("es")) out.add(t.slice(0, -2));
  if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss")) out.add(t.slice(0, -1));
  for (const v of [...out]) for (const s of INDEX.get(v) ?? []) if (!s.includes(" ")) out.add(s);
  return [...out];
}

/** Splits a query into up to 6 terms, each expanded into its variant group. */
export function parseQuery(q: string): string[][] {
  return q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .slice(0, 6)
    .map(expandTerm);
}

/** Escapes LIKE wildcards so user input is matched literally. */
export const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => "\\" + c);
