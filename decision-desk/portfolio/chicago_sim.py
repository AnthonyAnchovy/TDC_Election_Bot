"""Export what the browser needs to rerun the Chicago forecast: site/data/chicago_sim.json.

    python -m portfolio.chicago_sim          # write the file and print a check against the Python model

The simulator page (site/simulator.html, engine in site/assets/sim.js) reruns steps 3-8 of chicago_model.run in
JavaScript: combine a poll with the fundamentals prior, split the undecided, add correlated error, drop candidates
off the ballot, spread to wards, run the runoff. Everything the model fits or loads in Python (the calibration, the
prior, the ward leans, the transfer table) is computed here once and shipped as numbers, so the browser does no
fitting and the two implementations share one source of truth for every input.

Nothing here changes the model. `export()` calls the same functions `chicago_model.run` uses, and
`tests/test_portfolio_sim.py` runs the JavaScript engine under Node with the official inputs and checks its odds
against the Python forecast.
"""
from __future__ import annotations

from datetime import date

import numpy as np

from portfolio import chicago_calibrate
from portfolio import chicago_model as M


def _r(x, d=5):
    return np.round(np.asarray(x, dtype=float), d).tolist()


def export(field: dict | None = None, today: date | None = None) -> dict:
    field = field or M.load_field()
    keys = [c["key"] for c in field["candidates"]]
    C = len(keys)
    today = today or date.fromisoformat(field["as_of"])
    eday = date.fromisoformat(field["election_day"])
    cal = chicago_calibrate.fit(chicago_calibrate.misses())
    polls = M.read_polls(keys)
    prior, _ = M.prior_shares(field)
    avg = M.poll_average(polls, keys, prior, today)

    # the official combine, exactly as chicago_model.run does it
    days = max((eday - avg["end"]).days, 0)
    sd_poll = np.sqrt(cal["A"] ** 2 + cal["B"] ** 2 * days / 30)
    sd_poll_c = np.where(avg["named"], sd_poll, sd_poll * 10)
    prec_p, prec_0 = 1 / sd_poll_c ** 2, 1 / M.PRIOR_SD ** 2
    center = M.softmax((np.log(avg["shares"]) * prec_p + np.log(prior) * prec_0) / (prec_p + prec_0))
    sd_c = np.sqrt(1 / (prec_p + prec_0))

    L = np.array([[M.LOADINGS.get(k, {}).get(f, 0.0) for f in M.FACTORS] for k in keys])
    norm = np.sqrt((L ** 2).sum(1))
    Lu = np.where(norm[:, None] > 0, L / np.maximum(norm[:, None], 1e-9), 0)

    w = M.ward_inputs()
    a = M.ward_effects(keys, w)
    T = M.transfer_weights(keys, a, w["bloc"])                       # [b, c, x]

    poll = polls[0] if polls else None                               # the poll the scenario sliders start from
    return {
        "as_of": today.isoformat(), "election_day": field["election_day"], "runoff_day": field["runoff_day"],
        "keys": keys,
        "names": [c["name"] for c in field["candidates"]],
        "shorts": [c["short"] for c in field["candidates"]],
        "p_on": [float(c.get("p_on_ballot", 1.0)) for c in field["candidates"]],
        "official": {"center": _r(center, 6), "sd": _r(sd_c, 6), "undecided": round(float(avg["undecided"]), 4)},
        "prior": _r(prior, 6),
        "prior_sd": M.PRIOR_SD,
        "calibration": {"A": cal["A"], "B": cal["B"], "C": cal["C"]},
        "undecided_prior_mix": M.UNDECIDED_PRIOR_MIX,
        "factor_share": M.FACTOR_SHARE,
        "loadings": _r(Lu, 6),
        "ward_sd": M.WARD_SD, "exhaust": M.EXHAUST, "runoff_sd": M.RUNOFF_SD,
        "wards": [int(x) for x in w["wards"]],
        "turnout": [int(x) for x in w["turnout"]],
        "bloc": [int(x) for x in w["bloc"]],
        "blocs": M.BLOCS,
        "lean": _r(a, 5),                                             # [c][w]
        "transfer": _r(T, 6),                                         # [b][c][x]
        "poll": None if poll is None else {
            "pollster": poll["pollster"], "start": poll["start"].isoformat(), "end": poll["end"].isoformat(),
            "n": poll["n"], "shares": poll["shares"], "other": poll["other"], "undecided": poll["undecided"]},
    }


def main():
    from portfolio.build import write
    out = export()
    write("chicago_sim.json", out)
    print(f"chicago_sim.json: {len(out['keys'])} candidates, {len(out['wards'])} wards, "
          f"undecided {out['official']['undecided']:.3f}")


if __name__ == "__main__":
    main()
