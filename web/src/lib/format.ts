import { PARTY_NAMES } from "@contracts/constants";
import { formatInteger, formatNumber, formatShare, NBSP } from "./text/grammar";

/** 24,3 % — strax under 4 %-spärren (3,95–3,99) visas med två decimaler, se formatShare. */
export const pct = (v: number | null | undefined, digits = 1) =>
  v == null || Number.isNaN(v) ? "–" : `${digits === 1 ? formatShare(v) : formatInteger(v)}${NBSP}%`;
/** Intervall: "24,2–25,8". Procenttecknet, om det behövs, skrivs en gång och efteråt. */
export const range = (a: number | null | undefined, b: number | null | undefined) =>
  a == null || b == null || Number.isNaN(a) || Number.isNaN(b) ? "–" : `${formatNumber(a)}–${formatNumber(b)}`;
/** +1,2 / −0,4 (procentenheter, typografiskt minus) */
export const signed = (v: number | null | undefined, digits = 1) => {
  if (v == null || Number.isNaN(v)) return "–";
  const r = Number(v.toFixed(digits));
  return `${r > 0 ? "+" : ""}${formatNumber(r, digits)}`;
};
export const signedInt = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : "0");
export const partyName = (p: string) => PARTY_NAMES[p] ?? p;
export const dateSv = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Stockholm" }).format(new Date(iso));
const MONTHS_SHORT = ["jan", "feb", "mars", "apr", "maj", "juni", "juli", "aug", "sep", "okt", "nov", "dec"];
/** Månad på en diagramaxel: "sep 2025". */
export const monthYear = (iso: string) => `${MONTHS_SHORT[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
/** Fältperiod: "12–16 nov", "30 nov–13 dec". Året skrivs ut när det inte är `year` (releasens år). */
export function fieldPeriod(p: { fieldFrom?: string | null; fieldTo?: string | null; published: string }, year: string): string {
  const parts = (iso: string) => ({ y: iso.slice(0, 4), m: MONTHS_SHORT[Number(iso.slice(5, 7)) - 1], d: Number(iso.slice(8, 10)) });
  const b = parts(p.fieldTo ?? p.published), tail = b.y === year ? "" : ` ${b.y}`;
  if (!p.fieldFrom || !p.fieldTo) return `publ. ${b.d} ${b.m}${tail}`;
  const a = parts(p.fieldFrom);
  if (a.y !== b.y) return `${a.d} ${a.m} ${a.y}–${b.d} ${b.m} ${b.y}`;
  if (a.m !== b.m) return `${a.d} ${a.m}–${b.d} ${b.m}${tail}`;
  return a.d === b.d ? `${b.d} ${b.m}${tail}` : `${a.d}–${b.d} ${b.m}${tail}`;
}
export const changeClass = (v: number | null | undefined, eps = 0.05) => (v == null ? "" : v > eps ? "pos" : v < -eps ? "neg" : "");

export function slugify(text: string): string {
  return text.toLowerCase().replace(/ä/g, "a").replace(/å/g, "a").replace(/ö/g, "o")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
