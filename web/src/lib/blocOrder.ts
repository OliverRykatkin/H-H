/**
 * Blockens ordning, färger och etiketter. Indelningen kommer ur mandatorn_model/constants.py
 * (BLOC_PARTIES, DECISIONS D25): rödgröna till vänster, regeringspartierna, SD längst till höger.
 * Tidöerans namn (Vänster-/Högerblocket) finns kvar för arkivet och äldre releaser.
 */
import { BLOC_COLORS, BLOC_PARTIES, BLOC_PARTIES_TIDO, NO_MAJORITY } from "@contracts/constants";

const ORDER = [...Object.keys(BLOC_PARTIES), ...Object.keys(BLOC_PARTIES_TIDO), NO_MAJORITY];
const RANK: Record<string, number> = Object.fromEntries(ORDER.map((n, i) => [n, i]));
const TIDO_COLORS: Record<string, string> = { "Vänsterblocket": BLOC_COLORS["Rödgröna"], "Högerblocket": BLOC_COLORS["Regeringspartierna"] };

export const blocRank = (name: string) => RANK[name] ?? ORDER.length;
export const sortBlocs = <T>(items: readonly T[], nameOf: (t: T) => string): T[] =>
  [...items].sort((a, b) => blocRank(nameOf(a)) - blocRank(nameOf(b)));
export const sortBlocKeys = <V>(obj: Record<string, V>): Record<string, V> =>
  Object.fromEntries(sortBlocs(Object.entries(obj), ([k]) => k));

export const blocColor = (name: string): string => BLOC_COLORS[name] ?? TIDO_COLORS[name] ?? "#888888";

/** Enpartiblock (SD): egen majoritet är inte en meningsfull fråga, så det visas inte där. */
export const isPartyBloc = (name: string): boolean => (BLOC_PARTIES[name]?.length ?? 0) === 1;

/** Visningsnamn: "Inget block" förklaras med vågmästaren när ett enpartiblock finns. */
export function blocLabel(name: string): string {
  if (name !== NO_MAJORITY) return name;
  const kingmaker = Object.keys(BLOC_PARTIES).find(isPartyBloc);
  return kingmaker ? `${NO_MAJORITY} (${kingmaker} vågmästare)` : NO_MAJORITY;
}
