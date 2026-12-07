/** Company search: ranks by how well the words match, then by company size. Runs in the browser, so it is instant. */

type Searchable = { symbol: string; name: string; sector?: string | null; market_cap?: number | null };

/** Names people use that aren't in the official company name. */
const ALIASES: Record<string, string[]> = {
  HUBC: ["hubco"], PTC: ["ptcl"], INDU: ["toyota"], HCAR: ["honda cars"], KEL: ["kelectric", "kesc"], EFERT: ["engro fertilizer"], FFC: ["fauji fertilizer", "sona urea"],
  SNGP: ["sui northern", "sngpl"], SSGC: ["sui southern", "ssgcl"], PAKT: ["ptc tobacco"], BAFL: ["alfalah"], MTL: ["massey ferguson"], NESTLE: ["nestle", "milkpak"], OGDC: ["ogdcl"], SYS: ["systems ltd"],
};

/** Everyday words for PSX's sector names. */
const SECTOR_WORDS: [RegExp, string][] = [
  [/COMMERCIAL BANKS/, "bank banks banking"],
  [/TECHNOLOGY/, "it software tech telecom computer"],
  [/PHARMA/, "medicine drugs health pharma"],
  [/AUTOMOBILE/, "car cars auto bike tractor vehicles"],
  [/OIL|REFINERY/, "petrol petroleum energy"],
  [/POWER/, "electricity energy"],
  [/TEXTILE|APPAREL/, "cloth clothing garments cotton"],
  [/FERTILIZER/, "urea fertiliser"],
  [/FOOD/, "fmcg drinks"],
  [/ENGINEERING/, "steel"],
  [/REAL ESTATE|PROPERTY/, "reit property housing"],
  [/INSURANCE/, "takaful"],
];

const NOISE = new Set(["ltd", "limited", "co", "company", "the", "share", "shares", "stock", "sector"]);

export const normalise = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
const compact = (s: string) => s.replaceAll(" ", "");

export function queryWords(query: string): string[] {
  const all = normalise(query).split(" ").filter(Boolean);
  const useful = all.filter((w) => !NOISE.has(w));
  return useful.length ? useful : all;
}

/** "Agro Allianz Limited SUSPENDED WINDING-UP" -> the name and its warning. */
export function splitName(name: string): { name: string; warning: string | null } {
  const m = name.match(/\s+((?:SUSPENDED|DEFAULTER|WINDING|NON-COMPLIANT)[A-Z\s/-]*)$/);
  return m ? { name: name.slice(0, m.index), warning: /SUSPENDED/.test(m[1]) ? "Suspended" : "Warning" } : { name, warning: null };
}

export const sectorLabel = (s: string) => s.toLowerCase().replace(/(^|[\s/(.-])([a-z])/g, (_, a, b) => a + b.toUpperCase());

/** Fewest edits (add, drop, change or swap a letter) between two words. */
export function editDistance(a: string, b: string): number {
  let before: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    before = prev;
    prev = row;
  }
  return prev[b.length];
}

/** Close enough to be a typing mistake, including in a half-typed word. */
function similar(typed: string, word: string): boolean {
  const allowed = typed.length >= 7 ? 2 : typed.length >= 4 ? 1 : 0;
  if (!allowed) return word.startsWith(typed);
  return [typed.length - 1, typed.length, typed.length + 1].some((n) => n <= word.length && editDistance(typed, word.slice(0, n)) <= allowed)
    || editDistance(typed, word) <= allowed;
}

const sectorWords = (sector: string) => [normalise(sector), ...SECTOR_WORDS.filter(([p]) => p.test(sector)).map(([, w]) => w)].join(" ").split(" ");
/** The sector people mean by an everyday word: "banks" is commercial banks before investment banks. */
const meant = (sector: string, words: string[]) => SECTOR_WORDS.some(([p, w]) => p.test(sector) && every(words, w.split(" ")));
const every = (words: string[], inside: string[]) => words.every((w) => inside.some((x) => x.startsWith(w)));

function score(c: Searchable, words: string[], typed: string): number {
  const symbol = c.symbol.toLowerCase(), q = compact(words.join(" "));
  const name = normalise(splitName(c.name).name), nameWords = name.split(" ");
  const aliases = (ALIASES[c.symbol] ?? []).map(compact);
  if (symbol === q || symbol === compact(typed)) return 1000;
  if (aliases.includes(q)) return 950;
  if (symbol.startsWith(q)) return 800;
  if (name.startsWith(words.join(" "))) return 700;
  if (every(words, nameWords)) return 600;
  if (q.length >= 3 && aliases.some((a) => a.startsWith(q))) return 550;
  if (q.length >= 3 && nameWords.map((w) => w[0]).join("").startsWith(q)) return 500;
  if (q.length >= 4 && compact(name).includes(q)) return 400;
  if (c.sector && meant(c.sector, words)) return 350;
  if (every(words, [...nameWords, symbol, ...(c.sector ? sectorWords(c.sector) : [])])) return 300;
  if (words.every((w) => [...nameWords, symbol].some((x) => similar(w, x)))) return 100;
  return 0;
}

/** Best matches first. Guesses at misspellings appear only when nothing matches properly. */
export function searchCompanies<T extends Searchable>(list: T[], query: string): T[] {
  const words = queryWords(query);
  if (!words.length) return [];
  const typed = normalise(query);
  const hits = list.map((c) => ({ c, s: score(c, words, typed) })).filter((x) => x.s > 0);
  const real = hits.filter((x) => x.s > 100);
  // Suspended companies go last within their level.
  const order = (x: (typeof hits)[number]) => x.s - (x.s < 1000 && splitName(x.c.name).warning ? 50 : 0);
  return (real.length ? real : hits).sort((a, b) => order(b) - order(a) || (b.c.market_cap ?? 0) - (a.c.market_cap ?? 0)).map((x) => x.c);
}

/** Whole sectors matching the query, biggest first. */
export function searchSectors(list: Searchable[], query: string): { sector: string; count: number }[] {
  const words = queryWords(query);
  if (!words.length || words.join("").length < 2) return [];
  const counts = new Map<string, number>();
  for (const c of list) if (c.sector) counts.set(c.sector, (counts.get(c.sector) ?? 0) + 1);
  return [...counts].filter(([s]) => every(words, sectorWords(s))).map(([sector, count]) => ({ sector, count })).sort((a, b) => Number(meant(b.sector, words)) - Number(meant(a.sector, words)) || b.count - a.count);
}

/** Cut text into pieces, marking the parts that match what was typed. */
export function highlight(text: string, query: string): { text: string; hit: boolean }[] {
  const words = queryWords(query).sort((a, b) => b.length - a.length);
  if (!words.length) return [{ text, hit: false }];
  return text.split(new RegExp(`(?<![a-z0-9])(${words.join("|")})`, "i")).map((t, i) => ({ text: t, hit: i % 2 === 1 })).filter((p) => p.text);
}
