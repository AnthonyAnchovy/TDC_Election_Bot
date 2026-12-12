"""The browser simulator (site/assets/sim.js) against the Python forecast it reimplements.

Runs the JavaScript engine under Node with the inputs portfolio/chicago_sim.py exports, and checks that
(1) blending the September poll with the prior in JavaScript reproduces the Python model's starting shares, and
(2) 10,000 JavaScript simulations give the same odds as 10,000 Python ones, within Monte Carlo error.
Skipped where Node isn't installed.
"""
import json
import math
import shutil
import subprocess

import pytest

from portfolio import chicago_model as M, chicago_sim

SIM_JS = M.HERE / "site" / "assets" / "sim.js"
N = 10000

SCRIPT = r"""
const SIM = require(process.argv[1]);
const M = JSON.parse(require("fs").readFileSync(0, "utf8"));
const c = SIM.combine(M, M.poll, M.poll.end);
const r = SIM.makeSimulator(M).many(SIM.official(M), %d, 11);
console.log(JSON.stringify({center: c.center, p_win: r.p_win, p_top2: r.p_top2, p_runoff: r.p_runoff}));
""" % N

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")


@pytest.fixture(scope="module")
def both():
    model = chicago_sim.export()
    js = subprocess.run(["node", "-e", SCRIPT, str(SIM_JS)], input=json.dumps(model), capture_output=True,
                        text=True, check=True, timeout=120)
    py = M.run(n_sims=N, seed=5)
    return model, json.loads(js.stdout), py


def test_combine_matches_python(both):
    model, js, _ = both
    for a, b in zip(js["center"], model["official"]["center"]):
        assert a == pytest.approx(b, abs=1e-5)


def _close(p_js, p_py):
    p = max((p_js + p_py) / 200, 0.002)
    se = math.sqrt(p * (1 - p) * 2 / N) * 100
    return abs(p_js - p_py) <= 4.5 * se + 0.05


def test_odds_match_python(both):
    model, js, py = both
    by = {c["key"]: c for c in py["candidates"]}
    for i, k in enumerate(model["keys"]):
        assert _close(js["p_win"][i], by[k]["p_win"]), (k, js["p_win"][i], by[k]["p_win"])
        assert _close(js["p_top2"][i], by[k]["p_top2"]), (k, js["p_top2"][i], by[k]["p_top2"])
    assert _close(js["p_runoff"], py["p_runoff"])
