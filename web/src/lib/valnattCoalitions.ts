/**
 * Regeringsalternativens mandat under valnatten, och från vilken tid nowcasten hade rätt om dem.
 * "Rätt" räknas bara när det höll i sig till uppspelningens slut; tillfälliga träffar anges som tidsspann.
 */
import { BLOC_PARTIES_TIDO, COALITIONS, TOTAL_SEATS } from "@contracts/constants";
import { list, numberWord, sentences } from "./text/grammar";

export const MAJORITY = Math.floor(TOTAL_SEATS / 2) + 1;
type Seats = Record<string, number>;

export interface CoalitionRow {
  name: string;
  parties: string;
  /** De två block som stod mot varandra i valet 2026. */
  main: boolean;
  final: number;
  /** Mandat enligt nowcasten vid varje tidpunkt, samma ordning som `times`. */
  seats: number[];
  majority: string;
  exact: string;
  rightAtEnd: boolean;
}

export const clockLabel = (hhmm: string) => `${hhmm.slice(0, 2)}.${hhmm.slice(2)}`;

/** Från när en träff höll i sig: "hela natten", "från 21.10", "bara 22.10–22.40" eller "aldrig". */
export function hitText(times: string[], hits: boolean[]): string {
  const runs: [number, number][] = [];
  hits.forEach((h, i) => { if (h) { if (i && hits[i - 1]) runs[runs.length - 1][1] = i; else runs.push([i, i]); } });
  if (!runs.length) return "aldrig";
  const [a, b] = runs[runs.length - 1];
  if (b === hits.length - 1) return a === 0 ? "hela natten" : `från ${clockLabel(times[a])}`;
  return `bara ${list(runs.map(([x, y]) => (x === y ? clockLabel(times[x]) : `${clockLabel(times[x])}–${clockLabel(times[y])}`)))}`;
}

export function coalitionRows(times: string[], states: Seats[], final: Seats): CoalitionRow[] {
  const key = (ps: readonly string[]) => [...ps].sort().join();
  const mains = Object.values(BLOC_PARTIES_TIDO).map(key);
  const rows = Object.entries(COALITIONS).map(([full, ps]) => {
    const sum = (s: Seats) => ps.reduce((n, p) => n + (s[p] ?? 0), 0);
    const f = sum(final), seats = states.map(sum);
    const right = seats.map((s) => s >= MAJORITY === f >= MAJORITY);
    return {
      name: full.replace(/ \(.*\)$/, ""), parties: ps.join(" + "), main: mains.includes(key(ps)), final: f, seats,
      majority: hitText(times, right), exact: hitText(times, seats.map((s) => s === f)), rightAtEnd: right[right.length - 1],
    };
  });
  return rows.sort((a, b) => Number(b.main) - Number(a.main) || b.final - a.final);
}

/** Sammanfattning av hur det slutade, med felen utskrivna. */
export function coalitionSummary(times: string[], rows: CoalitionRow[]): string {
  const wrong = rows.filter((r) => !r.rightAtEnd), end = clockLabel(times[times.length - 1]);
  const all = numberWord(rows.length, "neutrum");
  if (!wrong.length) return sentences([`När uppspelningen slutar klockan ${end} har nowcasten rätt om vilka av de ${all} regeringsalternativen som får egen majoritet`]);
  return sentences([
    `När uppspelningen slutar klockan ${end} har nowcasten rätt om majoriteten för ${numberWord(rows.length - wrong.length, "neutrum")} av ${all} regeringsalternativ`,
    `Den har fel om ${list(wrong.map((r) => `${r.parties} (${r.seats[r.seats.length - 1]} mandat, det blev ${r.final})`))}`,
  ]);
}
