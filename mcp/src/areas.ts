/** Slår upp en valkrets, kommun eller region på namnet så som folk skriver det. */
import { CONSTITUENCIES } from "@contracts/constants";
import { slugify } from "@web/format";
import type { Release } from "./release";

export type AreaKind = "valkrets" | "kommun" | "region";
export interface AreaRef { kind: AreaKind; name: string; path: string }

/** Valkretsarnas officiella namn, där de skiljer sig från modellens kortnamn. */
const OFFICIAL: Record<string, string[]> = {
  "Stockholms stad": ["Stockholms kommun"],
  "Skåne V": ["Skåne läns västra", "Skåne västra"],
  "Skåne S": ["Skåne läns södra", "Skåne södra"],
  "Skåne N/Ö": ["Skåne läns norra och östra", "Skåne norra och östra"],
  "Malmö": ["Malmö kommun"],
  "Göteborg": ["Göteborgs kommun"],
  "VG Västra": ["Västra Götalands läns västra", "Västra Götaland västra"],
  "VG Norra": ["Västra Götalands läns norra", "Västra Götaland norra"],
  "VG Södra": ["Västra Götalands läns södra", "Västra Götaland södra"],
  "VG Östra": ["Västra Götalands läns östra", "Västra Götaland östra"],
};

/** "Göteborgs kommun", "Region Skåne" och "skåne län" → "göteborg", "skåne", "skåne". */
const bare = (s: string) => s.toLowerCase()
  .replace(/\b(kommuns?|regionen|region|valkrets|valkretsen)\b/g, " ").replace(/(^|\s)läns?(?=\s|$)/g, " ")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const forms = (s: string) => { const b = bare(s); return new Set([b, b.replace(/s$/, "")]); };

/** Första två kolumnerna (kod, namn) i releasens öppna CSV. */
async function names(release: Release, file: string): Promise<[string, string][]> {
  const seen = new Map<string, string>();
  for (const line of (await release.text(file)).split(/\r?\n/).slice(1)) {
    const [code, name] = line.split(",");
    if (code && name) seen.set(code, name);
  }
  return [...seen];
}

export async function allAreas(release: Release): Promise<AreaRef[]> {
  const [kommuner, regioner] = await Promise.all([names(release, "open/kommuner.csv"), names(release, "open/regioner.csv")]);
  return [
    ...Object.keys(CONSTITUENCIES).map((name) => ({ kind: "valkrets" as const, name, path: `valkrets/${slugify(name)}.json` })),
    ...kommuner.map(([code, name]) => ({ kind: "kommun" as const, name, path: `kommun/${code}.json` })),
    ...regioner.map(([code, name]) => ({ kind: "region" as const, name, path: `region/${code}.json` })),
  ];
}

export interface AreaMatch { hits: AreaRef[]; suggestions: AreaRef[] }

export function matchArea(areas: AreaRef[], query: string, kind?: AreaKind): AreaMatch {
  const q = query.toLowerCase();
  const wanted: AreaKind | undefined = kind
    ?? (/\bregion/.test(q) ? "region" : /\bvalkrets/.test(q) ? "valkrets" : /\bkommun/.test(q) ? "kommun" : undefined);
  const pool = wanted ? areas.filter((a) => a.kind === wanted) : areas;
  const spellings = (a: AreaRef) => [a.name, ...(a.kind === "valkrets" ? OFFICIAL[a.name] ?? [] : [])];

  const literal = pool.filter((a) => spellings(a).some((n) => n.toLowerCase() === q.trim()));
  // "Skåne län" eller "Uppsala län" är valkretsens namn, inte kommunens.
  const wantsCounty = !wanted && /(^|\s)län$/.test(q.trim());
  const qf = forms(query);
  const same = pool.filter((a) => (!wantsCounty || a.kind !== "kommun") && spellings(a).some((n) => [...forms(n)].some((f) => f && qf.has(f))));
  const hits = literal.length && (wanted || literal.length === 1 && literal[0].kind === "valkrets") ? literal : same;

  const needles = [...qf].filter((f) => f.length >= 2);
  const near = pool.filter((a) => !hits.includes(a) && spellings(a).some((n) => needles.some((f) => bare(n).includes(f))));
  if (hits.length) return { hits, suggestions: near.slice(0, 10) };
  return near.length === 1 ? { hits: near, suggestions: [] } : { hits: [], suggestions: near.slice(0, 20) };
}
