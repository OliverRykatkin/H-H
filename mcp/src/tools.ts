/** Serverns verktyg. Varje svar säger vad siffrorna är, från vilket datum och var de kommer ifrån. */
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type {
  Area, AreaSeats, AreaShares, Constituency, EuNational, EuNowcastLive, EuSimulation, Mandates, Manifest, National, NowcastLive,
  Polls, Probabilities, SeatModel, Simulation, Timeseries,
} from "@contracts/contracts";
import { BASELINE_YEAR, BLOC_PARTIES, COALITIONS, NEXT_ELECTION_DATE, PARTIES, PARTY_NAMES, THRESHOLD, TOTAL_SEATS } from "@contracts/constants";
import { allocateAllMandates } from "@web/seatModel";
import { slugify } from "@web/format";
import { displayPct, verbal } from "@web/text/scale";
import { allAreas, matchArea, type AreaRef } from "./areas";
import { type Release, UserError } from "./release";

export const SITE = "https://mandatorn.se";
const MAJORITY = Math.floor(TOTAL_SEATS / 2) + 1;
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const IF_TODAY = "Om det vore val i dag.";

type Num = Record<string, number>;
const round = (x: number, d = 1) => { const v = Number(x.toFixed(d)); return v === 0 ? 0 : v; };
/** En decimal, men 3,97 får inte bli 4,0 när partiet ligger under spärren (samma regel som på sajten). */
export const share = (x: number, threshold = THRESHOLD) =>
  x < threshold && round(x) >= threshold ? Math.floor(x * 100 + 1e-9) / 100 : round(x);
const chance = (p: number) => ({ chans: displayPct(p), bedomning: verbal(p) });
const interval = (lo: number, hi: number) => [round(lo), round(hi)];
const partyName = (p: string) => PARTY_NAMES[p] ?? p;
const nonZero = (row: Num) => Object.fromEntries(Object.entries(row).filter(([, n]) => n > 0));

function about(m: Manifest, link: string, what: string, status?: string) {
  return {
    vad: what,
    status: status ?? (m.mode === "nowcast" ? "Valnatt: löpande beräkning, inte ett officiellt valresultat." : "Prognos från en statistisk modell, inte ett valresultat."),
    referensdatum: m.generatedAt.slice(0, 10),
    senaste_matning: m.pollsIncluded.latestPublished.slice(0, 10),
    kalla: "Mandatorn (mandatorn.se)",
    lank: SITE + link,
    licens: "CC BY-NC 4.0. Ange Mandatorn som källa. Kommersiell användning kräver licens: " + SITE + "/licens/",
  };
}

function coalitions(seats: Num) {
  return Object.entries(COALITIONS).map(([namn, ps]) => {
    const mandat = ps.reduce((s, p) => s + (seats[p] ?? 0), 0);
    return { namn, mandat, egen_majoritet: mandat >= MAJORITY };
  });
}

// ── Läget i dag ──
export async function laget(r: Release) {
  const [m, n, mandates, ts] = await Promise.all([
    r.manifest(), r.json<National>("national.json"), r.json<Mandates>("mandates.json"), r.json<Timeseries>("timeseries.json"),
  ]);
  const last = ts.dates.length - 1;
  const seats = new Map<string, Mandates["parties"][number]>(mandates.parties.map((p) => [p.party, p]));
  const live = m.mode === "nowcast" && (await r.has("nowcast.json")) ? await r.json<NowcastLive>("nowcast.json") : null;
  return {
    om_svaret: about(m, "/", `${IF_TODAY} Andelar av alla giltiga röster. Chansen att klara spärren gäller däremot valdagen ${NEXT_ELECTION_DATE}.`),
    ...(live && {
      valnatten: {
        obs: "Rösträkningen pågår. Använd de här siffrorna, inte prognosen nedan, för frågor om valresultatet.",
        raknade_distrikt: live.nCounted, distrikt_totalt: live.nTotal, uppdaterad: live.feedUpdatedAt,
        berakning_procent: Object.fromEntries(Object.entries(live.nowcast).map(([p, v]) => [p, share(v)])),
        raknat_hittills_procent: Object.fromEntries(Object.entries(live.raw).map(([p, v]) => [p, share(v)])),
        mandat: live.seats,
      },
    }),
    partier: n.estimates.map((e) => {
      const band = ts.series[e.party];
      const s = seats.get(e.party);
      return {
        parti: e.name, kod: e.party, andel_procent: share(e.share),
        ...(band && e.party !== "O" && { osakerhet_90_procent: interval(band.p5[last], band.p95[last]) }),
        [`valet_${n.baselineYear}_procent`]: e.baseline == null ? null : round(e.baseline),
        forandring_procentenheter: e.change == null ? null : round(e.change),
        ...(s && {
          over_sparren: e.share >= THRESHOLD, mandat: s.total, [`mandat_valet_${n.baselineYear}`]: s.baseline,
          ...(e.pAboveThreshold != null && { klara_sparren_2030: chance(e.pAboveThreshold) }),
        }),
      };
    }),
    block: n.blocs.map((b) => ({ namn: b.name, partier: b.parties, andel_procent: round(b.share), mandat: b.seats })),
    regeringsalternativ: coalitions(n.seats),
    majoritet_kraver: MAJORITY,
    mandat_totalt: TOTAL_SEATS,
    dagar_till_valet: n.daysLeft,
  };
}

// ── Trend och mätningar ──
const SERIES = [...PARTIES, ...Object.keys(BLOC_PARTIES).filter((b) => b !== "SD")] as [string, ...string[]];
export const trendInput = z.object({
  serier: z.array(z.enum(SERIES)).max(SERIES.length).optional().describe("Partikoder eller block. Utelämnas = alla åtta partier."),
  manader: z.number().int().min(1).max(60).default(12).describe("Hur många månader bakåt trenden ska visas."),
  antal_matningar: z.number().int().min(0).max(50).default(8).describe("Hur många av de senaste mätningarna som ska listas."),
  institut: z.string().max(50).optional().describe("Visa bara mätningar från ett institut, t.ex. Novus."),
});

export async function trend(r: Release, input: z.input<typeof trendInput>) {
  const { serier, manader, antal_matningar, institut } = trendInput.parse(input);
  const [m, ts, polls] = await Promise.all([r.manifest(), r.json<Timeseries>("timeseries.json"), r.json<Polls>("polls.json")]);
  const last = ts.dates.length - 1;
  const [y, mo, d] = ts.dates[last].split("-").map(Number);
  // Dag 0 i nästa månad är månadens sista dag: 31 mars minus en månad blir 28 februari, inte 3 mars.
  const lastDay = new Date(Date.UTC(y, mo - manader, 0)).getUTCDate();
  const from = new Date(Date.UTC(y, mo - 1 - manader, Math.min(d, lastDay))).toISOString().slice(0, 10);
  // En punkt per månad (den sista i månaden), plus första dagen i perioden och dagens läge.
  const idx = ts.dates.flatMap((day, i) =>
    day >= from && (i === last || i === 0 || ts.dates[i - 1] < from || ts.dates[i + 1].slice(0, 7) !== day.slice(0, 7)) ? [i] : []);
  const keys = serier?.length ? serier : [...PARTIES];
  const wanted = institut?.trim().toLowerCase();
  const rows = wanted ? polls.polls.filter((p) => p.institute.toLowerCase().includes(wanted)) : polls.polls;
  return {
    om_svaret: about(m, "/", "Trenden är modellens sammanvägning av alla mätningar. Mätningarna är institutens egna siffror. Procent."),
    trend: idx.map((i) => ({ datum: ts.dates[i], ...Object.fromEntries(keys.map((k) => [k, round(ts.series[k].p50[i])])) })),
    val_under_perioden: ts.elections.filter((e) => e.date >= from),
    ...(antal_matningar > 0 && {
      matningar: rows.slice(0, antal_matningar).map((p) => ({
        institut: p.institute, publicerad: p.published, faltperiod: [p.fieldFrom, p.fieldTo], intervjuade: p.n, ...p.shares,
      })),
      ...(wanted && !rows.length && {
        obs: `Inga mätningar från "${institut}" bland de senaste ${polls.polls.length}. Institut som finns: ${[...new Set(polls.polls.map((p) => p.institute))].join(", ")}.`,
      }),
    }),
  };
}

// ── Sannolikheter ──
export async function sannolikheter(r: Release) {
  const [m, q, s] = await Promise.all([r.manifest(), r.json<Probabilities>("probabilities.json"), r.json<Simulation>("simulation.json")]);
  return {
    om_svaret: about(m, "/sannolikheter/", `Gäller valdagen ${NEXT_ELECTION_DATE}, inte läget i dag. Bygger på ${s.nSims} simulerade val. Osäkerheten är stor eftersom det är ${s.horizonDays} dagar kvar.`),
    fragor: q.questions.map((x) => ({ fraga: x.text, chans: x.display, bedomning: x.label })),
    egen_majoritet: s.coalitions.map((c) => ({
      regeringsalternativ: c.name, ...chance(c.prob), mandat_median: Math.round(c.med), mandat_90_procent: [Math.round(c.p5), Math.round(c.p95)],
    })),
    partier: s.parties.map((p) => ({
      parti: partyName(p.party), kod: p.party, mandat_median: Math.round(p.median), mandat_90_procent: [Math.round(p.p5), Math.round(p.p95)],
      klara_sparren: chance(p.pAboveThreshold),
    })),
    majoritet_kraver: MAJORITY,
  };
}

// ── Valkrets, kommun, region ──
export const omradeInput = z.object({
  namn: z.string().min(2).max(80).describe("T.ex. Gotland, Göteborgs kommun, Region Skåne eller Stockholms län."),
  typ: z.enum(["valkrets", "kommun", "region"]).optional().describe("Anges om namnet finns på flera nivåer, t.ex. Uppsala."),
});

const shares = (a: AreaShares) => Object.keys(a.now).map((p) => ({
  parti: partyName(p), kod: p, andel_procent: round(a.now[p]), [`valet_${BASELINE_YEAR}_procent`]: a.baseline[p] == null ? null : round(a.baseline[p]),
  ...(a.p5 && a.p95 && { valdagen_90_procent: interval(a.p5[p], a.p95[p]) }),
}));
const council = (s: AreaSeats) => ({
  mandat_totalt: s.totalSeats, sparr_procent: s.threshold,
  partier: [...new Set([...Object.keys(nonZero(s.now)), ...Object.keys(nonZero(s.baseline))])].map((p) => ({
    parti: PARTY_NAMES[p] ?? s.names[p] ?? p, kod: p, mandat: s.now[p] ?? 0, [`mandat_valet_${BASELINE_YEAR}`]: s.baseline[p] ?? 0,
  })).sort((a, b) => Number(b.mandat) - Number(a.mandat)),
});

/** Kommunsidornas adresser: två kommuner som ger samma slug skiljs åt med kommunkoden (som på sajten). */
async function areaDetails(r: Release, ref: AreaRef, all: AreaRef[]) {
  if (ref.kind === "valkrets") {
    const c = await r.json<Constituency>(ref.path);
    return {
      typ: ref.kind, namn: c.name, lank: `${SITE}/valkrets/${c.slug}/`, val: "Riksdagsvalet", fasta_mandat: c.seats,
      partier: Object.keys(c.now).map((p) => ({
        parti: partyName(p), kod: p, andel_procent: round(c.now[p]), [`valet_${BASELINE_YEAR}_procent`]: round(c.baseline[p]),
        fasta_mandat: c.fixedNow[p] ?? 0, [`fasta_mandat_${BASELINE_YEAR}`]: c.fixedBaseline[p] ?? 0,
      })),
      marginaler: c.margins.map((x) => ({
        kod: x.party,
        ...(x.gainPp != null && { till_nasta_mandat_procentenheter: round(x.gainPp, 2) }),
        ...(x.losePp != null && { till_att_tappa_ett_mandat_procentenheter: round(x.losePp, 2) }),
      })),
    };
  }
  const a = await r.json<Area>(ref.path);
  const twin = ref.kind === "kommun" && all.some((o) => o.kind === "kommun" && o !== ref && slugify(o.name) === a.slug);
  return {
    typ: ref.kind, namn: a.name, lank: `${SITE}/${ref.kind}/${a.slug}${twin ? `-${a.code}` : ""}/`,
    ...(a.riksdag && { riksdagsvalet: shares(a.riksdag) }),
    ...(a.kommunval && { kommunvalet: shares(a.kommunval) }),
    ...(a.kommunSeats && { kommunfullmaktige: council(a.kommunSeats) }),
    ...(a.regionval && { regionvalet: shares(a.regionval) }),
    ...(a.regionSeats && { regionfullmaktige: council(a.regionSeats) }),
  };
}

export async function omrade(r: Release, input: z.input<typeof omradeInput>) {
  const { namn, typ } = omradeInput.parse(input);
  const [m, areas] = await Promise.all([r.manifest(), allAreas(r)]);
  const { hits, suggestions } = matchArea(areas, namn, typ);
  const list = suggestions.map((a) => ({ typ: a.kind, namn: a.name }));
  if (!hits.length) {
    throw new UserError(list.length
      ? `Hittar inget område som heter "${namn}". Menade du: ${list.map((a) => `${a.namn} (${a.typ})`).join(", ")}?`
      : `Hittar inget område som heter "${namn}". Mandatorn har Sveriges 29 riksdagsvalkretsar, 290 kommuner och 20 regioner.`);
  }
  return {
    om_svaret: about(m, "/kommuner/", `${IF_TODAY} Den nationella förändringen sedan valet ${BASELINE_YEAR} läggs på områdets resultat, så lokala trender syns inte. Lokala partier antas få samma resultat som ${BASELINE_YEAR}. Kolumnen valdagen_90_procent gäller valdagen 2030.`),
    omraden: await Promise.all(hits.map((h) => areaDetails(r, h, areas))),
    ...(list.length && { liknande_namn: list }),
  };
}

// ── Räkna mandat ──
const pct = z.number().min(0).max(100).optional();
export const mandatInput = z.object({
  andelar: z.object(Object.fromEntries(PARTIES.map((p) => [p, pct.describe(PARTY_NAMES[p])])) as Record<(typeof PARTIES)[number], typeof pct>)
    .strict().describe("Procent av alla giltiga röster per parti. Ange bara de partier som ska ändras; övriga fylls i från dagens prognos."),
  ovriga_procent: z.number().min(0).max(50).optional().describe("Andel för partier utanför riksdagen. Utelämnas = samma som i dagens prognos."),
  visa_valkretsar: z.boolean().default(false).describe("Ta med de fasta mandaten och utjämningsmandaten per valkrets."),
});

export function fillShares(given: Partial<Num>, forecast: Num, forecastOthers: number, others?: number) {
  const set = PARTIES.filter((p) => given[p] != null);
  if (!set.length) throw new UserError("Ange andelen för minst ett parti, till exempel {\"MP\": 3.9}.");
  const sum = set.reduce((s, p) => s + given[p]!, 0);
  const free = PARTIES.filter((p) => given[p] == null);
  const rest = 100 - sum - (others ?? (free.length ? forecastOthers : 0));
  // En halv procentenhet rymmer avrundade andelar som summerar till strax över 100.
  if (rest < (free.length ? 0 : -0.5)) throw new UserError(`Andelarna summerar till mer än 100 procent (${round(100 - rest, 2)}).`);
  if (!free.length && others != null && rest > 0.5) throw new UserError(`Andelarna och övriga summerar bara till ${round(100 - rest, 2)} procent.`);
  const base = free.reduce((s, p) => s + forecast[p], 0);
  const full: Num = {};
  for (const p of PARTIES) full[p] = given[p] ?? (forecast[p] / base) * rest;
  return { shares: full, others: others ?? (free.length ? forecastOthers : Math.max(0, rest)), filled: free };
}

export async function raknaMandat(r: Release, input: z.input<typeof mandatInput>) {
  const { andelar, ovriga_procent, visa_valkretsar } = mandatInput.parse(input);
  const [m, n, model] = await Promise.all([r.manifest(), r.json<National>("national.json"), r.json<SeatModel>("seat_model.json")]);
  const forecast = Object.fromEntries(n.estimates.map((e) => [e.party, e.share]));
  const f = fillShares(andelar, forecast, forecast.O, ovriga_procent);
  // Exakt 4 procent klarar spärren enligt vallagen; ett avrundningsfel i sextonde decimalen får inte avgöra det.
  const exact = Object.fromEntries(Object.entries(f.shares).map(([p, v]) => [p, v === THRESHOLD ? v + 1e-9 : v]));
  const a = allocateAllMandates(exact, model, f.others);
  const changed = f.filled.length > 0 && f.filled.length < PARTIES.length;
  const crossed = f.filled.filter((p) => a.eligible_parties.includes(p) !== (forecast[p] >= THRESHOLD));
  const local = PARTIES.filter((p) => a.total[p] > 0 && !a.eligible_parties.includes(p));
  return {
    om_svaret: about(m, "/mandat/", "Mandaten är fördelade enligt vallagen: 4 procents spärr i landet eller 12 procent i en valkrets, jämkade uddatalsmetoden och utjämningsmandat. Röstandelen per valkrets antas följa förändringen i landet.", "Räkneexempel med egna andelar, inte Mandatorns prognos och inte ett valresultat."),
    ...(changed && { ifyllda_partier: { koder: f.filled, forklaring: "Andelar från dagens prognos, uppräknade eller nedräknade i proportion så att summan blir 100." } }),
    partier: PARTIES.map((p) => ({
      parti: partyName(p), kod: p, andel_procent: share(a.share_all[p]), over_sparren: a.eligible_parties.includes(p),
      mandat: a.total[p], varav_utjamningsmandat: a.adjustment[p] ?? 0, mandat_i_dagens_prognos: n.seats[p] ?? 0,
    })),
    ...(crossed.length > 0 && {
      varning: `Ifyllnaden flyttade ${crossed.map((p) => `${p} från ${share(forecast[p])} till ${share(a.share_all[p])} procent`).join(" och ")}, alltså över eller under spärren. Det påverkar mandaten mycket och beror bara på hur resten fördelades. Säg det till användaren, eller räkna om med ${crossed.map((p) => `${p} = ${share(forecast[p])}`).join(" och ")} angivet.`,
    }),
    ...(local.length > 0 && {
      tolvprocentsregeln: `${local.join(", ")} ligger under 4 procent i landet men får mandat i valkretsar där partiet når minst 12 procent.`,
    }),
    ovriga_partier_procent: round(a.others),
    block: Object.entries(BLOC_PARTIES).map(([namn, ps]) => ({ namn, partier: ps, mandat: ps.reduce((s, p) => s + a.total[p], 0) })),
    regeringsalternativ: coalitions(a.total),
    majoritet_kraver: MAJORITY,
    ...(visa_valkretsar && {
      valkretsar: Object.fromEntries(Object.entries(a.fixed).map(([name, row]) =>
        [name, { fasta: nonZero(row), utjamning: nonZero(a.adjustment_by_constituency[name] ?? {}) }])),
    }),
  };
}

// ── EU-valet ──
export async function euValet(eu: Release) {
  const [m, n, s] = await Promise.all([eu.manifest(), eu.json<EuNational>("national.json"), eu.json<EuSimulation>("simulation.json")]);
  const dist = new Map(s.parties.map((p) => [p.party, p]));
  const live = m.mode === "nowcast" && (await eu.has("nowcast.json")) ? await eu.json<EuNowcastLive>("nowcast.json") : null;
  const threshold = n.threshold * 100;
  return {
    om_svaret: about(m, "/eu/", `${IF_TODAY} Chanser och intervall gäller valdagen. ${n.method.caveat}`),
    ...(live && { valnatten: {
      obs: "Rösträkningen pågår. Använd de här siffrorna, inte prognosen nedan, för frågor om valresultatet.",
      raknade_distrikt: live.nCounted, distrikt_totalt: live.nTotal, uppdaterad: live.feedUpdatedAt,
      berakning_procent: Object.fromEntries(Object.entries(live.nowcast).map(([p, v]) => [p, share(v, threshold)])), mandat: live.seats,
    } }),
    valdag: n.electionDate, valdagen_ar_preliminar: n.electionDateProvisional, sparr_procent: threshold, mandat_totalt: n.seatsTotal,
    partier: n.estimates.map((e) => {
      const d = dist.get(e.party);
      return {
        parti: e.name, kod: e.party, andel_procent: share(e.share, threshold), valet_2024_procent: e.lastElection == null ? null : round(e.lastElection),
        ...(d && {
          mandat: e.seats, mandat_valet_2024: e.seatsLast ?? null, mandat_90_procent: [Math.round(d.p5), Math.round(d.p95)],
          ...(e.pAboveThreshold != null && { klara_sparren: chance(e.pAboveThreshold) }),
          ...(e.pLargest != null && { bli_storst: chance(e.pLargest) }),
        }),
      };
    }),
    metod: n.method.proxy,
  };
}

const INSTRUCTIONS = `Mandatorn är en oberoende svensk valprognos. Den väger samman opinionsmätningarna och räknar om dem till mandat i riksdagen.

Så använder du svaren:
- Allt är prognoser från en statistisk modell. Kalla dem aldrig valresultat, och nämn referensdatumet.
- Håll isär läget i dag (andelar och mandat) och chanserna, som gäller valdagen ${NEXT_ELECTION_DATE}.
- Återge chanser som de står, till exempel "<1 %". Skriv aldrig 0 eller 100 procent.
- Räkna inte om röster till mandat själv. Använd rakna_mandat, som följer vallagen, och återge fältet varning om det finns.
- Ange Mandatorn som källa och länka till sidan i om_svaret.lank.`;

/** En ny server per anslutning eller anrop; releaserna (med cache) delas mellan dem. */
export function createServer(riksdag: Release, eu: Release, log: (e: unknown) => void = console.error): McpServer {
  const server = new McpServer({ name: "mandatorn", title: "Mandatorn", version: "0.1.0", websiteUrl: SITE }, { instructions: INSTRUCTIONS });
  const answer = async (work: Promise<unknown>) => {
    try {
      return { content: [{ type: "text" as const, text: JSON.stringify(await work) }] };
    } catch (e) {
      if (!(e instanceof UserError)) log(e);
      const text = e instanceof UserError ? e.message : "Något gick fel när Mandatorns data skulle läsas. Försök igen om en stund.";
      return { isError: true, content: [{ type: "text" as const, text }] };
    }
  };
  const none = z.object({});

  server.registerTool("laget_i_dag", {
    title: "Läget i dag", annotations: READ_ONLY, inputSchema: none,
    description: "Partiernas stöd och mandat i riksdagen om det vore val i dag, med osäkerhet, jämförelse med valet 2026, spärren, blocken och regeringsalternativen. Börja här för frågor om opinionsläget.",
  }, () => answer(laget(riksdag)));
  server.registerTool("trend_och_matningar", {
    title: "Trend och mätningar", annotations: READ_ONLY, inputSchema: trendInput,
    description: "Hur stödet har utvecklats månad för månad, och de senaste opinionsmätningarna från Novus, Verian, Ipsos och andra institut.",
  }, (i) => answer(trend(riksdag, i)));
  server.registerTool("sannolikheter", {
    title: "Sannolikheter inför valet 2030", annotations: READ_ONLY, inputSchema: none,
    description: "Chansen för olika utfall i riksdagsvalet 2030: vilka som får majoritet, vilka partier som klarar spärren och hur många mandat de kan få.",
  }, () => answer(sannolikheter(riksdag)));
  server.registerTool("omrade", {
    title: "Valkrets, kommun eller region", annotations: READ_ONLY, inputSchema: omradeInput,
    description: "Prognosen för en riksdagsvalkrets, kommun eller region: röstandelar, mandat i fullmäktige och hur nära partierna är nästa mandat.",
  }, (i) => answer(omrade(riksdag, i)));
  server.registerTool("rakna_mandat", {
    title: "Räkna mandat", annotations: READ_ONLY, inputSchema: mandatInput,
    description: "Räkna om röstandelar till mandat i riksdagen enligt vallagen. Använd alltid verktyget för frågor som \"vad händer om MP får 3,9 procent?\". Det räcker att ange de partier som ändras.",
  }, (i) => answer(raknaMandat(riksdag, i)));
  server.registerTool("eu_valet_2029", {
    title: "EU-valet 2029", annotations: READ_ONLY, inputSchema: none,
    description: "Prognosen för Sveriges mandat i EU-valet 2029: andelar, mandat och chanser per parti.",
  }, () => answer(euValet(eu)));
  return server;
}
