import { existsSync } from "node:fs";
import path from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ElectionResult, Mandates, National } from "@contracts/contracts";
import { PARTIES } from "@contracts/constants";
import { allAreas, matchArea, type AreaRef } from "../src/areas";
import { Release } from "../src/release";
import { createServer, fillShares, raknaMandat, share, trend } from "../src/tools";

// Releasen byggs med `python -m mandatorn_model.publish` och `eu_publish` (se README).
const dir = path.resolve(process.env.MANDATORN_DATA || "../dist-data");
if (!existsSync(path.join(dir, "manifest.json"))) throw new Error(`Ingen release i ${dir}`);
const rd = new Release(dir);
const eu = new Release(process.env.MANDATORN_EU_DATA || path.join(dir, "eu2029"));
const seatsOf = (r: { partier: { kod: string; mandat: number }[] }) => Object.fromEntries(r.partier.map((p) => [p.kod, p.mandat]));

describe("rakna_mandat", () => {
  it("ger prognosens mandat när prognosens andelar matas in", async () => {
    const n = await rd.json<National>("national.json");
    const all = Object.fromEntries(n.estimates.filter((e) => e.party !== "O").map((e) => [e.party, e.share]));
    expect(seatsOf(await raknaMandat(rd, { andelar: all }))).toEqual(n.seats);
    // Ett enda parti: resten fylls i från prognosen och ska ge samma sak.
    expect(seatsOf(await raknaMandat(rd, { andelar: { M: all.M } }))).toEqual(n.seats);
  });

  it("återskapar det officiella resultatet 2026", async () => {
    const result = await rd.json<ElectionResult>("results/2026.json");
    const andelar = Object.fromEntries(PARTIES.map((p) => [p, result.national[p]]));
    expect(seatsOf(await raknaMandat(rd, { andelar }))).toEqual(Object.fromEntries(PARTIES.map((p) => [p, result.seats[p] ?? 0])));
  });

  it.each(PARTIES)("%s klarar spärren på exakt 4 men inte på 3,99", async (p) => {
    const at = async (v: number) => {
      const r = await raknaMandat(rd, { andelar: { [p]: v } });
      return { ...r.partier.find((x) => x.kod === p)!, regel: r.tolvprocentsregeln };
    };
    expect(await at(4)).toMatchObject({ andel_procent: 4, over_sparren: true, regel: undefined });
    const below = await at(3.99);
    expect(below).toMatchObject({ andel_procent: 3.99, over_sparren: false });
    // Under spärren kan partiet bara få mandat i valkretsar där det når 12 procent, och då ska svaret säga det.
    expect(below.mandat).toBeLessThan(5);
    expect(!!below.regel).toBe(below.mandat > 0);
  });

  it("delar alltid ut 349 mandat, även med valkretsar", async () => {
    const r = await raknaMandat(rd, { andelar: { MP: 3.9, L: 4.2 }, visa_valkretsar: true });
    expect(r.partier.reduce((s, p) => s + p.mandat, 0)).toBe(349);
    const rows = Object.values(r.valkretsar!).flatMap((v) => [...Object.values(v.fasta), ...Object.values(v.utjamning)]);
    expect(rows.reduce((a, b) => a + b, 0)).toBe(349);
    expect(r.ifyllda_partier!.koder).toHaveLength(6);
  });

  it("varnar när ifyllnaden flyttar ett annat parti över eller under spärren", async () => {
    const n = await rd.json<National>("national.json");
    const share0 = Object.fromEntries(n.estimates.map((e) => [e.party, e.share]));
    const crosses = async (S: number) => {
      const r = await raknaMandat(rd, { andelar: { S } });
      const moved = r.partier.filter((p) => p.kod !== "S" && p.over_sparren !== share0[p.kod] >= 4);
      expect(!!r.varning).toBe(moved.length > 0);
      for (const p of moved) expect(r.varning).toContain(`${p.kod} från`);
      return moved.length;
    };
    expect(await crosses(share0.S)).toBe(0);
    expect(await crosses(80)).toBeGreaterThan(0);
  });

  it("fyller i resten i proportion till prognosen", () => {
    const f = { M: 20, L: 5, C: 5, KD: 5, S: 30, V: 8, MP: 7, SD: 18 };
    const r = fillShares({ S: 40 }, f, 2);
    expect(Object.values(r.shares).reduce((a, b) => a + b, 0)).toBeCloseTo(98, 9);
    expect(r.shares.M / r.shares.L).toBeCloseTo(4, 9);
  });

  it("avvisar orimliga andelar med en begriplig text", async () => {
    await expect(raknaMandat(rd, { andelar: {} })).rejects.toThrow("minst ett parti");
    await expect(raknaMandat(rd, { andelar: { S: 60, M: 50 } })).rejects.toThrow("mer än 100");
    await expect(raknaMandat(rd, { andelar: { XX: 5 } as never })).rejects.toThrow();
  });
});

describe("omrade", () => {
  let areas: AreaRef[];
  beforeAll(async () => { areas = await allAreas(rd); });
  const find = (q: string, kind?: AreaRef["kind"]) => matchArea(areas, q, kind).hits.map((h) => `${h.kind}:${h.name}`).sort();

  it("har alla områden, och varje område har en fil", async () => {
    expect(areas.filter((a) => a.kind === "valkrets")).toHaveLength(29);
    expect(areas.filter((a) => a.kind === "kommun")).toHaveLength(290);
    expect(areas.filter((a) => a.kind === "region")).toHaveLength(20);
    for (const a of areas) expect(await rd.has(a.path), a.path).toBe(true);
  });

  it("hittar varje område på sitt eget namn och sin typ", () => {
    for (const a of areas) expect(find(a.name, a.kind), a.name).toContain(`${a.kind}:${a.name}`);
  });

  it("förstår hur folk skriver", () => {
    expect(find("Göteborgs kommun")).toEqual(["kommun:Göteborg"]);
    expect(find("göteborg")).toEqual(["kommun:Göteborg", "valkrets:Göteborg"]);
    expect(find("Region Skåne")).toEqual(["region:Skåne"]);
    expect(find("Stockholms län")).toEqual(["valkrets:Stockholms län"]);
    expect(find("Stockholms stad")).toEqual(["valkrets:Stockholms stad"]);
    expect(find("Uppsala län")).toEqual(["region:Uppsala", "valkrets:Uppsala"]);
    expect(find("Skåne läns norra och östra")).toEqual(["valkrets:Skåne N/Ö"]);
    expect(find("Västra Götalands läns södra")).toEqual(["valkrets:VG Södra"]);
    expect(find("Borås")).toEqual(["kommun:Borås"]);
    expect(find("Nacka")).toEqual(["kommun:Nacka"]);
  });

  it("föreslår liknande namn i stället för att gissa", () => {
    const m = matchArea(areas, "Uppl");
    expect(m.hits).toEqual([]);
    expect(m.suggestions.length).toBeGreaterThan(1);
  });
});

it("trenden slutar i dag och har en punkt per månad", async () => {
  const t = await trend(rd, { serier: ["L", "Rödgröna"], manader: 6, antal_matningar: 3 });
  expect(t.trend.length).toBeGreaterThanOrEqual(7);
  expect(t.trend.length).toBeLessThanOrEqual(8);
  expect(t.trend.at(-1)!.datum).toBe(t.om_svaret.referensdatum);
  expect(Object.keys(t.trend[0])).toEqual(["datum", "L", "Rödgröna"]);
  expect(t.matningar).toHaveLength(3);
});

it("avrundar inte upp till spärren", () => {
  expect(share(3.97)).toBe(3.97);
  expect(share(3.9999)).toBe(3.99);
  expect(share(3.94)).toBe(3.9);
  expect(share(4)).toBe(4);
});

describe("releasen", () => {
  it("avvisar filer med fel kontrollsumma", async () => {
    class Tampered extends Release {
      override async manifest() {
        const m = await super.manifest();
        return { ...m, files: m.files.map((f) => ({ ...f, sha256: "0".repeat(64) })) };
      }
    }
    await expect(new Tampered(dir).json("national.json")).rejects.toThrow("kontrollsumman");
  });
  it("säger till när datan inte går att nå", async () => {
    await expect(new Release(path.join(dir, "finns-inte")).manifest()).rejects.toThrow("går inte att nå");
  });
});

describe("som MCP-klient", () => {
  const handler = createMcpHandler(() => createServer(rd, eu, () => {}));
  const client = new Client({ name: "test", version: "1" });
  beforeAll(() => client.connect(new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
    fetch: (url, init) => handler.fetch(new Request(url, init)),
  })));
  afterAll(() => client.close());
  const call = async (name: string, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { isError: !!r.isError, text: (r.content as { text: string }[])[0].text };
  };

  it("listar sex verktyg som bara läser", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["eu_valet_2029", "laget_i_dag", "omrade", "rakna_mandat", "sannolikheter", "trend_och_matningar"]);
    for (const t of tools) expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(client.getInstructions()).toContain("aldrig valresultat");
  });

  it.each([
    ["laget_i_dag", {}], ["trend_och_matningar", {}], ["sannolikheter", {}], ["omrade", { namn: "Stockholm" }],
    ["rakna_mandat", { andelar: { MP: 3.9 } }], ["eu_valet_2029", {}],
  ])("%s svarar med källa, datum och rimlig storlek", async (name, args) => {
    const r = await call(name, args);
    expect(r.isError, r.text).toBe(false);
    const body = JSON.parse(r.text);
    expect(body.om_svaret.kalla).toContain("mandatorn.se");
    expect(body.om_svaret.referensdatum).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(body.om_svaret.status).toContain("inte ett");
    expect(r.text).not.toMatch(/"chans":"(0|100) %"|undefined|NaN/);
    expect(r.text.length).toBeLessThan(20_000);
  });

  it("visar samma mandat som prognosen", async () => {
    const body = JSON.parse((await call("laget_i_dag")).text);
    const m = await rd.json<Mandates>("mandates.json");
    for (const p of m.parties) expect(body.partier.find((x: { kod: string }) => x.kod === p.party).mandat).toBe(p.total);
  });

  it("ger begripliga fel", async () => {
    expect(await call("omrade", { namn: "Atlantis" })).toMatchObject({ isError: true, text: expect.stringContaining("Hittar inget område") });
    expect((await call("rakna_mandat", { andelar: { MP: 400 } })).isError).toBe(true);
  });
});
