# DECISIONS.md: fattade beslut

Varje punkt visar förslaget och beslutet, med datum. D1–D20 beslutades före ombyggnaden till statisk sajt hösten 2026, och texten beskriver läget då. Senare beslut kan ha ersatt delar av dem.

"Uppdraget" och koder som "PARITY A7" och "N1" syftar på två dokument från ombyggnaden som är borttagna. De finns kvar i historiken: `git show 7992fa7:mandatorn_rebuild_prompt.md` och `git show 7992fa7:docs/PARITY.md`.

---

## Efterfrågade i uppdraget

### D1. Kodlicens
**Förslag: MIT.** Kort, välkänd och kompatibel med att datan ligger under CC BY-NC 4.0, eftersom kod och data licensieras separat. Alternativet är Apache-2.0 om du vill ha ett uttryckligt patentskydd. AGPL-3.0 stoppar att någon kör en egen kommersiell kopia som tjänst, men skrämmer bort bidrag och medier som vill bygga in komponenter.
Repot `OliverRykatkin/H-H` är redan publikt men **saknar licensfil**. I dag betyder det "alla rättigheter förbehållna".
**Beslut:** ✅ Förslaget. (2026-10-01)

### D2. Domänstruktur
**Förslag:**
- `mandatorn.se`: sajten.
- `data.mandatorn.se`: releaser, manifest och `latest/`.
- `beta.mandatorn.se`: staging tills pariteten är godkänd.
- `lab.mandatorn.se`: Streamlit-labbet på Cloud Run, gärna bakom inloggning eller utan indexering.

DNS ligger i dag hos One.com. Antingen behålls One.com med CNAME/ALIAS mot CloudFront, eller så flyttas zonen till Route 53 (0,5 USD/månad, smidigare med Terraform). Apex-domänen `mandatorn.se` mot CloudFront kräver ALIAS/ANAME, som One.com troligen inte stöder. **Route 53 rekommenderas.**
Staging: samma AWS-konto, separata buckets och prefix (enklast), eller ett separat konto (renare isolering).
**Beslut:** ✅ Förslaget. (2026-10-01)

### D3. Verbal sannolikhetsskala
I dag (Simulering-fliken, rad ~4190): ≥95 / ≥70 / ≥30 / ≥5 %. Visas som ">95 %" och "<5 %".
Uppdragets förslag: <10 "Väldigt osannolikt", 10–40 "Osannolikt", 40–60 "Jämnt", 60–90 "Troligt", >90 "Väldigt troligt". Visas som "<1 %" och ">99 %".
**Förslag:** uppdragets skala, men med gränserna 0,10 / 0,35 / 0,65 / 0,90, så att "Jämnt" blir ett bredare och ärligare mittband. Gränsfall avrundas mot "Jämnt". Med 10 000 dragningar är upplösningen 0,01 %, så "<1 %" och ">99 %" fungerar.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D4. Fördröjning för publik nowcast
**Förslag:** 10 minuter för partnern under valnatten, som i uppdraget. Gäller från 20:00 till dess att 95 % av distrikten är räknade, sedan 0. Inställningen ligger i konfigurationen och kan sättas till 0 utan omdeploy.
**Beslut:** ✅ **Ingen fördröjning.** Nowcast-releaser publiceras direkt till alla, även partnern. Prefixet `partner/` och de signerade URL:erna byggs inte. Inställningen `nowcast.public_delay_seconds` finns kvar med standardvärdet 0, om behovet uppstår igen. (2026-10-01)

### D5. Hur länge dragningar sparas
**Förslag:**
- senaste releasen: alltid
- en release per dygn: 400 dagar
- valdagens release, och kvällen före: för alltid
- övriga: 7 dagar

Med ~300 kB per dragningsfil blir det under 150 MB per år.
**Beslut:** ✅ Förslaget. (2026-10-01)

---

## Nya beslut från inventeringen

### D6. Mandatreglerna: paritet med Streamlit eller med vallagen?
Uppdraget kräver noll avvikelse mot Streamlit, och att TS-porten ska följa vallagen. Den nuvarande koden avviker från vallagen på flera punkter (PARITY A1–A4, A10):
- 12 %-regeln saknas
- nationell divisor 1,2 i stället för 1,0
- utjämningsprocedur och placering per valkrets
- spärrbas bland 8 partier i stället för alla giltiga röster
- lika värden avgörs deterministiskt i stället för med lottning

Det går inte att uppfylla båda kraven. **Förslag:**
1. Fas 1 bryter ut koden med de nuvarande reglerna och visar noll avvikelse mot Streamlit.
2. En separat PR, `seats-vallag`, rättar reglerna, både i Python och i Streamlit-labbet. Det rör inte prognosmetoden, bara hur mandaten räknas. Den verifieras mot de officiella utfallen 2018, 2022 och 2026.
3. TS-porten byggs mot den rättade versionen.

Rättelsen är en ändring av modellen i snäv mening, så den kräver ditt uttryckliga godkännande.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D7. Opinionsinstitutens villkor
SwedishPolls är CC0. **Novus allmänna villkor** säger däremot att de "ber att få se text som publiceras" och förbehåller sig rätten att rätta. Det går inte att uppfylla för automatiska ingresser och `/institut/novus`. Villkoren för övriga institut (Verian, Demoskop, Ipsos, Indikator, Sentio, Infostat) har inte hittats.
**Förslag:** publicera partisiffror och aggregat som fakta med källa, men skriv till Novus innan `/institut/<slug>` och `institutsbias.csv` lanseras. Ett skriftligt OK i inkorgen räcker. Märk mätningsdata som "källa: respektive institut via SwedishPolls (CC0)".
**Beslut:** ✅ Förslaget. (2026-10-01)

### D8. Kandidatdata och GDPR
`latest/kandidater.csv` och `/kandidat/<slug>` innehåller namn, ålder, kön och hemkommun. Det är personuppgifter, även om de är allmänna handlingar. Valmyndighetens villkor förbjuder att data används så att enskilda personer röjs i strid med GDPR.
**Förslag:**
- Publicera namn, parti, valkrets, listplats och sannolikhet.
- **Inte** ålder eller hemkommun i öppna CSV-filer.
- Skriv en kort intresseavvägning (berättigat intresse: samhällsinformation om val) på `/integritet`.
- Ge en kontaktadress för begäran om rättelse.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D9. Kartdata
okfse/sweden-geojson har ingen licensfil ("Feel free to reuse"). Regionfilen bygger på ett repo som delvis använder OpenStreetMap (**ODbL, dela lika**), vilket kan krocka med CC BY-NC.
**Förslag:** byt till Lantmäteriets öppna gränsdata (CC0), förenklade till kommun-, region- och valkretsgränser och publicerade som egna vektorfiler (PMTiles eller GeoJSON) i releasen. Då är kartan inte längre beroende av GitHub.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D10. Kandidatlistor efter valet 2026
Prognosen gäller valet 2030, men det finns inga kandidatlistor för 2030 förrän 2030. **Förslag:** fram till dess visar kandidatsidorna **de som valdes 2026** (från Valmyndighetens `valda`, utfall) med en tydlig markering. `kandidater.csv` med sannolikheter aktiveras när listorna för 2030 publiceras. Alternativet är att använda listorna från 2026 som en approximation, vilket är missvisande.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D11. Nya beräkningar mot "modellen ska inte ändras"
Uppdraget förutsätter utdata som modellen inte producerar i dag (PARITY N1–N7):
- mandatfördelning per valkrets i simuleringen
- sannolikhet att bli invald
- institutsbias
- intervall för kommuner och regioner
- rekordval

Inget av det ändrar metoden (samma dragningar och samma mandatmotor), men det är ny kod. **Förslag:** godkänn N1–N5 och N7 som tillägg i fas 1 och 2. De bygger alla på att `allocate_all_mandates` körs per dragning, vilket tar ~10 s per release. N6 (historiska valresultat sedan 1970) läggs i fas 2.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D12. Arkiv för 2026
Inga releaser sparades före valet 2026. **Förslag:** räkna om historiken för `/arkiv/2026` med dagens kod och `reference_date` per dag. Märk den "rekonstruerad med modellversion X". Den visar då inte exakt vad sajten visade då. Alternativet är att börja arkivet med 2030.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D13. Diagrambibliotek i frontend
Plotly (~1 MB) spräcker JS-budgeten på 200 kB. **Förslag:** Observable Plot (~60 kB gz) eller egen SVG via d3-scale/d3-shape (~20 kB) för trend och intervall. uPlot för långa tidsserier om det behövs.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D14. Webbstatistik
**Förslag:** Plausible Cloud (EU-hostat, ~9 EUR/månad). Alternativet är självhostad Umami. Plausible kräver ingen drift.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D15. Övervakning utanför GitHub
Heartbeat-jobbet är självt ett schemalagt workflow och stängs av efter 60 dagar utan aktivitet. **Förslag:** publish-jobbet pingar Healthchecks.io (gratisnivån) efter varje lyckad körning. Utebliven ping i 30 timmar ger e-post.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D16. Var mätningarna kommer ifrån
Uppdraget säger att mätningar läggs in som PR mot `data/polls/`. I dag läses allt live från SwedishPolls. **Förslag:** SwedishPolls är primär källa via ett synk-jobb som öppnar en PR med diffen. Manuella PR:er för mätningar som SwedishPolls inte har (eller har sent). `data/polls/` innehåller en committad kopia, och det är den som är indata till modellen.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D17. Svingformeln för valkretsar (PARITY A7)
Valkretsvyerna använder rå sving, Regional-fliken nollsummerad. **Förslag:** behåll båda i fas 1 för paritet, och samordna till den nollsummerade i samma PR som D6.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D18. Metodtexter och inaktuella etiketter (PARITY A6)
**Förslag:** rätta dem i Streamlit nu, i en liten egen PR. Det gäller σ_proc 0,07 → 0,10, "mot 2022" → 2026, valkretsflikens "2022 (faktiskt)" och kandidattextens algoritmbeskrivning. Den nya sajtens `/om` skrivs om från grunden.
Sidhuvudets caption "*Nils Silverström — ett svenskt försök till FiveThirtyEight*": är det avsiktligt?
**Beslut:** ✅ Förslaget: texterna rättas i Streamlit. Captionen med "Nils Silverström" behålls oförändrad tills vidare. Frågan om den är avsiktlig har inte fått något uttryckligt svar. (2026-10-01)

### D19. Läckage i backtesten (PARITY A8)
**Förslag:** kalibrera institutsvikterna för backtest år X mot val X−4, så att 2026 testas med vikter från 2022 och 2022 med vikter från 2018. Det ändrar de backtest-siffror som visas, men inte prognosen.
**Beslut:** ✅ Förslaget. (2026-10-01)

### D20. Cloud Run efter lanseringen
Streamlit körs med `--min-instances 1`, vilket kostar ungefär 15–25 USD i månaden även utan trafik. **Förslag:** när den statiska sajten är live, sätt `min-instances 0` och flytta labbet till `lab.mandatorn.se`.
**Beslut:** ✅ Förslaget. (2026-10-01)

---

## Nya beslut från fas 1

### D21. Estimat mot valresultat på olika bas (PARITY A13)
Estimaten visas som andel bland de 8 riksdagspartierna (summerar till 100). Valresultatet är andel av alla giltiga röster (övriga ≈ 1,6 %). Kolumnen "förändring sedan valet" blandar därför två baser, och stora partier ser ~0,2 pp starkare ut än de är.
**Förslag:** visa estimaten som andel av alla röster, det vill säga omräknade med övriga på baslinjens nivå. Det är samma bas som mätningarna och valresultatet, och samma som spärren nu prövas mot. Alla visade andelar sjunker då med ~1,6 % relativt, men mandaten påverkas inte.
**Beslut:** ✅ Andel av alla giltiga röster, med övriga på baslinjevalets nivå (1,59 %). Gäller releaser, sajt och labbets tabell; mandaten påverkas inte. (2026-10-02)

### D22. Repo-inställning för automatiska PR:er
Synk-jobbet mot SwedishPolls (D16) behöver inställningen *Allow GitHub Actions to create and approve pull requests* (Settings → Actions → General). Den är avstängd i dag.
**Förslag:** slå på den.
**Beslut:** ✅ Påslagen via GitHub-API:t; synk-jobbet testkört. (2026-10-02)

### D23. Kartdata: Lantmäteriet kräver konto och är CC BY 4.0 (rättelse av D9)
D9 utgick från att Lantmäteriets gränser är CC0. Den öppna datan *Administrativ indelning* är licensierad **CC BY 4.0**: källan ska anges, men det krockar inte med CC BY-NC. Datan kan bara hämtas efter registrering på Geotorget.
**Förslag:** registrera ett konto och beställ *Administrativ indelning* (kommuner och län) som nedladdning. Jag förenklar den sedan till GeoJSON i releasen med attribution. Kartan (MapLibre-ön) är klar och aktiveras via `PUBLIC_GEO_KOMMUNER_URL`, `PUBLIC_GEO_REGIONER_URL` och `PUBLIC_GEO_ATTRIBUTION`.
**Beslut:** ✅ Kartan skippas tills vidare. MapLibre-ön finns kvar men aktiveras inte, och kommun- och regionsidorna visar tabeller. (2026-10-02)

### D24. Kontaktadresser
`/licens` och `/integritet` hänvisar till GitHub tills e-postadresser finns (`PUBLIC_LICENSE_EMAIL`, `PUBLIC_PRIVACY_EMAIL`). Vilka adresser ska användas?
**Beslut:** ✅ oliver.rykatkin@gmail.com för både licens och integritet, satt som repo-variablerna `PUBLIC_LICENSE_EMAIL` och `PUBLIC_PRIVACY_EMAIL`. (2026-10-02)

### D25. Block efter regeringsbildningen 2026
Riksdagen godkände Ulf Kristersson som statsminister 2026-11-30: 127 ja, 158 nej och 63 avstod. Regeringen består av M, KD, L och C och är en minoritetsregering. SD (62 mandat) avstod, står utanför regeringen och har inget avtal med den. S, V och MP röstade nej. Den gamla indelningen, Tidöpartierna (M+L+KD+SD) mot S+V+MP+C, stämmer inte längre.
**Beslut:** ✅ Tre block i visningsordning vänster → höger: **Rödgröna** (S, V, MP), **Regeringspartierna** (M, KD, L, C) och **SD**. Indelningen finns i `BLOC_PARTIES`/`BLOC_COLORS` i `constants.py`, och sajten får den via `gen_contracts`. "Egen majoritet" gäller bara flerpartiblocken. "Inget block" visas som *Inget block (SD vågmästare)*, eftersom SD:s mandat då avgör. Koalitionslistan har underlagen *Regeringen + SD* och *Rödgröna + C*, och Tidöpartierna finns kvar som alternativ. Frågorna `vansterunderlaget-storre` och `hogerunderlaget-storre` behåller sina id:n men gäller nu S+V+MP mot M+KD+L+C+SD. Två frågor har tillkommit: `regeringen-storre-an-rodgrona` och `sd-storre-an-regeringen`. Arkivet för valet 2026 visar Tidöerans block (`BLOC_PARTIES_TIDO`). Trendgrafen visar de nya blocken även bakåt i tiden. Polymarket-jämförelsen är avstängd, eftersom statsministermarknaden är avgjord. (2026-12-01)

### D26. Parti- och blockfärger som går att skilja åt
Under simulerad deuteranopi (Machado 2009, avstånd i OKLab × 100) var C och S nästan identiska (3), liksom de två blockfärgerna (4). Regeringspartiernas gröna låg dessutom nära C.
**Beslut:** ✅ C `#00856A`, V `#900427`, MP `#58B83A` och SD `#EBCB00`; M, L, KD och S är oförändrade. Block: Rödgröna `#a13691`, Regeringspartierna `#313349` och SD `#5f4011`, som inget parti använder. Minsta avståndet mellan två partier är nu 9 i normalt seende, protanopi och deuteranopi. Alla blockfärger klarar WCAG AA som text. Partifärger används aldrig som textfärg. (2026-12-26)

### D27. Nowcasten räknar med alla räknade distrikt
`compute_nowcast` (metoden från valprognos.se) ser bara distrikt som kan jämföras med förra valet: 80 % av distrikten 2026, 85 % 2022 och 65 % i EU-valet 2024. Räknade röster i övriga distrikt användes aldrig, så felet fanns kvar när allt var räknat. Valnatten 2026 slutade uppspelningen på 174–175 mandat, mot utfallet 176–173.
**Beslut:** ✅ `nowcast_all_districts`: räknade distrikt ingår som de är och bara de oräknade skattas. Oräknade ej jämförbara distrikt skattas med de räknade ej jämförbara distriktens andelar, vägda mot delta-metoden efter hur stor del av dem som räknats. Ingen brytpunkt behöver väljas. Medelfel per parti över natten (pe), före → efter: 2026 0,21 → 0,16, 2022 0,31 → 0,18, EU 2024 0,35 → 0,20. Alternativ som prövades: gradvis övergång till råräkningen (0,18 / 0,20 / 0,22). Metoden är vald efter valet 2026, vilket sägs på `/valnatt/`. (2026-12-26)

### D28. Streamlit-labbet tas bort
Sajten har ersatt labbet, och Cloud Run är avstängt sedan 2026-12-01.
**Beslut:** ✅ `app.py`, dess Dockerfile, inställningar och bilder, jämförelseskripten `parity_*` och modellkod som bara labbet använde är borttagna. `candidates.py` är kvar till kandidatlistorna för 2030 (D10). Ersätter D18 och D20. Koden finns i historiken: `git show 44e665b:app.py`. (2026-12-27)

### D29. MCP-server
AI-verktyg som stöder MCP ska kunna läsa prognosen och räkna mandat enligt vallagen.
**Beslut:** ✅ En första version för lokal testning i `mcp/`. Den läser bara den publicerade releasen, räknar inget eget utöver mandaten och återanvänder sajtens mandatkod. Varje svar anger datum, källa och licens. Publicering på AWS är ett eget steg och är inte beslutad. (2026-12-27)
