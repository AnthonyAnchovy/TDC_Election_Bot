"""2026 World Cup: an Elo forecast run as if live, scored against what happened.

    python -m portfolio.worldcup

1. Elo ratings from every men's international since 1872, the World Football Elo method: K by competition (60 World
   Cup, 50 continental finals, 40 qualifiers and major tournaments, 30 other tournaments, 20 friendlies), a
   goal-difference multiplier, 100 points for playing at home, shootouts counted as draws.
2. A match model: each side's goals are Poisson, with means exp(a ± b·d/400) where d is the rating gap (home edge
   included). a and b are fitted by maximum likelihood on competitive internationals from 1994 to the day before
   the tournament. One model gives win/draw/loss chances and scorelines (for group tiebreakers).
3. As if live: before each of the 104 matches, the forecast uses ratings updated through the previous match. A
   frozen version (ratings as of June 10, never updated) and a base-rate version are scored alongside.
4. Title odds at six checkpoints: before kickoff (groups simulated, best third-placed teams slotted into the real
   round-of-32 bracket), and before the round of 32, 16, quarterfinals, semifinals and final (the real bracket).
   Knockout draws go to penalties, a coin flip.

Scores: ranked probability score (RPS, the standard for three-way football forecasts; lower is better), log loss,
and how often the likeliest outcome happened.
"""
from __future__ import annotations

import csv
import gzip
import math
from collections import defaultdict
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parent / "worldcup" / "data"
START = "2026-06-11"
FIT_FROM = "1994-01-01"
HOME = 100
N_SIMS = 20000
SEED = 2026
MAJOR = ("UEFA Euro", "Copa América", "African Cup of Nations", "AFC Asian Cup", "Gold Cup",
         "Confederations Cup", "CONCACAF Championship", "Oceania Nations Cup")
STAGES = ["Group stage", "Round of 32", "Round of 16", "Quarterfinals", "Semifinals", "Third place", "Final"]


def k_factor(tournament: str) -> int:
    if tournament == "FIFA World Cup":
        return 60
    if "qualification" in tournament:
        return 40
    if tournament in MAJOR:
        return 50
    if tournament == "Friendly":
        return 20
    return 40 if "Nations League" in tournament else 30


def g_mult(gd: int) -> float:
    gd = abs(gd)
    return 1.0 if gd <= 1 else 1.5 if gd == 2 else (11 + gd) / 8


def load_matches() -> list[dict]:
    with gzip.open(DATA / "results.csv.gz", "rt", encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if r["home_score"] not in ("", "NA")]
    for r in rows:
        r["hs"], r["as"] = int(r["home_score"]), int(r["away_score"])
        r["neutral"] = r["neutral"].upper() == "TRUE"
    rows.sort(key=lambda r: r["date"])           # stable: same-day order kept from the file
    return rows


def shootouts() -> dict:
    with open(DATA / "shootouts.csv", encoding="utf-8") as f:
        return {(r["date"], r["home_team"], r["away_team"]): r["winner"] for r in csv.DictReader(f)}


def elo_history(matches: list[dict]) -> tuple[dict, list]:
    """Run Elo through every match. Returns final ratings and, per match, the ratings before it."""
    rating = defaultdict(lambda: 1500.0)
    before = []
    for m in matches:
        h, a = m["home_team"], m["away_team"]
        rh, ra = rating[h], rating[a]
        before.append((rh, ra))
        dr = rh - ra + (0 if m["neutral"] else HOME)
        we = 1 / (10 ** (-dr / 400) + 1)
        w = 1.0 if m["hs"] > m["as"] else 0.5 if m["hs"] == m["as"] else 0.0
        delta = k_factor(m["tournament"]) * g_mult(m["hs"] - m["as"]) * (w - we)
        rating[h], rating[a] = rh + delta, ra - delta
    return dict(rating), before


# ------------------------------------------------------------------ match model
GOALS = np.arange(11)
LOGFACT = np.array([math.lgamma(k + 1) for k in GOALS])


def pmf(mu: np.ndarray) -> np.ndarray:
    return np.exp(GOALS[None] * np.log(mu)[:, None] - mu[:, None] - LOGFACT[None])


def fit_goals(d: np.ndarray, hg: np.ndarray, ag: np.ndarray) -> tuple[float, float]:
    """Maximum likelihood for mu_home = exp(a + b d/400), mu_away = exp(a - b d/400), by grid then refine."""
    x = d / 400

    def ll(a, b):
        mh, ma = np.exp(a + b * x), np.exp(a - b * x)
        return float((hg * np.log(mh) - mh + ag * np.log(ma) - ma).sum())
    best = max(((ll(a, b), a, b) for a in np.linspace(-0.2, 0.6, 41) for b in np.linspace(0.2, 1.6, 57)))
    _, a, b = best
    for step in (0.01, 0.002):
        best = max(((ll(a + i * step, b + j * step), a + i * step, b + j * step)
                    for i in range(-5, 6) for j in range(-5, 6)))
        _, a, b = best
    return float(a), float(b)


def outcome_probs(d: np.ndarray, a: float, b: float) -> np.ndarray:
    """[n, 3]: P(first team wins), P(draw), P(second team wins) for rating gaps d (first minus second, home in)."""
    d = np.atleast_1d(np.asarray(d, float))
    ph, pa = pmf(np.exp(a + b * d / 400)), pmf(np.exp(a - b * d / 400))
    joint = ph[:, :, None] * pa[:, None, :]
    win = np.tril(np.ones((11, 11)), -1)[None]
    out = np.stack([(joint * win).sum((1, 2)), np.trace(joint, axis1=1, axis2=2),
                    (joint * win.transpose(0, 2, 1)).sum((1, 2))], 1)
    return out / out.sum(1, keepdims=True)


def rps(p: np.ndarray, y: int) -> float:
    cum_p = np.cumsum(p)[:2]
    cum_y = np.cumsum(np.eye(3)[y])[:2]
    return float(((cum_p - cum_y) ** 2).sum() / 2)


# ------------------------------------------------------------------ the tournament
def tournament(matches: list[dict]) -> list[dict]:
    wc = [m for m in matches if m["tournament"] == "FIFA World Cup" and m["date"] >= START]
    if len(wc) != 104:
        raise ValueError(f"expected 104 World Cup matches, found {len(wc)}")
    for i, m in enumerate(wc):
        m["stage"] = (STAGES[0] if i < 72 else STAGES[1] if i < 88 else STAGES[2] if i < 96 else
                      STAGES[3] if i < 100 else STAGES[4] if i < 102 else STAGES[5] if i == 102 else STAGES[6])
    return wc


def load_groups() -> dict:
    with open(DATA / "groups.csv", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    return {"of": {r["team"]: r["group"] for r in rows},
            "pos": {r["team"]: int(r["pos"]) for r in rows},
            "teams": {g: [r["team"] for r in rows if r["group"] == g] for g in "ABCDEFGHIJKL"}}


def winner_of(m: dict, so: dict) -> str:
    if m["hs"] != m["as"]:
        return m["home_team"] if m["hs"] > m["as"] else m["away_team"]
    return so.get((m["date"], m["home_team"], m["away_team"]), m["home_team"])


def bracket(wc: list[dict], groups: dict, so: dict) -> dict:
    """The real knockout tree: round-of-32 slots as group positions, and which earlier matches feed each later one."""
    r32 = [m for m in wc if m["stage"] == "Round of 32"]
    slots = []
    for m in r32:
        slots.append(tuple(f"{groups['pos'][t]}{groups['of'][t]}" for t in (m["home_team"], m["away_team"])))
    rounds = [r32]
    for st in STAGES[2:5] + ["Final"]:
        rounds.append([m for m in wc if m["stage"] == st])
    feeds = []                         # feeds[r][j] = (i1, i2): match j of round r+1 is the winners of i1 and i2
    for r in range(len(rounds) - 1):
        win = {winner_of(m, so): i for i, m in enumerate(rounds[r])}
        feeds.append([(win[m["home_team"]], win[m["away_team"]]) for m in rounds[r + 1]])
    return {"slots": slots, "feeds": feeds, "rounds": rounds}


def play_knockout(teams: np.ndarray, rating: dict, feeds: list, a: float, b: float, rng, start_round: int) -> np.ndarray:
    """teams: [n_sims, n_matches, 2] team indices for the round `start_round`. Returns the champion index per sim."""
    names = sorted(rating)
    r = np.array([rating[t] for t in names])
    cur = teams
    for rnd in range(start_round, len(feeds) + 1):
        d = r[cur[:, :, 0]] - r[cur[:, :, 1]]
        p = outcome_probs(d.ravel(), a, b).reshape(*d.shape, 3)
        u = rng.random(d.shape)
        first = (u < p[..., 0]) | ((u >= p[..., 0]) & (u < p[..., 0] + p[..., 1]) & (rng.random(d.shape) < 0.5))
        winners = np.where(first, cur[:, :, 0], cur[:, :, 1])
        if rnd == len(feeds):
            return winners[:, 0]
        f = np.array(feeds[rnd])
        cur = np.stack([winners[:, f[:, 0]], winners[:, f[:, 1]]], -1)
    raise AssertionError


def title_odds_bracket(round_matches: list[dict], rnd: int, rating: dict, br: dict, a, b, n, rng) -> dict:
    names = sorted(rating)
    idx = {t: i for i, t in enumerate(names)}
    teams = np.array([[idx[m["home_team"]], idx[m["away_team"]]] for m in round_matches])
    champ = play_knockout(np.broadcast_to(teams, (n, *teams.shape)).copy(), rating, br["feeds"], a, b, rng, rnd)
    counts = np.bincount(champ, minlength=len(names)) / n
    return {names[i]: float(counts[i]) for i in np.nonzero(counts)[0]}


def title_odds_pre(groups: dict, group_matches: list[dict], rating: dict, br: dict, a, b, n, rng) -> dict:
    """Simulate the 72 group matches (Poisson scorelines), rank groups by points, goal difference, goals scored, then
    a coin; take the top two and the eight best third-placed teams; slot thirds into the real bracket's third-place
    slots at random, never against a team from their own group."""
    names = sorted(rating)
    idx = {t: i for i, t in enumerate(names)}
    r = np.array([rating[t] for t in names])
    gm = np.array([[idx[m["home_team"]], idx[m["away_team"]]] for m in group_matches])
    home = np.array([0 if m["neutral"] else HOME for m in group_matches])
    d = r[gm[:, 0]] - r[gm[:, 1]] + home
    hg = rng.poisson(np.exp(a + b * d / 400), size=(n, len(gm)))
    ag = rng.poisson(np.exp(a - b * d / 400), size=(n, len(gm)))
    T = len(names)
    pts, gd, gf = np.zeros((n, T)), np.zeros((n, T)), np.zeros((n, T))
    for j, (h, aw) in enumerate(gm):
        pts[:, h] += np.where(hg[:, j] > ag[:, j], 3, np.where(hg[:, j] == ag[:, j], 1, 0))
        pts[:, aw] += np.where(ag[:, j] > hg[:, j], 3, np.where(hg[:, j] == ag[:, j], 1, 0))
        gd[:, h] += hg[:, j] - ag[:, j]
        gd[:, aw] += ag[:, j] - hg[:, j]
        gf[:, h] += hg[:, j]
        gf[:, aw] += ag[:, j]
    key = pts * 1e6 + (gd + 50) * 1e3 + gf + rng.random((n, T))
    letters = "ABCDEFGHIJKL"
    pos_team = {}
    third_key = []
    for g in letters:
        members = np.array([idx[t] for t in groups["teams"][g]])
        order = members[np.argsort(-key[:, members], axis=1)]          # [n, 4]
        for p in range(3):
            pos_team[f"{p + 1}{g}"] = order[:, p]
        third_key.append(key[np.arange(n), order[:, 2]])
    third_key = np.stack(third_key, 1)                                  # [n, 12]
    best8 = np.argsort(-third_key, axis=1)[:, :8]                       # group numbers of qualifying thirds
    slots = br["slots"]
    third_slots = [(i, s) for i, pair in enumerate(slots) for s in range(2) if pair[s].startswith("3")]
    teams = np.zeros((n, len(slots), 2), int)
    for i, pair in enumerate(slots):
        for s in range(2):
            if not pair[s].startswith("3"):
                teams[:, i, s] = pos_team[pair[s]]
    for k in range(n):                                                   # thirds: a random valid matching
        qual = list(best8[k])
        for _ in range(50):
            rng.shuffle(qual)
            ok = all(letters[g] != slots[i][1 - s][-1] for (i, s), g in zip(third_slots, qual))
            if ok:
                break
        for (i, s), g in zip(third_slots, qual):
            teams[k, i, s] = pos_team[f"3{letters[g]}"][k]
    champ = play_knockout(teams, rating, br["feeds"], a, b, rng, 0)
    counts = np.bincount(champ, minlength=T) / n
    return {names[i]: float(counts[i]) for i in np.nonzero(counts)[0]}


# ------------------------------------------------------------------ run
def run(n_sims: int = N_SIMS, seed: int = SEED) -> dict:
    matches = load_matches()
    so = shootouts()
    final_rating, before = elo_history(matches)
    pre = [(m, rb) for m, rb in zip(matches, before) if m["date"] < START]
    # fit the goal model on competitive matches since 1994, ratings as they stood before each match
    fit = [(m, rb) for m, rb in pre if m["date"] >= FIT_FROM and m["tournament"] != "Friendly"]
    d = np.array([rb[0] - rb[1] + (0 if m["neutral"] else HOME) for m, rb in fit])
    a, b = fit_goals(d, np.array([m["hs"] for m, _ in fit]), np.array([m["as"] for m, _ in fit]))
    frozen = elo_history([m for m, _ in pre])[0]              # ratings on the eve of the tournament
    wc = tournament(matches)
    groups = load_groups()
    pos_of = {id(m): i for i, m in enumerate(matches)}
    # draw base rate in World Cup finals 1998-2022 (all 64-match tournaments, scores after extra time)
    past = [m for m in matches if m["tournament"] == "FIFA World Cup" and "1998" <= m["date"][:4] <= "2022"]
    p_draw = sum(m["hs"] == m["as"] for m in past) / len(past)
    rows, scores = [], {"live": [], "frozen": [], "base": []}
    for m in wc:
        rh, ra = before[pos_of[id(m)]]
        home = 0 if m["neutral"] else HOME
        p_live = outcome_probs(rh - ra + home, a, b)[0]
        p_frz = outcome_probs(frozen.get(m["home_team"], 1500) - frozen.get(m["away_team"], 1500) + home, a, b)[0]
        p_base = np.array([(1 - p_draw) / 2, p_draw, (1 - p_draw) / 2])
        y = 0 if m["hs"] > m["as"] else 1 if m["hs"] == m["as"] else 2
        for name, p in (("live", p_live), ("frozen", p_frz), ("base", p_base)):
            scores[name].append((p, y))
        rows.append({"date": m["date"], "stage": m["stage"], "home": m["home_team"], "away": m["away_team"],
                     "score": f"{m['hs']}-{m['as']}", "neutral": m["neutral"],
                     "shootout": so.get((m["date"], m["home_team"], m["away_team"])) if y == 1 else None,
                     "elo": [round(rh), round(ra)], "p": [round(float(x), 3) for x in p_live],
                     "p_result": round(float(p_live[y]), 3), "rps": round(rps(p_live, y), 4)})

    def summary(ps):
        P = np.array([p for p, _ in ps])
        Y = np.array([y for _, y in ps])
        return {"n": len(ps), "rps": round(float(np.mean([rps(p, y) for p, y in ps])), 4),
                "log_loss": round(float(-np.mean(np.log(P[np.arange(len(Y)), Y]))), 4),
                "brier": round(float(((P - np.eye(3)[Y]) ** 2).sum(1).mean()), 4),
                "top_pick_right": round(float(np.mean(P.argmax(1) == Y)), 4)}
    score_out = {k: summary(v) for k, v in scores.items()}
    for k in ("live", "frozen"):
        for st in ("group", "knockout"):
            sub = [s for s, r in zip(scores[k], rows) if (r["stage"] == "Group stage") == (st == "group")]
            score_out[k][st] = summary(sub)
    # calibration: every outcome probability of the live forecast, binned
    allp = [(float(p[j]), int(y == j)) for p, y in scores["live"] for j in range(3)]
    cal = []
    for lo, hi in [(0, .1), (.1, .2), (.2, .3), (.3, .4), (.4, .5), (.5, .6), (.6, .7), (.7, 1.01)]:
        bin_ = [(p, o) for p, o in allp if lo <= p < hi]
        if bin_:
            cal.append({"bin": f"{lo:.0%}-{min(hi, 1):.0%}", "n": len(bin_),
                        "forecast": round(float(np.mean([p for p, _ in bin_])), 3),
                        "observed": round(float(np.mean([o for _, o in bin_])), 3)})
    # title odds at checkpoints
    rng = np.random.default_rng(seed)
    br = bracket(wc, groups, so)
    checkpoints = []
    rating_at = lambda idx: elo_history(matches[:idx])[0]
    first_idx = {st: min(pos_of[id(m)] for m in wc if m["stage"] == st) for st in STAGES}
    group_matches = [m for m in wc if m["stage"] == "Group stage"]
    r0 = rating_at(first_idx["Group stage"])
    checkpoints.append({"label": "Before kickoff", "date": wc[0]["date"],
                        "odds": title_odds_pre(groups, group_matches, r0, br, a, b, n_sims, rng)})
    for rnd, st in enumerate(["Round of 32", "Round of 16", "Quarterfinals", "Semifinals", "Final"]):
        rr = rating_at(first_idx[st])
        checkpoints.append({"label": f"Before the {st.lower()}" if st != "Final" else "Before the final",
                            "date": min(m["date"] for m in wc if m["stage"] == st),
                            "odds": title_odds_bracket(br["rounds"][rnd], rnd, rr, br, a, b, n_sims, rng)})
    for c in checkpoints:
        c["odds"] = dict(sorted(((t, round(p * 100, 1)) for t, p in c["odds"].items() if p >= 0.0005),
                                key=lambda kv: -kv[1]))
    champion = winner_of(wc[-1], so)
    upsets = sorted(rows, key=lambda r: r["p_result"])[:8]
    top_pre = sorted(((t, r0[t]) for t in groups["of"]), key=lambda kv: -kv[1])
    return {"model": {"a": round(a, 4), "b": round(b, 4), "fit_matches": len(fit), "home": HOME,
                      "draw_base_rate": round(p_draw, 3), "n_sims": n_sims,
                      "mean_goals_even": round(2 * math.exp(a), 2)},
            "scores": score_out, "calibration": cal, "matches": rows, "checkpoints": checkpoints,
            "champion": champion, "runner_up": wc[-1]["away_team"] if champion == wc[-1]["home_team"] else wc[-1]["home_team"],
            "champion_odds_path": [{"label": c["label"], "p": c["odds"].get(champion, 0.0)} for c in checkpoints],
            "upsets": upsets,
            "elo_before": [{"team": t, "elo": round(r), "group": groups["of"][t]} for t, r in top_pre],
            "source": "github.com/martj42/international_results (CC0); groups from Wikipedia"}


def main():
    out = run(n_sims=10000)
    print("model", out["model"])
    for k, v in out["scores"].items():
        print(k, {kk: vv for kk, vv in v.items() if kk not in ("group", "knockout")}, v.get("group", {}).get("rps"), v.get("knockout", {}).get("rps"))
    print("calibration", out["calibration"])
    for c in out["checkpoints"]:
        print(c["label"], list(c["odds"].items())[:6])
    print("champion", out["champion"], out["champion_odds_path"])
    print("upsets", [(u["home"], u["away"], u["score"], u["p_result"]) for u in out["upsets"][:5]])
    print("top elo", out["elo_before"][:8])


if __name__ == "__main__":
    main()
