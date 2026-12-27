# ARCHITECTURE.md: så är Mandatorn byggd

Beslut står i `DECISIONS.md`, antaganden i `ASSUMPTIONS.md` och filstrukturen i `CLAUDE.md`.

```
                    ┌──────────────── GitHub (publikt repo) ─────────────────┐
  SwedishPolls ─────┤ sync-polls.yml → data/polls/Polls.csv på main          │
  Valmyndigheten ───┤ fetch_*.py (manuellt efter val)                        │
                    │ publish.yml: kvalitetsgrind → modell → release → sajt  │
                    └─────────────┼ OIDC-roll (ingen nyckel i repot) ────────┘
                                  ▼
   S3 eu-north-1:  site-bucket            data-bucket
                   (Astro-bygget)         files/<sha256>…, releases/<id>/…, manifest.json, latest/…
                                  ▼ OAC (ingen publik S3)
   CloudFront:     mandatorn.se           data.mandatorn.se
                                  ▼
   Webbläsare:     förrenderad HTML ──hämtar──► manifest.json ──► hashade JSON-filer (SHA-256 kontrolleras)
```

Streamlit-labbet (`app.py`) importerar samma modellpaket, men den publika sajten är inte beroende av det.

## Releaser

`python -m mandatorn_model.publish` kör modellen och skriver en release. Alla JSON-filer valideras mot kontrakten (`mandatorn_model/contracts.py`) och skrivs kanoniskt: sorterade nycklar och fyra decimaler.

| Fil | Innehåll |
|---|---|
| `national.json`, `timeseries.json`, `polls.json`, `institutes.json` | läget i dag, trenden, mätningarna och institutens vikter |
| `mandates.json`, `margins.json`, `seat_model.json` | mandatprognosen, marginalerna och underlaget för scenarier i webbläsaren |
| `simulation.json`, `probabilities.json` | simuleringarna och sannolikhetsfrågorna |
| `valkrets/`, `kommun/`, `region/` | en fil per område |
| `elected/`, `results/`, `backtest/`, `archive/`, `valnatt/2026/` | invalda, valresultat, backtest, arkiv och uppspelningen av valnatten |
| `open/` | öppen data, som också läggs under `latest/` |

- **Release-id** är SHA-256 över filindexet. Samma indata, referensdatum, seed och modellversion ger samma id, även mellan Linux och Windows. Därför är pipelinens beroenden låsta i `requirements-pipeline.txt`.
- **Manifestet** (`manifest.json`) pekar ut releasens filer med storlek och hash. Det ska vara mindre än 100 kB och är i dag runt 85 kB. Tillkommer en sida per kandidat måste filindexet delas upp. Ett test bevakar gränsen.
- **Referensdatumet** avrundas till dygnets början (ASSUMPTIONS A-11).
- **EU-valet** har en egen kedja under `eu2029/`, se `EU2029.md`.

## Datalagret

```
data-bucket/
  files/<sha256>.<ext>          # innehållsadresserat, ändras aldrig, återanvänds mellan releaser
  releases/<release-id>/manifest.json
  releases/index.json
  manifest.json                 # pekaren, skrivs sist
  latest/*                      # stabila adresser för öppen data
  status.json                   # senaste körning
```

- **Cache:** `files/*` får cachas i ett år. Pekarna cachas 5 sekunder i CloudFront och inte alls i webbläsaren. `latest/*` cachas i 60 sekunder i CloudFront och 5 minuter i webbläsaren.
- **Ordning:** filerna skrivs först och `manifest.json` sist, så att bytet till en ny release sker i ett steg.
- **Rättelse:** en ny release publiceras och den gamlas manifest får `supersededBy`. Händelsen loggas i `CHANGELOG-data.md`.
- **Dragningar (D5):** varje release sparas i 7 dagar, dygnets första i 400 dagar (`draws-daily/`) och valdagens och dagen före för alltid (`draws-election/`).
- **Adapter:** all lagring går genom `mandatorn_model/storage.py`, med `LocalStorage` och `S3Storage`. En annan S3-kompatibel leverantör behöver en annan endpoint och en annan `invalidate`.

## Sajten (`web/`)

- Astro läser den senaste releasen vid bygget och förrenderar alla sidor. React-öar används bara där något är interaktivt.
- Klienten hämtar `manifest.json`. Finns en nyare release hämtas filerna, kontrolleras mot hashen och uppdaterar siffrorna på plats.
- Mandatfördelningen finns också i TypeScript (`web/src/lib/seats.ts`) och testas mot samma facit som Python-koden (`tests/golden/`).
- Efter bygget skapar `scripts/postbuild.mjs` sitemap och delningsbilder och kontrollerar prestandabudgeten. Ikonerna ritas med `scripts/favicon.mjs`.
- Kartan (`MapView.tsx`) är byggd men avstängd (D23).

## GitHub Actions

| Workflow | När | Vad |
|---|---|---|
| `ci.yml` | push och PR | lint, tester, kontrakt, typkontroll, bygge, Lighthouse och Terraform-validering |
| `publish.yml` | push till `main` som rör modell, data eller sajt, dagligen 04:17 UTC och manuellt | kvalitetsgrind, modell, release, EU-release, bygge och uppladdning. Flaggas något publiceras inget och ett issue öppnas. |
| `sync-polls.yml` | var tredje timme | hämtar SwedishPolls, checkar in ändringar och startar publiceringen |
| `sync-markets.yml` | var sjätte timme | hämtar Polymarket |
| `heartbeat.yml` | dagligen 08:07 UTC | öppnar ett issue om publiceringen har stannat |
| `valnatt-sim.yml` | den 3:e varje månad och manuellt | spelar upp valnatten 2026 och EU-valnatten 2024 |

GitHub stänger av schemalagda workflows efter 60 dagar utan aktivitet. Därför kan `publish.yml` också pinga Healthchecks.io (D15, hemligheten `HEALTHCHECK_URL`).

## Nowcast

- **Tjänst:** `mandatorn_model/nowcast_live.py` körs som Fly-appen `mandatorn-nowcast` (region `arn`, `deploy/nowcast/`). Den gör följande i en loop:
  1. Läser `index.md5`. Har den preliminära RD-filen ändrats hämtas den och verifieras med md5.
  2. Kör `nowcast_all_districts` (DECISIONS D27) och mandaten enligt vallagen.
  3. Publicerar en release med `mode: nowcast` direkt till det publika manifestet. Ingen fördröjning (DECISIONS D4).
- **Releasen** bygger vidare på senaste prognosreleasen: samma filer plus `nowcast.json` (kontrakt `NowcastLive`). Sajtens övriga sidor fungerar därför hela natten. Klienten pollar manifestet var 45:e sekund i nowcast-läge.
- **Baslinjen** är förra valets slutresultat per distrikt (`data/baseline_districts_<år>.csv.gz`). Den mappas till nya distrikt via `valdistriktskodForegaendeVal`: sammanslagningar summeras och delningar fördelas lika.
- **Fel:** om Valmyndigheten inte svarar ligger senaste giltiga release kvar och `status.json` får `feedOk: false`.
- **AWS-åtkomst** sker via Fly-OIDC (`infra/fly_oidc.tf`), utan långlivade nycklar.
- **Simulatorn** (`ReplaySource`) spelar upp valnätterna 2022 och 2026 i verklig rapporteringsordning. Den är integrationstest (`tests/test_nowcast_live.py`, workflowen *Valnatt-simulator*) och demo. EU-valet 2024 spelas upp på samma sätt, se `EU2029.md`.
- **Drift under natten:** `docs/RUNBOOK.md`.

## Kostnad på valnatten

Uppskattningen bygger på AWS publika priser enligt min kunskap och måste verifieras i AWS Pricing Calculator innan budgeten sätts. CloudFronts gratisnivå (1 TB och 10 miljoner förfrågningar per månad) antas gälla.

| Scenario | Antagande | Kostnad per månad |
|---|---|---|
| Normal månad | 50 000 sidvisningar × ~400 kB inklusive data, ~30 förfrågningar per visning | ~20 GB, 1,5 miljoner förfrågningar. Inom gratisnivån. S3 under 1 USD, Route 53 0,5 USD om det används. **≈ 1–2 USD** |
| Valnatt | 500 000 besökare som pollar manifestet var 30:e sekund i 4 timmar = 240 anrop var, plus ~1 MB data var | 120 miljoner förfrågningar ≈ 110 miljoner över gratisnivån × ~0,012 USD/10 000 ≈ **130 USD**. ~1,5 TB ≈ 0,5 TB × ~0,085 USD/GB ≈ **45 USD**. **≈ 175 USD för natten** |
| Valnatt med polling var 60:e sekund | samma | **≈ 110 USD** |
| Fly.io-ingest | shared-cpu-1x, 256 MB, på under valperioden | **≈ 2–5 USD** |

Den största kostnaden på valnatten är antalet förfrågningar mot manifestet, inte datamängden. Två åtgärder sänker den: polla var 60:e sekund, och låt manifestet cachas `s-maxage=5`. Det minskar inte antalet förfrågningar mot kanten men skyddar S3. Klienten ska dessutom sluta polla när fliken är dold (`document.visibilityState`).

## Datakällor och licenser

Inventerat 2026-10-01. Ingen av källorna kräver dela lika eller förbjuder vidarepublicering av siffrorna.

| Källa | Används till | Villkor |
|---|---|---|
| MansMeg/SwedishPolls | opinionsmätningarna | CC0. Institutens egna villkor: se D7. |
| Valmyndigheten, resultatfiler | baslinje, kommun- och regionval, valnatten | Fri användning, källan ska anges |
| Valmyndigheten, kandidatdata | kandidater och invalda | Fri användning med angiven källa. Personuppgifter: se D8. |
| okfse/sweden-geojson | kommunernas och regionernas namn i labbet | Ingen licensfil. Används inte för kartor på sajten (D9, D23). |
| Polymarket | extern jämförelse, aldrig indata till modellen | – |
