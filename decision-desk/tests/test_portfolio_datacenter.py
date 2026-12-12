"""The data center tool's inputs: the EIA extracts are sane and the build carries them through unchanged."""
import pytest

from portfolio import datacenter


@pytest.fixture(scope="module")
def out():
    return datacenter.build()


def test_us_totals_are_plausible(out):
    assert 3800 < out["us"]["twh"] < 4500            # U.S. retail sales, TWh a year
    assert 9000 < out["us"]["res_kwh"] < 12000       # kWh per residential customer a year


def test_every_utility_and_state_is_usable(out):
    utils = [r for r in out["regions"] if r["kind"] == "utility"]
    states = [r for r in out["regions"] if r["kind"] == "state"]
    assert len(utils) == len(datacenter._rows("sales_2025_utilities.csv"))
    assert len(states) == 51                          # 50 states and DC
    for r in out["regions"]:
        assert r["twh"] > 0 and 4000 < r["state_res_kwh"] < 20000, r


def test_capacity_factors_are_in_range(out):
    cf = {t["id"]: t["cf"] for t in out["tech"]}
    assert 0.15 < cf["solar"] < 0.35 and 0.25 < cf["wind"] < 0.45 and 0.85 < cf["nuclear"] < 0.97
    assert cf["solar"] < cf["wind"] < cf["gas_cc"] < cf["nuclear"]


def test_presets_point_at_real_regions(out):
    ids = {r["id"] for r in out["regions"]}
    for p in out["presets"]:
        assert p["region"] in ids, p


def test_headline_arithmetic():
    # 2 GW at 80% for a year is 14.0 TWh; Entergy Louisiana's 2025 deliveries are about 62 TWh
    out = datacenter.build()
    ent = next(r for r in out["regions"] if r["id"] == "util:Entergy Louisiana")
    mwh = 2000 * 0.8 * 8760
    assert mwh == pytest.approx(14.016e6)
    assert 100 * mwh / (ent["twh"] * 1e6) == pytest.approx(22.5, abs=1.0)
