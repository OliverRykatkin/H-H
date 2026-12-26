/**
 * Gemensamt för linjediagrammen: ytan sträcks i sidled (preserveAspectRatio="none") medan all text
 * ligger som HTML ovanpå, så att axlar och etiketter har samma storlek på alla skärmbredder.
 * viewBox-höjden är lika med höjden i pixlar.
 */
export const CHART_W = 1000;

/** Sprider etiketter i höjdled så att de inte överlappar (minsta avstånd `gap` px), inom [lo, hi]. */
export function spread<T extends { y: number }>(items: T[], gap: number, lo: number, hi: number): (T & { ly: number })[] {
  const out = [...items].sort((a, b) => a.y - b.y).map((it) => ({ ...it, ly: it.y }));
  for (let i = 0; i < out.length; i++) out[i].ly = Math.max(out[i].ly, i ? out[i - 1].ly + gap : lo);
  for (let i = out.length - 1; i >= 0; i--) out[i].ly = Math.min(out[i].ly, i < out.length - 1 ? out[i + 1].ly - gap : hi);
  return out;
}

export const pctX = (x: number) => `${Math.round((x / CHART_W) * 10000) / 100}%`;
