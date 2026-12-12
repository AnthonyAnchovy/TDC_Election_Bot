"""2026 midterm retrospective: score the pre-election forecast and the night's calls against the results.

    python -m portfolio.midterm

Forecasts scored on the 71 Senate and governor races (35 + 36):
  model        the desk's pre-election model (cw_pre: final polling average blended with expert ratings, widths
               fitted on 2000-2024). Built Nov 17, 2026, two weeks after the election, but fitted with no 2026
               result in it, so this is an out-of-sample backtest, not a forecast anyone saw on the night.
  polls        the final polling average alone, with the same fitted widths (the 14 Senate races with polls)
  ratings      the consensus of 12 raters' final ratings, turned into a margin and a chance by the model's lookup
  Cook, Sabato, Silver   each rater alone, through the same lookup
  baseline     what the desk's field showed at 6 PM ET on the night, before any votes: each Senate race at its 2024
               presidential margin at midterm turnout (margins only; scored on winners and margin error)

Calls: every call the desk made itself on the night (tests/fixtures/2026/night.fixture.json), checked against the
results and timed against the New York Times feed, which carries the Associated Press's race calls, and Decision
Desk HQ where it was logged.

Writes portfolio/site/data/midterm_scorecard.json through portfolio.build.
"""
from __future__ import annotations

import csv
import gzip
import json
import math
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DESK = HERE.parent
RESULTS = HERE / "midterm" / "data" / "results_2026.csv"
NIGHT = DESK / "tests" / "fixtures" / "2026" / "night.fixture.json"
FIELD = DESK / "tests" / "fixtures" / "2026" / "field.fixture.json.gz"
ET = timezone(timedelta(hours=-5))          # Nov 3, 2026 is after the clocks went back: EST
BINS = [(0, .1), (.1, .3), (.3, .5), (.5, .7), (.7, .9), (.9, 1.0001)]
RATERS = ("Cook", "Sabato", "Silver")
AS_OF = "2026-11-03"


def load_results() -> dict:
    out = {}
    with open(RESULTS, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            out[r["race"]] = {"office": r["office"], "winner": r["winner"],
                              "margin": float(r["margin"]) if r["margin"] else None,
                              "d_pct": float(r["d_pct"]) if r["d_pct"] else None,
                              "r_pct": float(r["r_pct"]) if r["r_pct"] else None, "candidates": r["candidates"]}
    return out


def rater_levels(path=DESK / "history" / "ratings.csv") -> dict:
    out = defaultdict(dict)
    with open(path, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["race"].startswith("2026-"):
                try:
                    out[r["race"][5:]][r["rater"]] = (float(r["level"]), r["rating"])
                except ValueError:
                    pass
    return out


def forecasts(results: dict) -> dict:
    """{name: {race: {"p": chance the non-Republican side wins, "m": margin}}}."""
    import cw_polls
    import cw_pre as P
    model = json.loads((DESK / "history" / "error_model.json").read_text(encoding="utf-8"))
    polls = cw_polls.load(DESK / "countywatch" / "polls.csv")
    levels = rater_levels()
    races = sorted(r for r, v in results.items() if v["office"] in ("SEN", "GOV"))
    out = defaultdict(dict)
    for race in races:
        row = {"race": race, "year": 2026, "state": race[:2], "office": race.split("-")[1], "midterm": 1}
        lv = levels.get(race, {})
        all_lv = [v[0] for v in lv.values()] or None
        for name, kw in (("model", {}), ("polls", {"layers": ("polls",)}), ("ratings", {"layers": ("ratings",)})):
            f = P.forecast(row, all_lv, model, polls=polls, as_of=AS_OF, **kw)
            if f["margin"] is not None:
                out[name][race] = {"p": f["win_prob"], "m": f["margin"], "sd": f["sd"],
                                   "parts": {k: v[1] for k, v in f["parts"].items() if v[0] is not None}}
        for rater in RATERS:
            if rater in lv:
                f = P.forecast(row, [lv[rater][0]], model, layers=("ratings",))
                if f["margin"] is not None:
                    out[rater][race] = {"p": f["win_prob"], "m": f["margin"], "rating": lv[rater][1]}
    snaps = json.load(gzip.open(FIELD))["senate"]
    for race, v in snaps[0]["races"].items():
        if race in results:
            out["baseline"][race] = {"p": None, "m": v[0]}
    return out


def score(fc: dict, results: dict) -> dict:
    rows = [(r, f, results[r]) for r, f in fc.items() if r in results and results[r]["margin"] is not None]
    n = len(rows)
    won = lambda res: res["winner"] != "R"
    out = {"n": n}
    probs = [(f["p"], won(res)) for _, f, res in rows if f["p"] is not None]
    if probs:
        out["brier"] = round(sum((p - y) ** 2 for p, y in probs) / len(probs), 4)
        out["log_loss"] = round(-sum(math.log(min(max(p if y else 1 - p, 1e-3), 1)) for p, y in probs) / len(probs), 4)
        out["accuracy"] = round(sum((p > 0.5) == y for p, y in probs if p != 0.5) / len(probs), 4)
        out["calibration"] = []
        for lo, hi in BINS:
            b = [(p, y) for p, y in probs if lo <= p < hi]
            if b:
                out["calibration"].append({"bin": f"{lo:.0%}-{min(hi, 1):.0%}", "n": len(b),
                                           "forecast": round(sum(p for p, _ in b) / len(b), 3),
                                           "observed": round(sum(y for _, y in b) / len(b), 3)})
    else:
        out["accuracy"] = round(sum((f["m"] > 0) == won(res) for _, f, res in rows) / n, 4)
    errs = [res["margin"] - f["m"] for _, f, res in rows]
    out["margin_mae"] = round(sum(abs(e) for e in errs) / n, 2)
    out["margin_bias"] = round(sum(errs) / n, 2)           # positive: the non-Republican side did better
    out["misses"] = sorted([{"race": r, "p": round(f["p"], 3) if f["p"] is not None else None, "m": round(f["m"], 1),
                             "actual": res["margin"], "winner": res["winner"]}
                            for r, f, res in rows if ((f["p"] if f["p"] is not None else (f["m"] > 0)) > 0.5) != won(res)],
                           key=lambda x: x["race"])
    return out


def senate_seats(fc_model: dict, results: dict) -> dict:
    """Seats the non-Republican side holds after the election: forecast distribution vs actual."""
    import cw_pre as P
    held = 32 + 2                                      # Democrats and the two independents not up in 2026
    rows = [{"race": r, "year": 2026, "state": r[:2], "margin": f["m"], "sd_own": None, "sd_shared": None}
            for r, f in fc_model.items() if r.endswith("-SEN")]
    model = json.loads((DESK / "history" / "error_model.json").read_text(encoding="utf-8"))
    import cw_polls
    polls = cw_polls.load(DESK / "countywatch" / "polls.csv")
    levels = rater_levels()
    fs = []
    for r in rows:
        row = {"race": r["race"], "year": 2026, "state": r["state"], "office": "SEN", "midterm": 1}
        f = P.forecast(row, [v[0] for v in levels.get(r["race"], {}).values()] or None, model, polls=polls, as_of=AS_OF)
        fs.append({"race": r["race"], "year": 2026, "state": r["state"], "margin": f["margin"],
                   "sd_own": f["sd_own"], "sd_shared": f["sd_shared"]})
    sim = P.simulate(fs, draws=20000, seed=2026,
                     chamber={"races": [f["race"] for f in fs], "held": held, "majority": 51})
    actual = held + sum(1 for r, v in results.items() if r.endswith("-SEN") and v["winner"] != "R")
    ch = sim["chamber"]
    return {"held_not_up": held, "actual": actual, "forecast": ch}


def calls(results: dict) -> dict:
    night = json.loads(NIGHT.read_text(encoding="utf-8"))
    hist = night["expected"]["history"]
    desk, retracted = {}, set()
    for h in hist:
        if h["action"] == "uncall":
            retracted.add(h["race"])
        if h["action"] == "call" and h.get("outlet") is None and h["race"] not in desk:
            desk[h["race"]] = {"party": h["party"], "t": h["t"], "how": h["how"]}
    outlet = defaultdict(dict)
    for e in night["events"]:
        if e["do"] == "outlet" and e["outlet"] not in outlet[e["race"]]:
            outlet[e["race"]][e["outlet"]] = {"party": e["party"], "t": e["t"]}
    rows = []
    for race, d in sorted(desk.items(), key=lambda kv: kv[1]["t"]):
        res = results.get(race)
        nyt = outlet.get(race, {}).get("NYT")
        ddhq = outlet.get(race, {}).get("Decision Desk HQ")
        winner = res["winner"] if res else None
        right = None if winner is None else (d["party"] == winner or (d["party"] == "I" and winner == "I"))
        rows.append({"race": race, "party": d["party"], "time_et": datetime.fromtimestamp(d["t"], ET).strftime("%-I:%M %p"),
                     "override": "override" in d["how"], "retracted": race in retracted,
                     "winner": winner, "correct": right, "margin": res["margin"] if res else None,
                     "lead_vs_nyt_min": round((nyt["t"] - d["t"]) / 60, 1) if nyt and nyt["party"] == d["party"] else None,
                     "nyt_party": nyt["party"] if nyt else None,
                     "lead_vs_ddhq_min": round((ddhq["t"] - d["t"]) / 60, 1) if ddhq else None})
    timed = [r["lead_vs_nyt_min"] for r in rows if r["lead_vs_nyt_min"] is not None]
    timed_sorted = sorted(timed)
    checked = [r for r in rows if r["correct"] is not None]
    ddhq = sorted(r["lead_vs_ddhq_min"] for r in rows if r["lead_vs_ddhq_min"] is not None)
    statewide = lambda r: r["race"].endswith(("-SEN", "-GOV"))
    return {"desk_calls": len(rows), "checked": len(checked), "wrong": [r for r in checked if not r["correct"]],
            "timed_vs_nyt_statewide": sum(1 for r in rows if r["lead_vs_nyt_min"] is not None and statewide(r)),
            "timed_vs_ddhq": len(ddhq), "ahead_of_ddhq": sum(1 for x in ddhq if x > 0),
            "median_lead_ddhq_min": ddhq[len(ddhq) // 2] if ddhq else None,
            "note": "Outlet times are when the bot read the call (NYT's results feed, checked every few minutes from "
                    "7:01 PM ET; Decision Desk HQ logged by hand), so they trail the outlet's own call by minutes.",
            "retracted": sorted(retracted), "timed_vs_nyt": len(timed),
            "ahead_of_nyt": sum(1 for x in timed if x > 0),
            "median_lead_min": timed_sorted[len(timed) // 2] if timed else None,
            "never_called_by_nyt": [r["race"] for r in rows if r["lead_vs_nyt_min"] is None],
            "rows": rows}


def run() -> dict:
    results = load_results()
    fc = forecasts(results)
    scores = {name: score(f, results) for name, f in fc.items()}
    statewide = {r: v for r, v in results.items() if v["office"] in ("SEN", "GOV")}
    races = []
    for r in sorted(statewide):
        row = {"race": r, "office": statewide[r]["office"], "actual": statewide[r]["margin"],
               "winner": statewide[r]["winner"]}
        for name in ("model", "polls", "ratings", "baseline", "Silver", "Cook"):
            if r in fc[name]:
                row[name] = {"p": round(fc[name][r]["p"], 3) if fc[name][r]["p"] is not None else None,
                             "m": round(fc[name][r]["m"], 1)}
                if "rating" in fc[name][r]:
                    row[name]["rating"] = fc[name][r]["rating"]
        races.append(row)
    try:
        seats = senate_seats(fc["model"], results)
    except Exception as exc:                             # the scorecard still builds without the seat simulation
        seats = {"error": str(exc)}
    polled = sorted(fc["polls"])
    return {"scores": scores, "races": races, "senate_seats": seats, "calls": calls(results),
            "polled_races": polled,
            "polls_vs_model_on_polled": {k: score({r: fc[k][r] for r in polled if r in fc[k]}, results)
                                         for k in ("model", "polls", "ratings")},
            "results_source": "Wikipedia 2026 Senate, gubernatorial and House election pages, retrieved 2026-12-12"}


def main():
    out = run()
    print(f"{'':10}{'n':>4}{'brier':>8}{'logloss':>9}{'acc':>7}{'MAE':>7}{'bias':>7}  misses")
    for name, s in out["scores"].items():
        print(f"{name:10}{s['n']:>4}{s.get('brier', ''):>8}{s.get('log_loss', ''):>9}{s['accuracy']:>7}"
              f"{s['margin_mae']:>7}{s['margin_bias']:>7}  {[m['race'] for m in s['misses']]}")
    print("on the 14 polled races:", {k: (v.get("brier"), v["margin_mae"], v["margin_bias"])
                                      for k, v in out["polls_vs_model_on_polled"].items()})
    print("calibration (model):", out["scores"]["model"]["calibration"])
    print("senate seats:", json.dumps(out["senate_seats"])[:400])
    c = out["calls"]
    print({k: v for k, v in c.items() if k != "rows"})


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(DESK))
    main()
