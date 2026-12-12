"""Fetch the historical inputs for the Chicago model once and save them as CSVs in portfolio/chicago/data/.

    python portfolio/tools/fetch_chicago_history.py [--cache DIR]

The daily build reads only the saved CSVs, so it needs no network and no shapely. Re-run this only to refresh.

What it writes, and from where:
  polls_history.csv     first-round polls of the 2019 and 2023 races (Wikipedia polling tables), long format
  results_history.csv   certified first-round results of 2019 and 2023 (Wikipedia, from the Board's canvass)
  ward2023_first.csv    2023 first round by ward, vote counts, on the 2015 ward map the election used
                        (NBC Chicago's Datawrapper chart QxjDD v2, an election-night snapshot: ~90% of the final count)
  runoff2023_precinct.csv  2023 runoff by precinct (NBC Chicago's Datawrapper chart MRbzZ v8, ~91% of the final count)
  precinct_ward.csv     each 2022-map precinct (the map both 2023 rounds used) placed in a ward of the 2023- ward map
                        the 2027 election uses, by a point inside the precinct (City of Chicago data portal datasets
                        ruvz-nczq and p293-wvbd)
"""
from __future__ import annotations

import argparse
import io
import json
import re
import subprocess
from pathlib import Path

import pandas as pd

OUT = Path(__file__).resolve().parents[1] / "chicago" / "data"
UA = "Mozilla/5.0 (portfolio research; contact via GitHub AnthonyAnchovy)"
SOURCES = {
    "wiki2023": "https://en.wikipedia.org/wiki/2023_Chicago_mayoral_election",
    "wiki2019": "https://en.wikipedia.org/wiki/2019_Chicago_mayoral_election",
    "first2023": "https://datawrapper.dwcdn.net/QxjDD/2/dataset.csv",
    "runoff2023": "https://datawrapper.dwcdn.net/MRbzZ/8/dataset.csv",
    "precincts": "https://data.cityofchicago.org/resource/ruvz-nczq.geojson?$limit=5000",
    "wards": "https://data.cityofchicago.org/resource/p293-wvbd.geojson?$limit=100",
}
ELECTION_DAY = {2019: "2019-02-26", 2023: "2023-02-28"}
MONTHS = {m: i for i, m in enumerate(["January", "February", "March", "April", "May", "June", "July", "August",
                                      "September", "October", "November", "December"], 1)}


def get(key: str, cache: Path) -> bytes:
    path = cache / re.sub(r"[^A-Za-z0-9]+", "_", key)
    if not path.exists():
        data = subprocess.run(["curl", "-sfL", "--max-time", "90", "-A", UA, SOURCES[key]], capture_output=True,
                              check=True).stdout
        path.write_bytes(data)
    return path.read_bytes()


def end_date(text: str, year: int) -> str | None:
    """'February 23–26, 2023' -> 2023-02-26; 'January 31–February 3, 2023' -> 2023-02-03."""
    text = re.sub(r"\[.*?\]", "", str(text)).replace("–", "-").replace("—", "-")
    found = re.findall(r"([A-Z][a-z]+)\s+(\d{1,2})", text)
    tail = re.search(r"-\s*(\d{1,2}),", text)
    if not found:
        return None
    month, day = found[-1]
    if tail and len(found) == 1:
        day = tail.group(1)
    yr = re.search(r"(20\d\d)", text)
    return f"{int(yr.group(1)) if yr else year}-{MONTHS[month]:02d}-{int(day):02d}" if month in MONTHS else None


def num(cell) -> float | None:
    m = re.search(r"(\d+(?:\.\d+)?)", str(cell).replace(",", ""))
    return float(m.group(1)) if m and str(cell).strip() not in ("–", "-", "nan", "—N/a") else None


def clean(name: str) -> str:
    return re.sub(r"\[.*?\]|\(.*?\)", "", str(name)).strip()


def polls(html: bytes, year: int, first_col: str) -> pd.DataFrame:
    tables = pd.read_html(io.BytesIO(html))
    t = next(t for t in tables if first_col in [str(c) for c in t.columns] and t.shape[1] >= 14)
    cols = [str(c) for c in t.columns]
    src = cols[0]
    date_col = next(c for c in cols if c.startswith("Date"))
    n_col = next(c for c in cols if c.startswith("Sample"))
    skip = {src, date_col, n_col, "Poll sponsor", "Margin of error", "Other"} | {c for c in cols if "rating" in c}
    cand = [c for c in cols if c not in skip and c != "Undecided"]
    rows = []
    for _, r in t.iterrows():
        if pd.isna(r[src]) or end_date(r[date_col], year) is None:
            continue
        und = num(r["Undecided"]) if "Undecided" in cols else None
        for c in cand:
            pct = num(r[c])
            if pct is not None:
                rows.append({"year": year, "pollster": clean(r[src]), "end": end_date(r[date_col], year),
                             "n": num(r[n_col]), "candidate": clean(c), "pct": pct, "undecided": und})
    return pd.DataFrame(rows)


def results(html: bytes, year: int) -> pd.DataFrame:
    tables = pd.read_html(io.BytesIO(html))
    t = next(t for t in tables if list(map(str, t.columns))[:4] == ["Candidate", "Candidate.1", "Votes", "%"])
    t = t[~t["Candidate"].astype(str).str.contains("Total|Write-in|write-in|Turnout|Registered", regex=True)]
    out = pd.DataFrame({"year": year, "candidate": t["Candidate"].map(clean), "votes": t["Votes"].map(num)})
    return out.dropna()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", type=Path, default=Path("/tmp/chicago_history_cache"))
    args = ap.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    p = pd.concat([polls(get("wiki2019", args.cache), 2019, "Poll source"),
                   polls(get("wiki2023", args.cache), 2023, "Pollster")])
    p["election_day"] = p["year"].map(ELECTION_DAY)
    p.to_csv(OUT / "polls_history.csv", index=False)
    r = pd.concat([results(get("wiki2019", args.cache), 2019), results(get("wiki2023", args.cache), 2023)])
    r.to_csv(OUT / "results_history.csv", index=False)

    first = pd.read_csv(io.BytesIO(get("first2023", args.cache)))
    keep = {"Ward": "ward"}
    for c in first.columns:
        if c not in ("Ward", "Winner Name") and not c.endswith("%"):
            keep[c] = clean(c).title().replace('"Chuy" ', "").replace("L. ", "").replace("E. ", "").replace("T. ", "")
    first[list(keep)].rename(columns=keep).to_csv(OUT / "ward2023_first.csv", index=False)

    run = pd.read_csv(io.BytesIO(get("runoff2023", args.cache)), dtype={"ID": str})
    run = run.rename(columns={"ID": "precinct", "Ward": "ward_2015", "Votes": "votes", "Brandon Johnson": "Johnson",
                              "Paul Vallas": "Vallas"})[["precinct", "ward_2015", "votes", "Johnson", "Vallas"]]
    for c in ("votes", "Johnson", "Vallas"):
        run[c] = pd.to_numeric(run[c].astype(str).str.replace(",", ""), errors="coerce").fillna(0).astype(int)
    run.to_csv(OUT / "runoff2023_precinct.csv", index=False)

    from shapely.geometry import shape   # only this step needs shapely
    pre = json.loads(get("precincts", args.cache))["features"]
    wards = [(int(f["properties"]["ward"]), shape(f["geometry"])) for f in json.loads(get("wards", args.cache))["features"]]
    rows = []
    for f in pre:
        pt = shape(f["geometry"]).representative_point()
        hit = [w for w, g in wards if g.contains(pt)]
        rows.append({"precinct": f["properties"]["ward_precinct"], "ward_2015": int(f["properties"]["ward"]),
                     "ward": hit[0] if hit else None, "lon": round(pt.x, 5), "lat": round(pt.y, 5)})
    pd.DataFrame(rows).to_csv(OUT / "precinct_ward.csv", index=False)
    print({f.name: sum(1 for _ in open(f)) - 1 for f in sorted(OUT.glob("*.csv"))})


if __name__ == "__main__":
    main()
