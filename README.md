# Mandatorn

Mandatorn väger samman svenska opinionsmätningar och räknar ut en mandatprognos inför riksdagsvalet 2030, för hela landet och för varje valkrets, kommun och region. Sajten har också en prognos för EU-valet 2029 och en nowcast för valnatten.

- **Sajten:** [mandatorn.se](https://mandatorn.se)
- **Metoden:** [mandatorn.se/om](https://mandatorn.se/om/)
- **Öppen data:** [mandatorn.se/data](https://mandatorn.se/data/)

## Så hänger det ihop

```
SwedishPolls ──▶ data/polls/Polls.csv ──▶ kvalitetsgrind ▶ modell ▶ release (S3) ▶ Astro-bygge ▶ CloudFront
```

| Del | Innehåll |
|---|---|
| `mandatorn_model/` | Modellen och publiceringen (Python) |
| `contracts/` | JSON Schema och TypeScript-typer, genererade ur modellen |
| `web/` | Sajten (Astro och React) |
| `data/` | Mätningar och valresultat som modellen läser |
| `infra/` | AWS-resurserna som Terraform |
| `deploy/nowcast/` | Valnattens live-tjänst på Fly.io |
| `app.py` | Streamlit-labbet för egna prototyper, inte den publika sajten |

Mer finns i `docs/`: [arkitektur](docs/ARCHITECTURE.md), [beslut](docs/DECISIONS.md), [antaganden](docs/ASSUMPTIONS.md), [valnatten steg för steg](docs/RUNBOOK.md) och [EU-valet 2029](docs/EU2029.md).

## Köra lokalt

```bash
git clone https://github.com/OliverRykatkin/H-H.git Riksdagsprediction
cd Riksdagsprediction
pip install -r requirements-dev.txt
pytest

# Releaser att bygga sajten mot
python -m mandatorn_model.publish --out dist-data --force
python -m mandatorn_model.eu_publish --out dist-data --force

cd web && npm ci
npm run dev                          # http://localhost:4321
npx vitest run && npx astro check
npm run build                        # hela sajten i dist/, med prestandabudget
```

Samma indata, referensdatum och seed ger samma release-id. En tidigare dag återskapas med `--reference-date 2026-10-01`.

Labbet startas med `streamlit run app.py`.

## Drift

**Publicering.** En push till `main` som rör modellen, datan eller sajten publicerar mandatorn.se. Dessutom körs publiceringen varje dag.

**Nya mätningar.** Jobbet *Synka mätningar från SwedishPolls* hämtar nya mätningar var tredje timme, checkar in dem på `main` och startar publiceringen. En mätning som saknas där läggs till som en rad i `data/polls/Polls.csv`.

**Flaggad körning.** Hittar kvalitetsgrinden något (orimlig summa, fältperiod i framtiden, stort hopp mot institutets förra mätning, dubblett) publiceras inget, och ett issue öppnas. Godkänn genom att lägga till flaggans id i `data/polls/quality_ack.txt`, eller kör *Publicera* manuellt med `force`.

**Rätta en release.** Releaser raderas aldrig. Rätta indata, kör *Publicera* manuellt med `supersedes = <gammalt release-id>` och logga rättelsen i `CHANGELOG-data.md`.

**Rulla tillbaka.** Kommandot pekar om manifestet till en tidigare release:

```bash
python -m mandatorn_model.publish --out s3://<data-bucket> --distribution-id <id> --rollback <release-id>
```

**Valnatten.** Följ [docs/RUNBOOK.md](docs/RUNBOOK.md). **AWS:** se [infra/README.md](infra/README.md).

## Källor

- **Opinionsmätningar:** [MansMeg/SwedishPolls](https://github.com/MansMeg/SwedishPolls) (CC0), med respektive institut som ursprung
- **Valresultat, invalda och valnattens räkning:** [Valmyndigheten](https://www.val.se)

Mandatorn är en oberoende statistisk modell. Prognosen är osäker och är inte ett officiellt valresultat.

## Licens

Kod: MIT (se `LICENSE`). Publicerad data: CC BY-NC 4.0; kommersiell licens tecknas separat, se [mandatorn.se/licens](https://mandatorn.se/licens/).
