"""The Chicago forecast: internal consistency, not the numbers themselves."""
import copy

import numpy as np
import pytest

from portfolio import chicago_calibrate, chicago_model as M


@pytest.fixture(scope="module")
def out():
    return M.run(n_sims=1500, seed=7)


def test_probabilities_add_up(out):
    assert sum(c["p_win"] for c in out["candidates"]) == pytest.approx(100, abs=0.6)
    assert sum(c["p_first"] for c in out["candidates"]) == pytest.approx(100, abs=0.6)
    assert sum(c["p_top2"] for c in out["candidates"]) == pytest.approx(200, abs=1.2)
    for c in out["candidates"]:
        assert c["p_win"] <= c["p_top2"] + 0.1 and c["p_first"] <= c["p_top2"] + 0.1
        assert c["share"]["p10"] <= c["share"]["median"] <= c["share"]["p90"]


def test_same_seed_same_answer():
    a, b = M.run(n_sims=500, seed=3), M.run(n_sims=500, seed=3)
    assert [c["p_win"] for c in a["candidates"]] == [c["p_win"] for c in b["candidates"]]


def test_ward_shares_add_back_to_the_city():
    rng = np.random.default_rng(0)
    w = M.ward_inputs()
    keys = [c["key"] for c in M.load_field()["candidates"]]
    a = M.ward_effects(keys, w)
    p = rng.dirichlet(np.ones(len(keys)), size=20)
    eps = rng.standard_normal((20, len(keys), len(w["wards"]))) * M.WARD_SD
    alive = np.ones((20, len(keys)), bool)
    s = M.spread_to_wards(p, a, w["turnout"], eps, alive)
    tw = w["turnout"] / w["turnout"].sum()
    assert np.allclose(s.sum(1), 1)
    assert np.allclose((s * tw).sum(-1), p, atol=2e-3)


def test_fifty_wards_and_four_blocs():
    w = M.ward_inputs()
    assert w["wards"] == list(range(1, 51))
    assert set(w["bloc"]) == {0, 1, 2, 3}
    assert w["turnout"].sum() == pytest.approx(557422)          # every 2023 runoff vote landed in a 2023-map ward


def test_a_candidate_off_the_ballot_never_wins():
    field = copy.deepcopy(M.load_field())
    for c in field["candidates"]:
        if c["key"] == "GIANNOULIAS":
            c["p_on_ballot"] = 0.0
    out = M.run(field=field, n_sims=800, seed=1)
    g = next(c for c in out["candidates"] if c["key"] == "GIANNOULIAS")
    assert g["p_win"] == 0 and g["p_first"] == 0
    assert sum(c["p_win"] for c in out["candidates"]) == pytest.approx(100, abs=0.6)


def test_no_polls_falls_back_to_the_prior():
    out = M.run(polls=[], n_sims=500, seed=2)
    assert all(c["inputs"]["poll"] is None and c["inputs"]["center"] == c["inputs"]["prior"] for c in out["candidates"])


def test_calibration_is_sane():
    cal = chicago_calibrate.fit(chicago_calibrate.misses())
    assert cal["polls"] >= 30
    assert 0.1 < chicago_calibrate.sd(7, 0.1, cal) < chicago_calibrate.sd(150, 0.3, cal) < 2.0
