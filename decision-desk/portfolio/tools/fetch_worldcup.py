"""Fetch the inputs for the 2026 World Cup piece once and save them in portfolio/worldcup/data/.

    python portfolio/tools/fetch_worldcup.py [--cache DIR]

  results.csv.gz   every men's international since 1872 with scores, tournament and venue (Mart Jürisoo's open
                   dataset, github.com/martj42/international_results, CC0). Knockout scores include extra time.
  shootouts.csv    penalty shootout winners from the same dataset
  groups.csv       the twelve 2026 groups, A to L, with each team's final position (Wikipedia, 2026 FIFA World Cup)
"""
from __future__ import annotations

import argparse
import gzip
import io
import re
import subprocess
from pathlib import Path

import pandas as pd

OUT = Path(__file__).resolve().parents[1] / "worldcup" / "data"
UA = "Mozilla/5.0 (portfolio research; contact via GitHub AnthonyAnchovy)"
RAW = "https://raw.githubusercontent.com/martj42/international_results/master/"
WIKI = "https://en.wikipedia.org/wiki/2026_FIFA_World_Cup"
NAMES = {"Czechia": "Czech Republic", "Korea Republic": "South Korea", "IR Iran": "Iran", "Türkiye": "Turkey",
         "Côte d'Ivoire": "Ivory Coast", "Cabo Verde": "Cape Verde", "Curaçao": "Curaçao", "USA": "United States"}


def get(url: str, cache: Path) -> bytes:
    path = cache / re.sub(r"[^A-Za-z0-9]+", "_", url)[-60:]
    if not path.exists():
        path.write_bytes(subprocess.run(["curl", "-sfL", "--max-time", "90", "-A", UA, url], capture_output=True,
                                        check=True).stdout)
    return path.read_bytes()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", type=Path, default=Path("/tmp/worldcup_cache"))
    args = ap.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    res = get(RAW + "results.csv", args.cache)
    with gzip.open(OUT / "results.csv.gz", "wb", compresslevel=9) as f:
        f.write(res)
    (OUT / "shootouts.csv").write_bytes(get(RAW + "shootouts.csv", args.cache))
    teams_2026 = set()
    df = pd.read_csv(io.BytesIO(res))
    wc = df[(df.tournament == "FIFA World Cup") & (df.date >= "2026-06-01")]
    teams_2026 = set(wc.home_team) | set(wc.away_team)
    rows = []
    tables = [t for t in pd.read_html(io.BytesIO(get(WIKI, args.cache)))
              if "Pos" in map(str, t.columns) and any(str(c).startswith("Team") for c in t.columns) and len(t) == 4]
    for letter, t in zip("ABCDEFGHIJKL", tables[:12]):
        col = next(c for c in t.columns if str(c).startswith("Team"))
        for pos, name in zip(t["Pos"], t[col]):
            name = re.sub(r"\s*\(.*?\)|\[.*?\]", "", str(name)).strip()
            rows.append({"group": letter, "pos": int(pos), "team": NAMES.get(name, name)})
    g = pd.DataFrame(rows)
    missing = sorted(set(g.team) - teams_2026)
    if len(g) != 48 or missing:
        raise SystemExit(f"groups don't match the results file: {len(g)} rows, unknown names {missing}")
    g.to_csv(OUT / "groups.csv", index=False)
    print(f"{len(df)} internationals, {len(wc)} World Cup 2026 matches, 48 teams in 12 groups -> {OUT}")


if __name__ == "__main__":
    main()
