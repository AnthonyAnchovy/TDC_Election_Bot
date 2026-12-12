"""2027 Chicago mayoral forecast: poll average + fundamentals prior -> correlated Monte Carlo -> wards -> runoff.

    python -m portfolio.chicago_model            # print the topline
    python -m portfolio.build                    # write every JSON the site reads

Steps (each is explained in plain English in portfolio/DECISIONS.md):

 1. Poll average. Each first-round poll of this field is turned into shares of the decided vote. Polls are weighted
    by recency (half-life HALF_LIFE days), sample size (square root, capped), pollster quality, and down-weighted when
    a campaign paid for them or one pollster has several in the window. House effects are estimated as a
    pollster's average gap from everyone else, shrunk toward zero, and removed. Candidates a poll lumped into
    "other" get that share split by the prior; candidates a poll didn't report at all are left to the prior (the
    poll says nothing about them), and shares a poll gave to people who aren't running are dropped.
 2. Fundamentals prior. A score from stature (offices held, past citywide vote), money (cash on hand, loans counted
    at half) and endorsements, turned into shares with a softmax. Hand-set weights, not fitted: there is no dataset
    of Chicago races with these inputs to fit them on.
 3. Combine. On the log-share scale, the poll average and the prior are averaged by precision. The poll's error comes
    from the Chicago calibration (portfolio/chicago_calibrate.py): it grows with the days between the poll and the
    election. With one poll five months out, the prior keeps real weight; with several late polls it fades.
 4. Undecided voters are allocated explicitly in every simulation: a Dirichlet split that leans half on the
    decided shares and half on the prior (late deciders follow name recognition and money more than early ones).
 5. Correlated error. Each candidate's log-share moves with shared factors (a progressive surge, Black voters
    consolidating, Latino voters consolidating, a conservative white vote, the labor/establishment money effect)
    plus its own noise. Half the variance is shared, half is the candidate's own.
 6. Ballot access. Candidates with pending objections are dropped from a simulation with the chance set in
    field.json; their voters move to the others by the transfer rule in step 8.
 7. Wards. Each candidate's citywide share is spread over the 50 wards of the 2023 map using 2023 results
    (crosswalked from the old map by precinct) as each candidate's coalition proxy, plus ward noise. The ward shares
    always add back up to the citywide share.
 8. Runoff. When nobody passes 50%, the top two meet on Apr 6. Every other candidate's voters split between them in
    each ward: closer on a progressive-to-conservative scale means more transfer, and a finalist strong in that
    ward's bloc picks up more. Some voters skip the runoff. A runoff-campaign shock is added.
"""
from __future__ import annotations

import csv
import json
from datetime import date
from pathlib import Path

import numpy as np

from portfolio import chicago_calibrate

HERE = Path(__file__).resolve().parent
CHI = HERE / "chicago"
DATA = CHI / "data"

N_SIMS = 10000
SEED = 2027

# --- poll average
HALF_LIFE = 30            # days. Federal races use 14; a sparse local race keeps old polls longer
N_REF = 600               # a poll of N_REF counts 1.0 for size; weight grows with sqrt(n), capped at N_CAP
N_CAP = 1500
INTERNAL = 0.5            # a campaign-paid poll counts half
HOUSE_SHRINK = 3.0        # house effect = mean gap * k / (k + HOUSE_SHRINK), k = that pollster's polls
QUALITY = {"Mansueto Institute / NORC (UChicago)": 1.0}   # anything unlisted counts 0.8

# --- prior
PRIOR_SD = 1.2            # log-share error of the fundamentals prior: wider than a five-month-old poll
STATURE = {               # judgment, documented in DECISIONS.md
    "JOHNSON": 1.6,       # sitting mayor, but 22% job approval (NORC, Oct 2026)
    "GIANNOULIAS": 2.0, "MENDOZA": 2.0,          # statewide officeholders, citywide name recognition
    "PAPPAS": 1.6,                               # countywide since 1998
    "WILSON": 1.4,                               # 9-11% in each of the last three mayoral races
    "QUIGLEY": 1.2,                              # congressman for part of the North Side
    "CARDENAS": 0.6,                             # former alderman, Board of Review district
    "BREWER": 0.3, "KELLY": 0.2, "HOLBERG": 0.2, "QUINLAN": 0.2,
    "NEE": 0.0, "MA": 0.0, "CARTER-WALTERS": 0.0,
}
MONEY_W = 0.6             # per factor of ten of cash on hand over $25k
LOAN_DISCOUNT = 0.5       # borrowed money counts half
ENDORSE_W = 0.15          # per union endorsement (the CTU counts three), capped
OFFICIAL_W = 0.03         # per elected official
ENDORSE_CAP = 1.0
PAST_W = 0.05             # per point of a past citywide first-round share
PRIOR_TOP = 0.38          # the prior's leader gets this share of the decided vote: the mean first-place share in
                          # Chicago's last four first rounds (2011 55.3, 2015 45.6, 2019 17.5, 2023 32.9)
BIG_UNIONS = {"Chicago Teachers Union": 3}

# --- simulation
UNDECIDED_PRIOR_MIX = 0.5
FACTOR_SHARE = 0.5
FACTORS = ["progressive", "black", "latino", "right", "establishment"]
LOADINGS = {
    "JOHNSON": {"progressive": 1.0, "black": 0.5},
    "BREWER": {"progressive": 0.3},
    "GIANNOULIAS": {"establishment": 1.0, "black": 0.3, "latino": 0.2},
    "MENDOZA": {"latino": 1.0, "establishment": 0.3},
    "CARDENAS": {"latino": 0.8},
    "WILSON": {"black": 1.0, "right": 0.3},
    "QUIGLEY": {"establishment": 0.4, "progressive": 0.2},
    "PAPPAS": {"establishment": 0.3, "right": 0.3, "black": 0.2},
    "KELLY": {"right": 1.0},
    "CARTER-WALTERS": {"right": 0.8},
    "HOLBERG": {"right": 0.4},
    "QUINLAN": {"right": 0.3, "establishment": 0.2},
}
# progressive (-1) to conservative (+1), for runoff transfers. Judgment.
IDEOLOGY = {"JOHNSON": -0.9, "BREWER": -0.2, "QUIGLEY": 0.0, "GIANNOULIAS": 0.1, "MENDOZA": 0.2, "NEE": 0.2,
            "CARDENAS": 0.2, "PAPPAS": 0.3, "WILSON": 0.3, "MA": 0.3, "QUINLAN": 0.4, "HOLBERG": 0.5,
            "KELLY": 0.8, "CARTER-WALTERS": 1.0}
TRANSFER_SCALE = 0.5      # ideology distance at which transfer appeal falls by e
EXHAUST = 0.12            # share of eliminated candidates' voters who skip the runoff or leave it blank
RUNOFF_SD = 0.35          # logit shock on the runoff, for the two-month runoff campaign
WARD_SD = 0.15            # ward-level log-share noise

# --- wards: each candidate's 2023 coalition proxy (2023 candidates' first-round shares) and how strongly it applies
ANALOG = {
    "JOHNSON": ({"Johnson": 0.5, "JohnsonRunoff": 0.5}, 0.9),   # 2023 first round alone misses his Black-ward support
    "WILSON": ({"Wilson": 1.0}, 0.9),
    "MENDOZA": ({"Garcia": 1.0}, 0.7),
    "CARDENAS": ({"Garcia": 1.0}, 0.7),
    "GIANNOULIAS": ({"Vallas": 0.34, "Lightfoot": 0.33, "Garcia": 0.33}, 0.4),
    "QUIGLEY": ({"Vallas": 0.5, "Johnson": 0.5}, 0.6),
    "PAPPAS": ({"Vallas": 0.5, "Lightfoot": 0.5}, 0.4),
    "BREWER": ({"Vallas": 0.5, "Johnson": 0.5}, 0.5),
    "KELLY": ({"Vallas": 1.0}, 1.0),
    "CARTER-WALTERS": ({"Vallas": 1.0}, 0.8),
    "HOLBERG": ({"Vallas": 1.0}, 0.6),
}
NORTH_W = {"QUIGLEY": 0.25}   # log-share per standard deviation of a ward's latitude (IL-5 is the North Side)
BLACK_2023 = ["Lightfoot", "Wilson", "King", "Sawyer", "Buckner", "Green"]
BLOCS = ["Black South & West Side", "Latino Southwest & Northwest", "North lakefront & progressive",
         "Northwest & Southwest moderate"]


# ------------------------------------------------------------------ inputs
def load_field() -> dict:
    return json.loads((CHI / "field.json").read_text(encoding="utf-8"))


def read_polls(keys: list[str], path: Path = CHI / "polls.csv") -> list[dict]:
    out = []
    with open(path, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["include"].strip() != "1":
                continue
            shares = {k: float(r[k]) for k in keys if r.get(k, "").strip()}
            out.append({"pollster": r["pollster"], "end": date.fromisoformat(r["end"]),
                        "start": date.fromisoformat(r["start"]), "n": float(r["n"] or N_REF),
                        "internal": r["partisan"].strip() == "internal", "shares": shares,
                        "other": float(r["other"] or 0), "undecided": float(r["undecided"] or 0)})
    return out


def prior_scores(field: dict) -> dict:
    out = {}
    for c in field["candidates"]:
        k = c["key"]
        cash = c.get("cash_on_hand") or c.get("cash_fallback") or 25000
        if "loan" in (c.get("cash_note") or "").lower():
            cash *= LOAN_DISCOUNT
        money = MONEY_W * max(0.0, np.log10(cash / 25000))
        unions = sum(BIG_UNIONS.get(e, 1) for e in c.get("endorsements", [])
                     if any(w in e for w in ("Union", "SEIU", "UNITE", "Teamsters", "IUOE", "Federation", "DSA")))
        officials = sum(1 for e in c.get("endorsements", []) if e.startswith(("Ald.", "U.S. Rep.", "State", "Former")))
        endorse = min(ENDORSE_CAP, ENDORSE_W * unions + OFFICIAL_W * officials)
        past = c.get("prior_first_round_share") or {}
        past = PAST_W * (np.mean(list(past.values())) if past else 0.0)
        out[k] = {"stature": STATURE.get(k, 0.0), "money": float(money), "endorse": float(endorse), "past": float(past)}
        out[k]["score"] = sum(out[k].values())
    return out


def softmax(x, axis=-1):
    x = x - np.max(x, axis=axis, keepdims=True)
    e = np.exp(x)
    return e / e.sum(axis=axis, keepdims=True)


def prior_shares(field: dict) -> tuple[np.ndarray, dict]:
    keys = [c["key"] for c in field["candidates"]]
    sc = prior_scores(field)
    score = np.array([sc[k]["score"] for k in keys])
    lo, hi = 0.0, 5.0                         # temperature by bisection so the prior's top share is PRIOR_TOP
    for _ in range(60):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if softmax(score * mid).max() < PRIOR_TOP else (lo, mid)
    for k in keys:
        sc[k]["temperature"] = round(lo, 4)
    return softmax(score * lo), sc


def poll_average(polls: list[dict], keys: list[str], prior: np.ndarray, today: date) -> dict:
    """Weighted average of decided shares. Returns shares, undecided, weights, effective age and named mask."""
    if not polls:
        return {"shares": None, "undecided": None, "polls": [], "age_days": None, "named": np.zeros(len(keys), bool)}
    idx = {k: i for i, k in enumerate(keys)}
    rows, ws, unds, ends = [], [], [], []
    by_pollster = {}
    for p in polls:
        by_pollster.setdefault(p["pollster"], []).append(p)
    named = np.zeros(len(keys), bool)
    for p in polls:
        v = np.zeros(len(keys))
        for k, s in p["shares"].items():
            v[idx[k]] = s
            named[idx[k]] = True
        rest = [i for i, k in enumerate(keys) if k not in p["shares"]]
        if rest and p["other"] > 0:              # split the poll's "other" (running candidates only) by the prior
            v[rest] = p["other"] * prior[rest] / prior[rest].sum()
        elif rest:                               # not reported at all: give them their prior share of the field,
            named_total = v.sum()                # so the poll neither raises nor lowers them
            pu = prior[rest].sum()
            v[rest] = named_total * pu / (1 - pu) * prior[rest] / pu
        v = np.maximum(v, 0.05)                   # a candidate under 0.05% is treated as 0.05%: logs need a floor
        rows.append(np.log(v / v.sum()))
        mid = p["start"] + (p["end"] - p["start"]) / 2
        age = (today - mid).days
        w = 0.5 ** (max(age, 0) / HALF_LIFE)
        w *= min(np.sqrt(p["n"] / N_REF), np.sqrt(N_CAP / N_REF))
        w *= QUALITY.get(p["pollster"], 0.8) * (INTERNAL if p["internal"] else 1.0)
        w /= len(by_pollster[p["pollster"]])
        ws.append(w)
        unds.append(p["undecided"] / 100)
        ends.append(p["end"])
    rows, ws = np.array(rows), np.array(ws)
    # house effects: a pollster's mean gap from the others, shrunk toward zero
    house = {}
    if len(by_pollster) > 1:
        for name, ps in by_pollster.items():
            mine = np.array([i for i, p in enumerate(polls) if p["pollster"] == name])
            others = np.array([i for i, p in enumerate(polls) if p["pollster"] != name])
            gap = rows[mine].mean(0) - np.average(rows[others], axis=0, weights=ws[others])
            house[name] = gap * len(mine) / (len(mine) + HOUSE_SHRINK)
            rows[mine] -= house[name]
    avg = np.average(rows, axis=0, weights=ws)
    end_mean = date.fromordinal(int(round(np.average([e.toordinal() for e in ends], weights=ws))))
    return {"shares": softmax(avg), "undecided": float(np.average(unds, weights=ws)), "weights": ws.tolist(),
            "polls": polls, "end": end_mean, "named": named, "house": {k: v.tolist() for k, v in house.items()}}


# ------------------------------------------------------------------ wards
def ward_inputs() -> dict:
    """2023 results moved onto the 2023- ward map. First-round ward totals are split across new wards in proportion
    to where that old ward's runoff votes were cast (precinct by precinct), the best vote-weighted crosswalk the
    public data allows."""
    import pandas as pd
    pw = pd.read_csv(DATA / "precinct_ward.csv", dtype={"precinct": str})
    pw["ward"] = pw["ward"].fillna(pw["ward_2015"]).astype(int)      # one precinct's point fell on a boundary
    run = pd.read_csv(DATA / "runoff2023_precinct.csv", dtype={"precinct": str}).merge(
        pw[["precinct", "ward", "lat"]], on="precinct", how="left")
    run["ward"] = run["ward"].fillna(run["ward_2015"]).astype(int)
    first = pd.read_csv(DATA / "ward2023_first.csv").set_index("ward")
    first.columns = [c.split()[-1] for c in first.columns]
    # share of each old ward's runoff votes that sits in each new ward
    cross = run.groupby(["ward_2015", "ward"])["votes"].sum()
    cross = cross / cross.groupby(level=0).transform("sum")
    new = {}
    for (old, nw), frac in cross.items():
        new.setdefault(nw, 0)
        new[nw] = new[nw] + first.loc[old] * frac
    first_new = pd.DataFrame(new).T.sort_index()
    runoff_new = run.groupby("ward")[["votes", "Johnson", "Vallas"]].sum().sort_index()
    lat = run.dropna(subset=["lat"]).groupby("ward").apply(lambda g: np.average(g["lat"], weights=g["votes"] + 1),
                                                         include_groups=False)
    shares = first_new.div(first_new.sum(axis=1), axis=0)
    johnson_runoff = runoff_new["Johnson"] / (runoff_new["Johnson"] + runoff_new["Vallas"])
    black = shares[BLACK_2023].sum(axis=1)
    bloc = np.where(black >= 0.5, 0, np.where(shares["Garcia"] >= 0.25, 1, np.where(johnson_runoff >= 0.5, 2, 3)))
    wards = list(first_new.index.astype(int))
    return {"wards": wards, "turnout": runoff_new["votes"].reindex(wards).values.astype(float),
            "first": shares.reindex(wards), "johnson_runoff": johnson_runoff.reindex(wards).values,
            "lat": lat.reindex(wards).values, "bloc": bloc}


def ward_effects(keys: list[str], w: dict) -> np.ndarray:
    """a[c, w]: each candidate's log-share lean in each ward, before centering."""
    first, turnout = w["first"].copy(), w["turnout"]
    first["JohnsonRunoff"] = w["johnson_runoff"]
    city = (first.mul(turnout, axis=0)).sum() / turnout.sum()
    lat_z = (w["lat"] - np.average(w["lat"], weights=turnout)) / np.std(w["lat"])
    a = np.zeros((len(keys), len(w["wards"])))
    for i, k in enumerate(keys):
        if k in ANALOG:
            mix, gamma = ANALOG[k]
            ward_v = sum(first[c].values * m for c, m in mix.items())
            city_v = sum(city[c] * m for c, m in mix.items())
            a[i] = gamma * np.log(np.maximum(ward_v, 1e-4) / city_v)
        a[i] += NORTH_W.get(k, 0.0) * lat_z
    return a


def spread_to_wards(p: np.ndarray, a: np.ndarray, t: np.ndarray, eps: np.ndarray, alive: np.ndarray) -> np.ndarray:
    """Ward shares s[n, c, w] whose turnout-weighted sum is the citywide p[n, c]. Solves for one offset per
    candidate per simulation by fixed-point iteration (a raking step on the log scale)."""
    tw = t / t.sum()
    eta = a[None] + eps
    eta = np.where(alive[:, :, None], eta, -np.inf)
    theta = np.log(np.maximum(p, 1e-9))
    for _ in range(25):
        s = softmax(theta[:, :, None] + eta, axis=1)
        city = (s * tw).sum(-1)
        theta = theta + np.where(alive, np.log(np.maximum(p, 1e-9) / np.maximum(city, 1e-12)), 0)
    return softmax(theta[:, :, None] + eta, axis=1)


# ------------------------------------------------------------------ transfers
def transfer_weights(keys: list[str], a: np.ndarray, bloc: np.ndarray) -> np.ndarray:
    """T[b, c, x]: how attractive finalist x is to candidate c's voters in bloc b (unnormalized)."""
    ide = np.array([IDEOLOGY.get(k, 0.3) for k in keys])
    near = np.exp(-np.abs(ide[:, None] - ide[None, :]) / TRANSFER_SCALE)          # [c, x]
    appeal = np.stack([np.exp(a[:, bloc == b].mean(1)) if (bloc == b).any() else np.ones(len(keys))
                       for b in range(len(BLOCS))])                                # [b, x]
    return near[None] * appeal[:, None, :]


# ------------------------------------------------------------------ the model
def run(field: dict | None = None, polls: list[dict] | None = None, today: date | None = None,
        n_sims: int = N_SIMS, seed: int = SEED) -> dict:
    field = field or load_field()
    keys = [c["key"] for c in field["candidates"]]
    C = len(keys)
    today = today or date.fromisoformat(field["as_of"])
    eday = date.fromisoformat(field["election_day"])
    cal = chicago_calibrate.fit(chicago_calibrate.misses())
    polls = read_polls(keys) if polls is None else polls

    prior, scores = prior_shares(field)
    avg = poll_average(polls, keys, prior, today)
    lp, l0 = None, np.log(prior)
    if avg["shares"] is not None:
        days = max((eday - avg["end"]).days, 0)
        sd_poll = np.sqrt(cal["A"] ** 2 + cal["B"] ** 2 * days / 30)        # undecided part handled in step 4
        sd_poll_c = np.where(avg["named"], sd_poll, sd_poll * 10)          # not in the poll: the prior decides
        lp = np.log(avg["shares"])
        prec_p, prec_0 = 1 / sd_poll_c ** 2, 1 / PRIOR_SD ** 2
        center = softmax((lp * prec_p + l0 * prec_0) / (prec_p + prec_0))
        sd_c = np.sqrt(1 / (prec_p + prec_0))
        undecided = avg["undecided"]
        poll_weight = prec_p / (prec_p + prec_0)
    else:
        days, center, sd_c, undecided, poll_weight = None, prior, np.full(C, PRIOR_SD), 0.3, np.zeros(C)

    rng = np.random.default_rng(seed)
    N = n_sims
    # 4. undecided voters
    kappa = 1.0
    if undecided and cal["C"] > 0:
        p_bar = 0.15
        kappa = max(1.0, undecided ** 2 / (cal["C"] ** 2 * undecided * p_bar * (1 - p_bar)) - 1)
    lean = UNDECIDED_PRIOR_MIX * prior + (1 - UNDECIDED_PRIOR_MIX) * center
    q = rng.dirichlet(np.maximum(kappa * lean, 1e-3), size=N)
    p = (1 - undecided) * center[None] + undecided * q
    # 5. correlated error
    L = np.array([[LOADINGS.get(k, {}).get(f, 0.0) for f in FACTORS] for k in keys])
    norm = np.sqrt((L ** 2).sum(1))
    Lu = np.where(norm[:, None] > 0, L / np.maximum(norm[:, None], 1e-9), 0)      # unit-length loadings
    has_f = norm > 0
    f_sd = np.where(has_f, sd_c * np.sqrt(FACTOR_SHARE), 0)
    i_sd = np.where(has_f, sd_c * np.sqrt(1 - FACTOR_SHARE), sd_c)
    F = rng.standard_normal((N, len(FACTORS)))
    shock = (F @ Lu.T) * f_sd + rng.standard_normal((N, C)) * i_sd
    p = softmax(np.log(np.maximum(p, 1e-9)) + shock)
    # 6. ballot access
    p_on = np.array([c.get("p_on_ballot", 1.0) for c in field["candidates"]])
    alive = rng.random((N, C)) < p_on
    # 7. wards
    w = ward_inputs()
    a = ward_effects(keys, w)
    t = w["turnout"]
    tw = t / t.sum()
    eps = rng.standard_normal((N, C, len(t))) * WARD_SD
    full = np.ones_like(alive)
    s_all = spread_to_wards(p, a, t, eps, full)               # everyone on the ballot
    T = transfer_weights(keys, a, w["bloc"])                  # [b, c, x]
    Tw = T[w["bloc"]]                                          # [w, c, x]
    # removed candidates' voters move to the remaining candidates, ward by ward
    dead = ~alive
    s = s_all * alive[:, :, None]
    if dead.any():
        Tx = np.einsum("wcx,nx->ncxw", Tw, alive.astype(float))             # appeal of each live x to c's voters
        Tx = Tx / np.maximum(Tx.sum(2, keepdims=True), 1e-12)
        s = s + np.einsum("ncw,ncxw->nxw", s_all * dead[:, :, None], Tx)
    city = (s * tw).sum(-1)                                                   # first-round shares [n, c]
    # first round
    order = np.argsort(-city, axis=1)
    first, second = order[:, 0], order[:, 1]
    lead = city[np.arange(N), first]
    outright = lead > 0.5
    # 8. runoff
    sA = s[np.arange(N), first]                                  # [n, w]
    sB = s[np.arange(N), second]
    TA = Tw[:, :, first].transpose(2, 1, 0)                      # [n, c, w]
    TB = Tw[:, :, second].transpose(2, 1, 0)
    others = np.ones((N, C), bool)
    others[np.arange(N), first] = False
    others[np.arange(N), second] = False
    rest = s * others[:, :, None] * (1 - EXHAUST)
    fracA = TA / np.maximum(TA + TB, 1e-12)
    vA = sA + (rest * fracA).sum(1)
    vB = sB + (rest * (1 - fracA)).sum(1)
    ward_runoff_A = vA / (vA + vB)
    runoff_A = ((vA + vB) * tw * ward_runoff_A).sum(-1) / ((vA + vB) * tw).sum(-1)
    runoff_A = 1 / (1 + np.exp(-(np.log(runoff_A / (1 - runoff_A)) + rng.standard_normal(N) * RUNOFF_SD)))
    winner = np.where(outright | (runoff_A > 0.5), first, second)
    return summarize(field, keys, prior, scores, avg, center, sd_c, poll_weight, undecided, kappa, days, cal,
                     p_on, alive, city, first, second, outright, runoff_A, winner, s, w, lead, today)


def pct(x):
    return round(float(x) * 100, 1)


def summarize(field, keys, prior, scores, avg, center, sd_c, poll_weight, undecided, kappa, days, cal,
              p_on, alive, city, first, second, outright, runoff_A, winner, s, w, lead, today) -> dict:
    N, C = city.shape
    cands = {c["key"]: c for c in field["candidates"]}
    top2 = np.zeros((N, C), bool)
    top2[np.arange(N), first] = True
    top2[np.arange(N), second] = True
    bins = np.arange(0, 101, 1)
    out_c = []
    for i, k in enumerate(keys):
        sh = city[:, i] * 100
        on = alive[:, i]
        hist = np.histogram(sh[on], bins=bins)[0] / N
        out_c.append({
            "key": k, "name": cands[k]["name"], "short": cands[k]["short"], "color": cands[k]["color"],
            "role": cands[k].get("role", ""), "incumbent": bool(cands[k].get("incumbent")),
            "p_on_ballot": float(p_on[i]), "objection": cands[k].get("objection"),
            "p_first": pct((first == i).mean()), "p_top2": pct(top2[:, i].mean()),
            "p_win": pct((winner == i).mean()), "p_win_outright": pct(((first == i) & outright).mean()),
            "share": {"median": round(float(np.median(sh[on])), 1) if on.any() else 0,
                      "p10": round(float(np.percentile(sh[on], 10)), 1) if on.any() else 0,
                      "p90": round(float(np.percentile(sh[on], 90)), 1) if on.any() else 0,
                      "mean": round(float(sh[on].mean()), 1) if on.any() else 0},
            "hist": [round(float(h) * 100, 2) for h in hist],
            "inputs": {"poll": pct(avg["shares"][i]) if avg["shares"] is not None else None,
                       "named_in_poll": bool(avg["named"][i]),
                       "prior": pct(prior[i]), "center": pct(center[i]), "sd_logshare": round(float(sd_c[i]), 3),
                       "poll_weight": round(float(poll_weight[i]), 2), "prior_parts": scores[k]},
        })
    out_c.sort(key=lambda c: -c["p_win"])
    # runoff pairings
    runoff = ~outright
    pairs = {}
    for a_, b_, ra, on in zip(first[runoff], second[runoff], runoff_A[runoff], runoff):
        key = tuple(sorted((keys[a_], keys[b_])))
        d = pairs.setdefault(key, [0, 0])
        d[0] += 1
        d[1] += (ra > 0.5) == (keys[a_] == key[0])
    pair_list = [{"a": k[0], "b": k[1], "p": pct(v[0] / N), "p_a_wins": pct(v[1] / v[0])}
                 for k, v in sorted(pairs.items(), key=lambda kv: -kv[1][0]) if v[0] >= 5]   # every pairing seen 5+ times
    # Johnson's ballot status, conditional
    cond = {}
    if "JOHNSON" in keys:
        j = keys.index("JOHNSON")
        for label, mask in (("johnson_on", alive[:, j]), ("johnson_off", ~alive[:, j])):
            if mask.any():
                cond[label] = {keys[i]: pct((winner[mask] == i).mean()) for i in range(C)}
    # wards: who leads, how often
    ward_lead = s.argmax(1)                                   # [n, w]
    wards = []
    for j, ward in enumerate(w["wards"]):
        counts = np.bincount(ward_lead[:, j], minlength=C) / N
        top = np.argsort(-counts)[:3]
        med = np.median(s[:, :, j], axis=0)
        wards.append({"ward": int(ward), "bloc": BLOCS[int(w["bloc"][j])], "turnout_2023": int(w["turnout"][j]),
                      "leader": keys[top[0]], "p_leader": pct(counts[top[0]]),
                      "lead_probs": {keys[i]: pct(counts[i]) for i in top if counts[i] > 0.005},
                      "median_share": {keys[i]: pct(med[i]) for i in np.argsort(-med)[:4]},
                      "johnson_runoff_2023": pct(w["johnson_runoff"][j])})
    lead_hist = np.histogram(lead * 100, bins=np.arange(0, 101, 2))[0] / N
    return {
        "as_of": today.isoformat(), "field_as_of": field["as_of"], "certified": field.get("certified", False),
        "election_day": field["election_day"], "runoff_day": field["runoff_day"], "n_sims": int(N),
        "p_runoff": pct((~outright).mean()),
        "candidates": out_c, "pairings": pair_list, "conditional": cond, "wards": wards,
        "leader_share_hist": {"bins": list(range(0, 100, 2)), "p": [round(float(x) * 100, 2) for x in lead_hist]},
        "leader_share_median": round(float(np.median(lead) * 100), 1),
        "method": {"days_poll_to_election": days, "undecided": round(float(undecided), 3), "kappa": round(kappa, 2),
                   "calibration": cal, "prior_sd": PRIOR_SD, "half_life": HALF_LIFE, "exhaust": EXHAUST,
                   "runoff_sd": RUNOFF_SD, "ward_sd": WARD_SD, "factor_share": FACTOR_SHARE,
                   "polls_used": [{"pollster": p["pollster"], "end": p["end"].isoformat(), "n": p["n"],
                                   "weight": round(wt, 3)} for p, wt in zip(avg["polls"], avg.get("weights", []))],
                   "house_effects": avg.get("house", {})},
    }


def main():
    out = run()
    print(f"P(runoff) {out['p_runoff']}%   leader share median {out['leader_share_median']}%")
    print(f"{'':16}{'win':>7}{'first':>7}{'top2':>7}{'share':>7}{'p10-p90':>12}{'poll':>7}{'prior':>7}{'center':>8}{'w_poll':>7}")
    for c in out["candidates"]:
        sh, i = c["share"], c["inputs"]
        print(f"{c['short']:16}{c['p_win']:>7}{c['p_first']:>7}{c['p_top2']:>7}{sh['median']:>7}"
              f"{sh['p10']:>6}-{sh['p90']:<5}{i['poll'] or '':>7}{i['prior']:>7}{i['center']:>8}{i['poll_weight']:>7}")
    print("pairings", out["pairings"][:5])
    print("conditional", {k: dict(sorted(v.items(), key=lambda kv: -kv[1])[:4]) for k, v in out["conditional"].items()})
    from collections import Counter
    print("ward leaders", Counter(w["leader"] for w in out["wards"]))
    print("blocs", Counter(w["bloc"] for w in out["wards"]))


if __name__ == "__main__":
    main()
