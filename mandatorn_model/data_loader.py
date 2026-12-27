"""Ladda och normalisera Valmyndighetens valdistriktsdata för nowcasting.

Hämtar riksdagsvalet 2018 på distriktsnivå (baslinjen när valnatten 2022 spelas upp),
normaliserar till ett gemensamt schema och cachar som CSV. Schema:
    district_id (int64), total_valid_votes (int), votes_<P> (int) för
    P in PARTIES, eligible_voters (int)

Uppsamlingsdistrikt (utlands-/brevröster räknade efter valnatten) exkluderas.
"""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from mandatorn_model.nowcast import PARTIES

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
RAW_DIR = DATA_DIR / "raw"
CACHE_DIR = DATA_DIR / "cache"

SOURCES = {
    "r_2018": (
        "https://historik.val.se/val/val2018/statistik/2018_R_per_valdistrikt.xlsx",
        RAW_DIR / "r-2018-per-valdistrikt.xlsx",
    ),
}


def ensure_raw_files() -> None:
    """Ladda ner råfiler om de saknas lokalt."""
    import urllib.request

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    for key, (url, path) in SOURCES.items():
        if not path.exists():
            print(f"Hämtar {key} → {path.name}...")
            urllib.request.urlretrieve(url, path)


def load_2018_districts() -> pd.DataFrame:
    """Läs 2018 års slutgiltiga resultat på distriktsnivå.

    Returns:
        DataFrame med kolumner: district_id, total_valid_votes, eligible_voters,
        votes_M, votes_S, ..., votes_SD.

    district_id är konstruerat som: LÄNSKOD * 1e6 + KOMMUNKOD * 1e4 + VALDISTRIKTSKOD,
    vilket matchar 2022 års Valdistriktskod.
    """
    cache = CACHE_DIR / "r_2018_districts.csv"
    if cache.exists():
        return pd.read_csv(cache)

    ensure_raw_files()
    df = pd.read_excel(SOURCES["r_2018"][1], sheet_name="R antal")
    df.columns = [c.strip() for c in df.columns]

    df = df[df["VALDISTRIKTSKOD"] != 0].copy()
    df["district_id"] = (
        df["LÄNSKOD"] * 1_000_000
        + df["KOMMUNKOD"] * 10_000
        + df["VALDISTRIKTSKOD"]
    ).astype("int64")

    out = pd.DataFrame({"district_id": df["district_id"]})
    for p in PARTIES:
        out[f"votes_{p}"] = df[p].fillna(0).astype("int64").values
    out["total_valid_votes"] = df["RÖSTER GILTIGA"].astype("int64").values
    out["eligible_voters"] = df["RÖSTBERÄTTIGADE"].astype("int64").values

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    out.to_csv(cache, index=False)
    return out
