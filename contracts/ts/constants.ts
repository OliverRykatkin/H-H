/* Genererad av tools/gen_contracts.py ur mandatorn_model/constants.py — redigera inte för hand. */
export const PARTIES = ["M", "L", "C", "KD", "S", "V", "MP", "SD"] as const;
export type Party = (typeof PARTIES)[number];
export const PARTY_NAMES: Record<string, string> = {"M": "Moderaterna", "L": "Liberalerna", "C": "Centerpartiet", "KD": "Kristdemokraterna", "S": "Socialdemokraterna", "V": "Vänsterpartiet", "MP": "Miljöpartiet", "SD": "Sverigedemokraterna", "O": "Övriga"};
export const PARTY_COLORS: Record<string, string> = {"M": "#52BDEC", "L": "#006AB3", "C": "#009933", "KD": "#000077", "S": "#E8112D", "V": "#AF0000", "MP": "#83CF39", "SD": "#DDDD00", "O": "#AAAAAA"};
export const BLOC_PARTIES: Record<string, Party[]> = {"Rödgröna": ["S", "V", "MP"], "Regeringspartierna": ["M", "KD", "L", "C"], "SD": ["SD"]};
/** Blockfärger, i visningsordning vänster → höger (samma som BLOC_PARTIES). */
export const BLOC_COLORS: Record<string, string> = {"Rödgröna": "#c2405f", "Regeringspartierna": "#1f8f78", "SD": "#857200"};
export const BLOCS_SINCE = "2026-11-30";
export const NO_MAJORITY = "Inget block";
export const BLOC_PARTIES_TIDO: Record<string, Party[]> = {"Vänsterblocket": ["S", "V", "MP", "C"], "Högerblocket": ["M", "L", "KD", "SD"]};
export const COALITIONS: Record<string, Party[]> = {"Regeringen (M + KD + L + C)": ["M", "KD", "L", "C"], "Regeringen + SD": ["M", "KD", "L", "C", "SD"], "Rödgröna (S + V + MP)": ["S", "V", "MP"], "Rödgröna + C (S + V + MP + C)": ["S", "V", "MP", "C"], "Tidöpartierna (M + KD + L + SD)": ["M", "KD", "L", "SD"], "S + MP + C": ["S", "MP", "C"], "Mittenblock (S + C + L)": ["S", "C", "L"], "Storkoalition (S + M)": ["S", "M"]};
export const CONSTITUENCIES: Record<string, { seats: number }> = {"Stockholms stad": {"seats": 29}, "Stockholms län": {"seats": 41}, "Uppsala": {"seats": 12}, "Södermanland": {"seats": 9}, "Östergötland": {"seats": 14}, "Jönköping": {"seats": 11}, "Kronoberg": {"seats": 6}, "Kalmar": {"seats": 7}, "Gotland": {"seats": 2}, "Blekinge": {"seats": 5}, "Malmö": {"seats": 10}, "Skåne V": {"seats": 9}, "Skåne S": {"seats": 12}, "Skåne N/Ö": {"seats": 10}, "Halland": {"seats": 10}, "Göteborg": {"seats": 18}, "VG Västra": {"seats": 11}, "VG Norra": {"seats": 8}, "VG Södra": {"seats": 7}, "VG Östra": {"seats": 8}, "Värmland": {"seats": 9}, "Örebro": {"seats": 9}, "Västmanland": {"seats": 8}, "Dalarna": {"seats": 9}, "Gävleborg": {"seats": 9}, "Västernorrland": {"seats": 7}, "Jämtland": {"seats": 4}, "Västerbotten": {"seats": 8}, "Norrbotten": {"seats": 8}};
export const TOTAL_SEATS = 349;
export const THRESHOLD = 4.0;
export const BASELINE_YEAR = 2026;
export const BASELINE_ELECTION_DATE = "2026-09-13";
export const NEXT_ELECTION_YEAR = 2030;
export const NEXT_ELECTION_DATE = "2030-09-08";
export const VERBAL_SCALE = {"_doc": "Verbal sannolikhetsskala (DECISIONS D3). Enda källan — läses av mandatorn_model/text.py och web/. Gränser: p < below → etikett; sista steget gäller resten. Mittbandet är slutet på båda sidor (0,35 och 0,65 ger 'Jämnt').", "steps": [{"below": 0.1, "label": "Väldigt osannolikt"}, {"below": 0.35, "label": "Osannolikt"}, {"atMost": 0.65, "label": "Jämnt"}, {"atMost": 0.9, "label": "Troligt"}, {"label": "Väldigt troligt"}], "display": {"min": 0.01, "max": 0.99, "belowMin": "<1 %", "aboveMax": ">99 %"}};
