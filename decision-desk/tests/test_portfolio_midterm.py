"""The 2026 retrospective: the results file is complete and the scores hold together."""
import pytest

from portfolio import midterm


@pytest.fixture(scope="module")
def out():
    return midterm.run()


def test_results_cover_every_statewide_race():
    res = midterm.load_results()
    assert sum(1 for v in res.values() if v["office"] == "SEN") == 35
    assert sum(1 for v in res.values() if v["office"] == "GOV") == 36
    assert sum(1 for v in res.values() if v["office"] == "HOUSE") >= 420
    assert all(v["margin"] is not None for v in res.values() if v["office"] != "HOUSE")
    assert res["MN-SEN"]["winner"] == "D"                       # Minnesota's DFL counts as Democratic
    assert res["AK-AL"]["margin"] == pytest.approx(-2.8)        # ranked choice: the final round


def test_senate_seats_match_the_published_total(out):
    assert out["senate_seats"]["actual"] == 56                  # 54 D + 2 I after the election (Wikipedia)


def test_scores_are_sane(out):
    s = out["scores"]
    assert s["model"]["n"] == 71 and 0 < s["model"]["brier"] < 0.25
    assert s["polls"]["n"] == 14
    for name in ("model", "ratings", "Cook", "Sabato", "Silver"):
        assert 0 <= s[name]["accuracy"] <= 1
        assert sum(b["n"] for b in s[name]["calibration"]) == s[name]["n"]


def test_calls_are_checked_against_results(out):
    c = out["calls"]
    assert c["desk_calls"] > 100 and c["checked"] <= c["desk_calls"]
    assert all(w["retracted"] for w in c["wrong"])              # every wrong call was taken back on the night
