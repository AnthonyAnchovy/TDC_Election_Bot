"""The 2026 World Cup piece: Elo, the match model and the title odds hold together."""
import numpy as np
import pytest

from portfolio import worldcup as W


@pytest.fixture(scope="module")
def out():
    return W.run(n_sims=1500, seed=5)


def test_outcome_probabilities():
    p = W.outcome_probs(np.array([-400, 0, 400]), 0.2, 0.8)
    assert np.allclose(p.sum(1), 1)
    assert p[1, 0] == pytest.approx(p[1, 2])                    # an even match is symmetric
    assert p[2, 0] > p[1, 0] > p[0, 0]


def test_elo_factors():
    assert W.k_factor("FIFA World Cup") == 60 and W.k_factor("Friendly") == 20
    assert W.k_factor("FIFA World Cup qualification") == 40
    assert W.g_mult(1) == 1 and W.g_mult(2) == 1.5 and W.g_mult(3) == pytest.approx(14 / 8)


def test_every_match_scored_and_odds_add_up(out):
    assert len(out["matches"]) == 104 and out["champion"] == "Spain"
    for c in out["checkpoints"]:
        assert sum(c["odds"].values()) == pytest.approx(100, abs=1.0)
    assert set(out["checkpoints"][-1]["odds"]) == {"Spain", "Argentina"}
    assert out["scores"]["live"]["rps"] < out["scores"]["base"]["rps"]


def test_no_future_data_in_the_live_forecast(out):
    # the first match's ratings are the eve-of-tournament ratings: nothing from the tournament leaks in
    first = out["matches"][0]
    eve = {r["team"]: r["elo"] for r in out["elo_before"]}
    assert first["elo"] == [eve[first["home"]], eve[first["away"]]]
