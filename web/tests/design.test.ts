/** Talformat, datum, färger och hemicykelns siffror: regler som lätt går sönder när datan ändras. */
import { describe, expect, test } from "vitest";
import { BLOC_COLORS, PARTY_COLORS } from "@contracts/constants";
import { fieldPeriod, monthYear, pct, range, signed } from "@/lib/format";
import { spread } from "@/lib/chart";
import { formatInteger, formatNumber } from "@/lib/text/grammar";
import { HEMI_CX, HEMI_CY, HEMI_DOT, HEMI_NUMBER_Y, hemicycleDots, hemiNumbers } from "@/lib/hemicycle";

describe("talformat", () => {
  test("samma utdata som Intl.NumberFormat('sv-SE')", () => {
    for (const n of [0, 7, 999, 1352, 10000, 1234567, -1352]) expect(formatInteger(n)).toBe(new Intl.NumberFormat("sv-SE").format(n));
    const f = new Intl.NumberFormat("sv-SE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    for (const x of [0, 27, 3.12, 1234.56, -0.71]) expect(formatNumber(x)).toBe(f.format(x));
    expect(signed(0.04)).toBe("0,0");
    expect(signed(-1.8)).toBe("−1,8");
  });
  test("intervall, procent och axelmånad", () => {
    expect(range(24.21, 25.8)).toBe("24,2–25,8");
    expect(range(null, 3)).toBe("–");
    expect(pct(25)).toBe("25,0\u00a0%");
    expect(monthYear("2025-09-13")).toBe("sep 2025");
  });
  test("fältperiod", () => {
    const p = (fieldFrom: string | null, fieldTo: string | null) => fieldPeriod({ fieldFrom, fieldTo, published: "2026-12-19" }, "2026");
    expect(p("2026-11-12", "2026-11-16")).toBe("12–16 nov");
    expect(p("2026-11-30", "2026-12-13")).toBe("30 nov–13 dec");
    expect(p("2025-12-28", "2026-01-04")).toBe("28 dec 2025–4 jan 2026");
    expect(p("2025-03-01", "2025-03-01")).toBe("1 mars 2025");
    expect(p(null, null)).toBe("publ. 19 dec");
  });
});

describe("hemicykelns siffror", () => {
  test("når aldrig prickarna, ens med tre siffror per block", () => {
    const inner = Math.min(...hemicycleDots(349).map((d) => Math.hypot(d.x - HEMI_CX, d.y - HEMI_CY))) - HEMI_DOT / 2;
    for (const n of [2, 3]) {
      const { xs, size } = hemiNumbers(n);
      const half = (3 * 0.64 * size) / 2; // DM Sans Bold: siffrorna är högst 0,64 em breda
      const top = HEMI_NUMBER_Y - 0.72 * size;
      for (const x of xs) for (const cx of [x - half, x + half]) expect(Math.hypot(cx - HEMI_CX, top - HEMI_CY)).toBeLessThan(inner - 3);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(2 * half);
    }
  });
});

describe("färger", () => {
  const lum = (h: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  test("blockfärgerna klarar AA som text och återanvänds inte av partier", () => {
    const parties = Object.values(PARTY_COLORS).map((c) => c.toLowerCase());
    for (const c of Object.values(BLOC_COLORS)) {
      expect((lum("#f6f7f5") + 0.05) / (lum(c) + 0.05)).toBeGreaterThanOrEqual(4.5);
      expect(parties).not.toContain(c.toLowerCase());
    }
  });
});

test("etiketter sprids utan överlapp inom ytan", () => {
  const ly = spread([{ y: 100 }, { y: 101 }, { y: 102 }, { y: 300 }], 16, 10, 305).map((l) => l.ly);
  for (let i = 1; i < ly.length; i++) expect(ly[i] - ly[i - 1]).toBeGreaterThanOrEqual(16);
  expect(spread([{ y: 300 }, { y: 301 }], 16, 10, 305).map((l) => l.ly)).toEqual([289, 305]);
});
