# MCP-server för Mandatorn

Låter Claude och andra AI-verktyg som stöder [MCP](https://modelcontextprotocol.io) läsa Mandatorns prognos. Servern läser den publicerade releasen på `data.mandatorn.se` och kan inte ändra något.

**Status:** första version för lokal testning. Den är inte publicerad.

## Verktyg

| Verktyg | Svarar på |
|---|---|
| `laget_i_dag` | Partiernas stöd och mandat om det vore val i dag |
| `trend_och_matningar` | Utvecklingen månad för månad och de senaste mätningarna |
| `sannolikheter` | Chansen för olika utfall i valet 2030 |
| `omrade` | Prognosen för en valkrets, kommun eller region |
| `rakna_mandat` | Egna röstandelar in, mandat enligt vallagen ut |
| `eu_valet_2029` | Prognosen för EU-valet |

## Prova lokalt

```bash
cd mcp
npm ci
npm run build
claude mcp add mandatorn -- node "$(pwd)/dist/stdio.mjs"
```

Starta en ny session i Claude Code och fråga till exempel "Vad händer med mandaten om MP får 3,9 procent?". `/mcp` visar om servern är ansluten. Ta bort den med `claude mcp remove mandatorn`.

`npm start` kör i stället servern över HTTP på `http://localhost:8787/mcp`, som den publika versionen skulle fungera. Den tar bara emot anrop från den egna datorn.

## Utveckla

```bash
npm run check && npm test
```

Testerna läser releasen i `../dist-data`. Skapa den med `python -m mandatorn_model.publish --out dist-data --force` och `python -m mandatorn_model.eu_publish --out dist-data --force`, eller peka ut en annan med `MANDATORN_DATA`.

- `src/tools.ts`: verktygen och svarstexterna
- `src/areas.ts`: namnsökning bland valkretsar, kommuner och regioner
- `src/release.ts`: hämtar, kontrollerar och cachar releasens filer
- Mandatberäkningen ligger i `web/src/lib/seats.ts` och `seatModel.ts` och delas med sajten.
