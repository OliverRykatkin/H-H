"""Enhetstester för nowcast-modulen.

Verifierar matematiken på syntetiska data där svaret kan handräknas.
"""
from __future__ import annotations

import pandas as pd
import pytest

from mandatorn_model.nowcast import (
    PARTIES,
    compute_nowcast,
    modified_sainte_lague,
    nowcast_all_districts,
    project_mandates,
    simulate_election_night,
)

TWO_PARTIES = ["A", "B"]


def make_districts(rows: list[tuple]) -> pd.DataFrame:
    """Hjälpfunktion: (district_id, votes_A, votes_B) → DataFrame."""
    df = pd.DataFrame(rows, columns=["district_id", "votes_A", "votes_B"])
    df["total_valid_votes"] = df["votes_A"] + df["votes_B"]
    return df


def test_zero_coverage_returns_baseline():
    """Vid 0% täckning ska prognosen vara identisk med baslinjen."""
    baseline = make_districts(
        [(i, 60, 40) if i < 3 else (i, 40, 60) for i in range(6)]
    )
    counted = baseline.iloc[0:0]

    result = compute_nowcast(counted, baseline, parties=TWO_PARTIES)

    assert result["coverage"] == 0.0
    assert result["A"] == pytest.approx(0.5)
    assert result["B"] == pytest.approx(0.5)
    assert result["deltas"] == {"A": 0.0, "B": 0.0}


def test_full_coverage_returns_actual():
    """Vid 100% täckning ska prognosen vara identisk med faktiskt resultat."""
    baseline = make_districts([(i, 60, 40) for i in range(4)])
    actual = make_districts([(i, 30, 70) for i in range(4)])

    result = compute_nowcast(actual, baseline, parties=TWO_PARTIES)

    assert result["coverage"] == 1.0
    assert result["A"] == pytest.approx(0.30)
    assert result["B"] == pytest.approx(0.70)


def test_uniform_delta_recovers_truth_exactly():
    """Om delta är uniformt över alla distrikt ska prognosen vara exakt sann
    redan vid mycket låg täckning. Det är hela poängen med metoden.

    Setup: 6 distrikt, 100 röster vardera.
      - Distrikt 0-2: baseline A=60% B=40%
      - Distrikt 3-5: baseline A=40% B=60%
      - I aktuellt val: A tappar 5pp uniformt över alla distrikt.
        → 0-2: A=55%, 3-5: A=35%
      - Distrikt 0,1 räknas tidigt (33% täckning) — råräkningen ger A=55%
        men sanningen är (55+55+55+35+35+35)/6 = 45%.

    Förväntat: nowcast ska ge exakt 45% trots biaserade räknade distrikt.
    """
    baseline = make_districts(
        [(0, 60, 40), (1, 60, 40), (2, 60, 40), (3, 40, 60), (4, 40, 60), (5, 40, 60)]
    )
    counted = make_districts([(0, 55, 45), (1, 55, 45)])

    result = compute_nowcast(counted, baseline, parties=TWO_PARTIES)

    assert result["A"] == pytest.approx(0.45)
    assert result["B"] == pytest.approx(0.55)
    assert result["deltas"]["A"] == pytest.approx(-0.05)
    assert result["coverage"] == pytest.approx(2 / 6)


def test_raw_count_is_biased_when_counting_order_correlates_with_demographics():
    """Råräkningen ska vara biaserad i samma setup som test ovan.
    Detta validerar att vi mäter rätt jämförelseproblem.
    """
    counted = make_districts([(0, 55, 45), (1, 55, 45)])
    total = counted["total_valid_votes"].sum()
    raw_share_a = counted["votes_A"].sum() / total

    assert raw_share_a == pytest.approx(0.55)
    assert abs(raw_share_a - 0.45) == pytest.approx(0.10)


def test_simulate_election_night_returns_expected_schema():
    """Simuleringen ska producera rader för alla (coverage, party)-par."""
    baseline = make_districts([(i, 60, 40) for i in range(10)])
    actual = make_districts([(i, 55, 45) for i in range(10)])

    df = simulate_election_night(
        actual,
        baseline,
        counting_order=list(range(10)),
        coverage_levels=[0.1, 0.5, 1.0],
        parties=TWO_PARTIES,
    )

    assert set(df.columns) == {
        "coverage",
        "party",
        "raw_share",
        "nowcast_share",
        "true_share",
        "raw_error",
        "nowcast_error",
    }
    assert len(df) == 3 * 2
    assert (df["nowcast_error"] <= df["raw_error"] + 1e-9).all()


def test_simulate_nowcast_beats_raw_with_biased_counting_order():
    """Om räkningsordningen korrelerar med distriktsegenskaper ska
    nowcast slå råräkningen vid låg täckning.
    """
    baseline_rows = [(i, 60, 40) for i in range(5)] + [
        (i, 40, 60) for i in range(5, 10)
    ]
    actual_rows = [(i, 55, 45) for i in range(5)] + [
        (i, 35, 65) for i in range(5, 10)
    ]
    baseline = make_districts(baseline_rows)
    actual = make_districts(actual_rows)
    counting_order = list(range(10))

    df = simulate_election_night(
        actual,
        baseline,
        counting_order=counting_order,
        coverage_levels=[0.1, 0.3, 0.5],
        parties=TWO_PARTIES,
    )

    a_rows = df[df["party"] == "A"]
    assert (a_rows["nowcast_error"] < a_rows["raw_error"]).all()


def test_missing_district_in_baseline_raises():
    """Om ett räknat distrikt-ID saknas i baslinjen ska vi få ett tydligt fel."""
    baseline = make_districts([(0, 60, 40), (1, 60, 40)])
    counted = make_districts([(99, 50, 50)])

    with pytest.raises(ValueError, match="saknas i baslinjen"):
        compute_nowcast(counted, baseline, parties=TWO_PARTIES)


def test_missing_schema_column_raises():
    bad = pd.DataFrame({"district_id": [1], "total_valid_votes": [100]})

    with pytest.raises(ValueError, match="saknar kolumner"):
        compute_nowcast(bad, bad, parties=TWO_PARTIES)


def test_sainte_lague_known_case():
    """Modifierad Sainte-Laguë: 100 mandat, 50/30/20 → 50/30/20 ungefär."""
    votes = {"A": 0.50, "B": 0.30, "C": 0.20}
    seats = modified_sainte_lague(votes, n_seats=100, first_divisor=1.0)
    assert sum(seats.values()) == 100
    assert seats["A"] > seats["B"] > seats["C"]


def test_project_mandates_applies_threshold():
    """Partier under 4% ska inte få mandat."""
    nowcast = {"M": 0.20, "S": 0.30, "V": 0.10, "SD": 0.20, "L": 0.03, "C": 0.05, "MP": 0.03, "KD": 0.09}
    mandates = project_mandates(nowcast)

    assert mandates["L"] == 0
    assert mandates["MP"] == 0
    assert sum(mandates.values()) == 349
    assert mandates["S"] > mandates["M"]


# ── nowcast_all_districts (D27) ─────────────────────────────────────────────

def _d(rows):
    return pd.DataFrame(rows, columns=["district_id", "total_valid_votes", "votes_A", "votes_B"])


def test_alla_distrikt_nar_allt_ar_raknat_ar_det_raraknat():
    """Distrikt utan jämförelse (3) räknas med: inget kvarstående fel när allt är räknat."""
    base = _d([(1, 100, 50, 50), (2, 100, 40, 60)])
    counted = _d([(1, 100, 60, 40), (2, 100, 50, 50), (3, 200, 20, 180)])
    r = nowcast_all_districts(counted, base, 3, TWO_PARTIES)
    assert r["A"] == pytest.approx(130 / 400)
    assert r["coverage"] == pytest.approx(1.0)


def test_alla_distrikt_utan_ojamforbara_ar_delta_metoden():
    base = _d([(1, 100, 50, 50), (2, 300, 90, 210)])
    counted = _d([(1, 100, 60, 40)])
    r, old = nowcast_all_districts(counted, base, 2, TWO_PARTIES), compute_nowcast(counted, base, TWO_PARTIES)
    assert r["A"] == pytest.approx(old["A"]) and r["coverage"] == pytest.approx(0.25)


def test_alla_distrikt_skattar_ojamforbara_glidande():
    """Hälften av de ojämförbara räknade: resten får medelvärdet av deras andel och delta-metodens."""
    base = _d([(1, 100, 50, 50)])
    counted = _d([(1, 100, 50, 50), (2, 100, 10, 90)])
    r = nowcast_all_districts(counted, base, 3, TWO_PARTIES)
    assert r["A"] == pytest.approx((50 + 10 + 100 * (0.5 * 0.5 + 0.5 * 0.1)) / 300)
    assert r["A"] + r["B"] == pytest.approx(1.0)


def test_alla_distrikt_kantfall():
    base = _d([(1, 100, 50, 50), (2, 100, 30, 70)])
    assert nowcast_all_districts(base.iloc[:0], base, 3, TWO_PARTIES)["A"] == pytest.approx(0.4)
    only_other = nowcast_all_districts(_d([(9, 100, 80, 20)]), base, 3, TWO_PARTIES)
    assert only_other["A"] == pytest.approx((80 + 200 * 0.4) / 300)


def test_valnatten_2026_ratt_majoritet_och_lagre_fel():
    """Regression: från 21.50 har S+V+MP+C egen majoritet, som i slutresultatet (176–173)."""
    from datetime import datetime

    from mandatorn_model.seats import allocate_all_mandates
    from mandatorn_model.valnatt import _load_valnatt_2026, _valnatt_state, _valnatt_times

    df = _load_valnatt_2026()
    states = {t: _valnatt_state(df, t) for t in _valnatt_times()}
    for t, s in states.items():
        if t >= datetime(2026, 9, 13, 21, 50):
            seats = allocate_all_mandates({p: s["nowcast"][p] * 100 for p in PARTIES})["total"]
            assert sum(seats[p] for p in ("S", "V", "MP", "C")) >= 175, t
    assert sum(s["mae_nowcast"] for s in states.values()) / len(states) < 0.17
    assert states[max(states)]["mae_nowcast"] < 0.07
