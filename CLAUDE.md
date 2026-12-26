# Mandatorn – projektöversikt för Claude Code

Mandatorn (repo-mapp: Riksdagsprediction) väger samman svenska opinionsmätningar och räknar ut en
mandatprognos inför riksdagsvalet 2030, plus en egen kedja för EU-valet 2029.

- **Publik sajt:** `https://mandatorn.se` – statisk Astro-sajt på AWS (S3 + CloudFront), källkod i `web/`.
- **Data:** `https://data.mandatorn.se` – versionerade releaser (JSON/CSV) som sajten läser.
- **GitHub:** `OliverRykatkin/H-H` (publikt), branch `main`.
- **Labbet:** `app.py` är den gamla Streamlit-appen. Den är inte den publika sajten; Google Cloud Run kör
  den bara om billing är påslaget (avstängt 2026-12-01).

Beslut och bakgrund finns i `docs/`: DECISIONS (D1–D27), ARCHITECTURE, ASSUMPTIONS, PARITY, RUNBOOK (valnatten), EU2029.

## Flödet

```
SwedishPolls ──sync-polls.yml──▶ data/polls/Polls.csv
      ──publish.yml──▶ kvalitetsgrind ▶ modell ▶ release (S3) ▶ astro build ▶ S3 + CloudFront
```

`publish.yml` körs vid push till `main` som rör `data/polls/**`, `data/*.json`, `mandatorn_model/**` eller `web/**`,
och varje dag 04:17 UTC. **En push till main publicerar alltså sajten.** Följ körningen med `gh run watch`.
Flaggar kvalitetsgrinden något publiceras inget och ett issue öppnas; rimliga flaggor kvitteras i `data/polls/quality_ack.txt`.

Övriga workflows: `ci.yml` (ruff, pytest, kontrakt, vitest, astro check, bygge, Lighthouse, terraform),
`sync-markets.yml` (Polymarket), `heartbeat.yml`, `valnatt-sim.yml`.

## Filstruktur

```
mandatorn_model/        Modellen. Får inte importera streamlit.
  constants.py          Partier, färger, block, valdatum, baslinje (läser data/election_2026.json)
  polls.py              Hämtning/parsning av mätningar, institutvikter
  kalman.py             Kalman + RTS-utjämning, ankring i valresultatet
  vallag.py, seats.py   Mandatfördelning enligt vallagen, valkretsprognos
  simulation.py         Monte Carlo (run_simulation)
  forecast.py           build_forecast(polls, reference_date, seed): hela körningen, deterministisk
  probabilities.py, questions.toml   Sannolikhetsfrågorna
  margins.py, candidates.py, regional.py, muni_mandates.py, backtest.py, extensions.py
  publish.py/.toml, storage.py, contracts.py, quality.py, text.py   Release, S3, scheman, kvalitetsgrind
  nowcast.py, nowcast_live.py, val_feed.py, valnatt.py, data_loader.py   Valnatten
  markets.py            Polymarket (extern jämförelse, aldrig modellinput)
  election.py, eu_*.py  EU-valet 2029
contracts/              Genererat av tools/gen_contracts.py: JSON Schema, TS-typer, constants.ts
                        (verbal_scale.json är handskriven källa)
web/                    Sajten: Astro 7 (statisk) + React-öar
data/                   Committad valdata (val.se), data/polls/, data/markets/. raw/ och cache/ är gitignored
tests/                  pytest; golden/ = Valmyndighetens officiella utfall
tools/                  gen_contracts, build_archive, fetch_golden, dump_seat_cases, parity_*
infra/                  Terraform för AWS (prod/staging) · deploy/nowcast/ = Fly-appen för valnatten
fetch_*.py              Uppdaterar data/ från val.se (körs sällan)
app.py                  Streamlit-labbet, bara UI ovanpå mandatorn_model
```

## Modellen i korthet

- **Aggregering:** Kalmanfilter per parti. Efter `BASELINE_ELECTION_DATE` släpps äldre mätningar och valresultatet
  2026 blir första observation (`_anchor_to_baseline`). Trendserien börjar augusti 2022 och hoppar på valdagen 2026.
- **Andelar** visas som andel av alla giltiga röster; övriga antas ligga på baslinjens 1,59 % (D21).
- **Valkretsar, kommuner, regioner:** uniform, nollsummerad sving på resultatet 2026 (`compute_national_swing`).
  Lokala partier hålls på 2026 års resultat.
- **Mandat (vallagen):** 310 fasta + 39 utjämning. Jämkad uddatalsmetod (1,2; 3; 5 …), spärr 4 % i landet eller 12 % i
  valkretsen, återföring vid överhäng, utjämningsmandat placeras med ojämkad metod (1; 3; 5 …).
- **Simulering:** 10 000 dragningar med horisontterm (`HORIZON_K`) fram till `NEXT_ELECTION` (2030-09-08).
  Punktprognosen gäller "om det vore val i dag"; sannolikheterna gäller valdagen 2030.
- **Block (D25):** Rödgröna (S, V, MP), Regeringspartierna (M, KD, L, C) och SD. Arkivet 2026 använder `BLOC_PARTIES_TIDO`.
- **Nowcast:** förändringen mot förra valet i räknade distrikt skrivs fram till oräknade; räknade distrikt ingår som de är
  (`nowcast_all_districts`, D27). Baslinje 2030:
  `data/baseline_districts_2026.csv.gz`, mappad med `align_baseline`. Drift: `docs/RUNBOOK.md`.

Kända begränsningar: lokal variation fångas inte, institutvikterna bygger på ett enda val, mätningar från samma
institut behandlas som oberoende, och 1 253 av 6 312 distrikt 2026 saknar jämförbart distrikt 2022.

## Köra lokalt

```bash
pip install -r requirements-dev.txt
pytest -q                                   # ~75 s; dela upp på filer för snabbare svar
ruff check mandatorn_model tests tools
python tools/gen_contracts.py --check

python -m mandatorn_model.publish --out dist-data --force      # release att bygga sajten mot
python -m mandatorn_model.eu_publish --out dist-data --force   # EU-sidorna kräver denna

cd web && npm ci
npx vitest run && npx astro check
npm run dev                                 # eller: npm run build (postbuild: sitemap, OG-bilder, budget)
```

`MANDATORN_RELEASE_DIR` pekar ut en annan release än `../dist-data`. Uppdatera valdata med
`fetch_election_2026.py`, `fetch_muni_cache.py` och `fetch_valnatt.py <år>` (`--baseline 2026` för nowcast-baslinjen).
Streamlit går inte att installera på Windows arm64 (pyarrow/httptools saknar byggen); allt annat fungerar.

## Viktigt vid ändringar

**Modellen**
- `sigma_process_per_day` finns i tre funktionssignaturer i `kalman.py` – ändra alla tre.
- Mandatkoden finns i Python (`vallag.py`) och TypeScript (`web/src/lib/seats.ts`) och ska ge identiskt resultat;
  golden tests i `tests/golden/` och `web/tests/` bevakar det.
- Efter ändring i `constants.py` eller `contracts.py`: kör `python tools/gen_contracts.py`. Kalla inte Pydantic-fält
  `title` – de försvinner i genereringen.
- Refaktorering som rör `app.py`: jämför med `tools/parity_capture.py` och `parity_compare.py`.

**Sajten**
- **Tal** formateras bara med `lib/text/grammar` (`formatNumber`, `formatInteger`) eller `lib/format`, som bygger på den.
  Aldrig `Intl`/`toLocaleString`: tecknen kan skilja mellan Node och webbläsare och ge hydreringsfel. Ett test
  kontrollerar att utdata är samma som `Intl` med `sv-SE`. Fältperioder: `fieldPeriod`.
- **Sannolikheter** visas med `displayPct`/`verbal`, aldrig 0 eller 100 %. Skalan: `contracts/verbal_scale.json`.
- **Startsidans två texter** (`nationalTodayIngress`, `nationalElectionIngress`) hålls isär: läget i dag och valet 2030
  nämns aldrig i samma mening, och varje block har högst tre meningar.
- **Färger (D26):** parti- och blockfärger kommer ur `constants.py`. De är valda för färgblindhet; ändra dem inte på
  känn. Använd inte partifärger som textfärg (gult och ljusblått klarar inte AA) – sätt en prick bredvid bläckfärgad text.
- **Diagram** (`TrendChart`, `LineChart`, `IntervalChart`): ytan sträcks i sidled och all text är HTML ovanpå
  (`lib/chart.ts`, `.plot` i global.css). Lägg inte `<text>` eller `<circle>` i dem – de blir utdragna.
- Ingen `<title>` i SVG inuti React-öar (React 19 tömmer den vid SSR); använd `aria-label`.
- Tabeller läggs i `.table-scroll`, som ger sidledsrullning och fast första kolumn på mobil.
- Siffror som ska uppdateras utan omladdning märks `data-live` eller `data-live-metric` (`lib/client/live.ts`).
- Tomma miljövariabler behandlas som osatta (`||`, inte `??`). Budget: 155 kB HTML per sida, 200 kB JS (gzip).
- Avsändare, modellversion och beräkningstid står i sidfoten (`Layout.astro`) och bara där (tekniska detaljer på `/status/`).

**Polymarket:** marknaderna gäller regeringsbildningen efter valet 2026, inte valet 2030. Nya marknader läggs till i
`EVENTS`/`COMPARISONS` i `markets.py`.
