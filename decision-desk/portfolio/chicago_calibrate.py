"""How wrong are Chicago mayoral polls? Fit the error the forecast uses from the 2019 and 2023 first rounds.

    python -m portfolio.chicago_calibrate

For every first-round poll in portfolio/chicago/data/polls_history.csv, each candidate's share of the decided vote
among the candidates the poll named is compared with that candidate's share of the actual vote among the same
candidates. The miss is measured on the logit scale (so a 2-point miss for a 5% candidate counts for more than for a
35% one) and modeled as

    miss^2 = A^2 + B^2 * (days before the election) / 30 + C^2 * (undecided share)

A is the floor (sampling, house effects, likely-voter screens), B the drift as the campaign moves, C the extra error
from many undecided voters. Fitted by least squares on squared misses, which is unbiased for the variance.
"""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

DATA = Path(__file__).resolve().parent / "chicago" / "data"
MIN_SHARE = 0.02          # leave out candidates under 2% in the poll or the result: their logit misses are noise


def surname(name: str) -> str:
    return str(name).replace("(incumbent)", "").strip().split()[-1].replace("García", "Garcia")


def misses() -> pd.DataFrame:
    polls = pd.read_csv(DATA / "polls_history.csv")
    res = pd.read_csv(DATA / "results_history.csv")
    res["key"] = res["candidate"].map(surname)
    polls["key"] = polls["candidate"].map(surname)
    rows = []
    for (year, pollster, end), g in polls.groupby(["year", "pollster", "end"]):
        actual = res[res.year == year].set_index("key")["votes"]
        g = g[g.key.isin(actual.index)].drop_duplicates("key")   # a pollster's second scenario the same day is dropped
        if len(g) < 3:
            continue
        poll = g.set_index("key")["pct"]
        poll = poll / poll.sum()
        act = actual[poll.index] / actual[poll.index].sum()
        und = g["undecided"].iloc[0]
        und = (und / 100) if pd.notna(und) else np.nan
        days = (date.fromisoformat(g["election_day"].iloc[0]) - date.fromisoformat(end)).days
        for k in poll.index:
            if poll[k] >= MIN_SHARE and act[k] >= MIN_SHARE:
                miss = np.log(act[k] / (1 - act[k])) - np.log(poll[k] / (1 - poll[k]))
                rows.append({"year": year, "pollster": pollster, "end": end, "days": days, "undecided": und,
                             "candidate": k, "poll": poll[k], "actual": act[k], "miss": miss,
                             "n_named": len(poll)})
    return pd.DataFrame(rows)


def fit(m: pd.DataFrame) -> dict:
    m = m.copy()
    m["undecided"] = m["undecided"].fillna(m["undecided"].median())
    X = np.column_stack([np.ones(len(m)), m["days"] / 30, m["undecided"]])
    y = m["miss"] ** 2
    # one weight per poll, not per candidate row, so polls naming more candidates don't count more
    w = 1 / m.groupby(["year", "pollster", "end"])["miss"].transform("size")
    coef, *_ = np.linalg.lstsq(X * np.sqrt(w.values)[:, None], y * np.sqrt(w.values), rcond=None)
    coef = np.maximum(coef, 0)                 # a variance component can't be negative
    out = {"A": float(np.sqrt(coef[0])), "B": float(np.sqrt(coef[1])), "C": float(np.sqrt(coef[2])),
           "polls": int(m.groupby(["year", "pollster", "end"]).ngroups), "rows": int(len(m)),
           "rmse_logit": float(np.sqrt(np.average(y, weights=w))),
           "mean_abs_points": float(np.average((m["actual"] - m["poll"]).abs(), weights=w) * 100),
           "bias_logit": float(np.average(m["miss"], weights=w)),
           "by_year": {}}
    for yr, g in m.groupby("year"):
        gw = 1 / g.groupby(["pollster", "end"])["miss"].transform("size")
        out["by_year"][str(yr)] = {"rmse_logit": float(np.sqrt(np.average(g["miss"] ** 2, weights=gw))),
                                   "mean_abs_points": float(np.average((g["actual"] - g["poll"]).abs(), weights=gw) * 100),
                                   "polls": int(g.groupby(["pollster", "end"]).ngroups)}
    late = m[m.days <= 21]
    lw = 1 / late.groupby(["year", "pollster", "end"])["miss"].transform("size")
    out["final3weeks_rmse_logit"] = float(np.sqrt(np.average(late["miss"] ** 2, weights=lw)))
    out["final3weeks_mean_abs_points"] = float(np.average((late["actual"] - late["poll"]).abs(), weights=lw) * 100)
    return out


def sd(days: float, undecided: float, cal: dict) -> float:
    return float(np.sqrt(cal["A"] ** 2 + cal["B"] ** 2 * days / 30 + cal["C"] ** 2 * undecided))


def main():
    m = misses()
    cal = fit(m)
    print(json.dumps(cal, indent=1))
    for d, u in [(7, 0.1), (30, 0.2), (90, 0.25), (153, 0.34)]:
        print(f"days {d:>3}, undecided {u:.0%}: sd {sd(d, u, cal):.3f} logit")


if __name__ == "__main__":
    main()
