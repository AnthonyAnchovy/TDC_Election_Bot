"""Fetch 2026 results for every Senate, governor and House race and save portfolio/midterm/data/results_2026.csv.

    python portfolio/tools/fetch_midterm_results.py [--cache DIR]

Source: Wikipedia's 2026 Senate, gubernatorial and House election pages (results tables, which cite each state's
certified canvass where available). Retrieved once and saved, so the build needs no network. Columns:
  race       the data pack's id: GA-SEN, AL-GOV, TX-18, VT-AL
  d_pct      the leading non-Republican: the Democrat, or an independent who outpolled every Democrat (Nebraska,
             Idaho and South Dakota's Senate races, Alaska's House seat), matching the pack's "I" option
             (ranked-choice races: the final round)
  r_pct      the leading Republican's share
  winner     D, R or I, from the top vote-getter
  margin     d_pct - r_pct (blank when one side had no candidate, e.g. California's two-Democrat races)
"""
from __future__ import annotations

import argparse
import io
import re
import subprocess
import sys
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE.parent))
import packs  # noqa: E402

OUT = HERE / "midterm" / "data" / "results_2026.csv"
UA = "Mozilla/5.0 (portfolio research; contact via GitHub AnthonyAnchovy)"
PAGES = {"SEN": "https://en.wikipedia.org/wiki/2026_United_States_Senate_elections",
         "GOV": "https://en.wikipedia.org/wiki/2026_United_States_gubernatorial_elections",
         "HOUSE": "https://en.wikipedia.org/wiki/2026_United_States_House_of_Representatives_elections"}
CODE = {name: code for code, name in packs.STATE_NAMES.items()}
CAND = re.compile(r"([^▌]+?)\s*\(([^)]*)\)\s*([\d.]+)%")


def get(url: str, cache: Path) -> bytes:
    path = cache / re.sub(r"[^A-Za-z0-9]+", "_", url)[-80:]
    if not path.exists():
        path.write_bytes(subprocess.run(["curl", "-sfL", "--max-time", "90", "-A", UA, url], capture_output=True,
                                        check=True).stdout)
    return path.read_bytes()


def side(party: str) -> str | None:
    p = party.lower()
    return "D" if ("democratic" in p or "dfl" in p or "farmer" in p) else "R" if "republican" in p else "I" if "independent" in p else None


def parse(text: str) -> dict | None:
    cands = [(n.strip(), side(p), float(v)) for n, p, v in CAND.findall(re.sub(r"\[.*?\]", "", str(text)))]
    cands = [c for c in cands if c[1]]
    if not cands:
        return None
    final = {}                       # ranked-choice races list each round; a name's last figure is the final round
    for n, s, v in cands:
        final[n] = (n, s, v)
    if len(final) < len(cands):
        last_round = [c for c in cands[len(cands) - len(set(n for n, _, _ in cands[::-1][:len(final)])):]]
        cands = [c for c in cands if c in last_round] or list(final.values())
    best = {}
    for _, s, v in cands:
        best[s] = max(best.get(s, 0), v)
    # the opposition to the Republican: the Democrat, or an independent who ran stronger (Nebraska, Alaska)
    d = max(best.get("D", 0), best.get("I", 0)) or None
    r = best.get("R")
    winner = max(cands, key=lambda c: c[2])[1]
    return {"d_pct": d, "r_pct": r, "winner": winner,
            "margin": round(d - r, 2) if d is not None and r is not None else None,
            "candidates": "; ".join(f"{n} ({s}) {v}" for n, s, v in cands)}


def statewide(html: bytes, office: str) -> list[dict]:
    rows = []
    for t in pd.read_html(io.BytesIO(html)):
        cols = [c[-1] if isinstance(c, tuple) else c for c in t.columns]
        t.columns = cols
        cand = next((c for c in cols if str(c).startswith("Candidates")), None)
        if cand is None or "State" not in cols:
            continue
        for _, r in t.iterrows():          # the main table, then the specials table; first one wins per state
            name = re.sub(r"\[.*?\]|\(.*?\)", "", str(r["State"])).strip()
            race = f"{CODE.get(name)}-{office}"
            if name in CODE and race not in {x["race"] for x in rows} and (got := parse(r[cand])):
                rows.append({"race": race, "office": office, **got})
    return rows


def house(html: bytes) -> list[dict]:
    rows = {}
    for t in pd.read_html(io.BytesIO(html)):
        cols = [c[-1] if isinstance(c, tuple) else c for c in t.columns]
        cand = next((c for c in cols if str(c).startswith("Candidates")), None)
        place = "Location" if "Location" in cols else "District" if "District" in cols else None
        if cand is None or place is None:
            continue
        t.columns = cols
        for _, r in t.iterrows():
            m = re.match(r"(.+?)\s+(\d+|at-large)", re.sub(r"\[.*?\]", "", str(r[place])).strip(), re.I)
            if not m or m.group(1) not in CODE:
                continue
            num = "AL" if m.group(2).lower() == "at-large" else f"{int(m.group(2)):02d}"
            got = parse(r[cand])
            if got and "New member elected" not in str(r.get("Results", "")):   # earlier specials, not Nov 3
                rows[f"{CODE[m.group(1)]}-{num}"] = {"race": f"{CODE[m.group(1)]}-{num}", "office": "HOUSE", **got}
    return list(rows.values())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", type=Path, default=Path("/tmp/midterm_cache"))
    args = ap.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    rows = statewide(get(PAGES["SEN"], args.cache), "SEN") + statewide(get(PAGES["GOV"], args.cache), "GOV") \
        + house(get(PAGES["HOUSE"], args.cache))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    df = pd.DataFrame(rows).drop_duplicates("race", keep="last").sort_values(["office", "race"])
    df.to_csv(OUT, index=False)
    print(df.groupby("office").size().to_dict(), "->", OUT)


if __name__ == "__main__":
    main()
