/** Backtestens träffsäkerhet per val, på samma bas som valresultatet (andel av alla giltiga röster, D21). */
import { backtest } from "./data";
import { paths } from "./release";

const years = paths("backtest/").map((p) => Number(p.split("/")[1].replace(".json", ""))).sort((a, b) => b - a);
export const backtests = () => years.map((y) => {
  const raw = backtest(y).rows as { date: string; daysBefore: number; party: string; estimate: number; actual: number; error: number }[];
  // Skattningen är andel bland de åtta partierna; räknas om till andel av alla röster med valets andel övriga (D21).
  const first = raw.filter((r) => r.daysBefore === raw[0].daysBefore);
  const k = first.reduce((s, r) => s + r.actual, 0) / 100;
  const rows = raw.map((r) => ({ ...r, estimate: r.estimate * k, error: r.estimate * k - r.actual }));
  const byDay = new Map<number, typeof rows>();
  for (const r of rows) byDay.set(r.daysBefore, [...(byDay.get(r.daysBefore) ?? []), r]);
  const days = [...byDay.keys()].sort((a, b) => b - a);
  const mae = days.map((d) => byDay.get(d)!.reduce((s, r) => s + Math.abs(r.error), 0) / byDay.get(d)!.length);
  const rmse = days.map((d) => Math.sqrt(byDay.get(d)!.reduce((s, r) => s + r.error ** 2, 0) / byDay.get(d)!.length));
  const week = byDay.get(7) ?? byDay.get(days[days.length - 1])!;
  return { year: y, days, dates: days.map((d) => byDay.get(d)![0].date), mae, rmse, week };
});

/** Genomsnittligt fel per parti (procentenheter) en vecka före valet. */
export const weekError = (d: ReturnType<typeof backtests>[number]) => d.week.reduce((s, r) => s + Math.abs(r.error), 0) / d.week.length;
