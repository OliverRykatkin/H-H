/** Regeringsalternativen i valnattsuppspelningen: tider för när nowcasten hade rätt. */
import { describe, expect, test } from "vitest";
import { coalitionRows, coalitionSummary, hitText } from "@/lib/valnattCoalitions";

const T = ["2040", "2050", "2100", "2110"];

describe("hitText", () => {
  test("bara träffar som håller i sig räknas som rätt", () => {
    expect(hitText(T, [true, true, true, true])).toBe("hela natten");
    expect(hitText(T, [true, false, true, true])).toBe("från 21.00");
    expect(hitText(T, [false, true, true, false])).toBe("bara 20.50–21.00");
    expect(hitText(T, [true, false, true, false])).toBe("bara 20.40 och 21.00");
    expect(hitText(T, [false, false, false, false])).toBe("aldrig");
  });
});

describe("regeringsalternativ valnatten 2026", () => {
  const final = { S: 99, M: 70, SD: 62, V: 30, C: 25, KD: 22, MP: 22, L: 19 };
  // Ur releasen: 20.50, 22.10, 22.40 och slutläget 04.00.
  const states = [
    { C: 21, KD: 25, L: 22, M: 78, MP: 21, S: 98, SD: 61, V: 23 },
    { C: 26, KD: 22, L: 20, M: 70, MP: 22, S: 99, SD: 62, V: 28 },
    { C: 26, KD: 22, L: 19, M: 71, MP: 22, S: 99, SD: 62, V: 28 },
    { C: 25, KD: 22, L: 19, M: 71, MP: 22, S: 99, SD: 63, V: 28 },
  ];
  const times = ["2050", "2210", "2240", "0400"];
  const rows = coalitionRows(times, states, final);
  const row = (p: string) => rows.find((r) => r.parties === p)!;

  test("valets två block först, med rätt mandat", () => {
    expect(rows.slice(0, 2).map((r) => [r.parties, r.final])).toEqual([["S + V + MP + C", 176], ["M + KD + L + SD", 173]]);
    expect(row("S + V + MP + C").seats).toEqual([163, 175, 175, 174]);
  });
  test("en tillfällig träff redovisas inte som rätt", () => {
    expect(row("M + KD + L + SD").majority).toBe("bara 22.10–22.40");
    expect(row("M + KD + L + SD").rightAtEnd).toBe(false);
    expect(row("S + M").majority).toBe("från 22.10");
    expect(row("S + V + MP").majority).toBe("hela natten");
  });
  test("sammanfattningen skriver ut felen", () => {
    expect(coalitionSummary(times, rows)).toBe(
      "När uppspelningen slutar klockan 04.00 har nowcasten rätt om majoriteten för sex av åtta regeringsalternativ. " +
        "Den har fel om S + V + MP + C (174 mandat, det blev 176) och M + KD + L + SD (175 mandat, det blev 173).",
    );
  });
});
