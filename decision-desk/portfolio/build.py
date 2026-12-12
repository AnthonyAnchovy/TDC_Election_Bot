"""Rebuild every JSON file the portfolio site reads.

    python -m portfolio.build [--sims N] [--today YYYY-MM-DD]

Writes to portfolio/site/data/:
  chicago_forecast.json   the forecast: candidates, runoff pairings, wards, inputs and method numbers
  chicago_timeline.json   one topline row per build date, so the site can draw the forecast over time
  chicago_wards.geojson   the 50 wards of the 2023- map, from the data pack's outlines
  chicago_field.json      the field file, with sources, for the candidate table
  chicago_polls.json      every poll of the race, used or excluded, for the poll table
  chicago_sim.json        the inputs the in-browser simulator (simulator.html) reruns the model from
  midterm_scorecard.json  the 2026 retrospective: forecast scores, race table, Senate seats, the desk's calls
  worldcup.json           the 2026 World Cup as if live: every match's forecast, scores, title odds by round
  datacenter.json         the data center power tool's inputs: EIA 2025 sales, capacity factors, presets, sources

The build is deterministic for a given date and inputs (fixed seeds), so a daily run that changes nothing writes
nothing new.
"""
from __future__ import annotations

import argparse
import csv
import json
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE_DATA = HERE / "site" / "data"
PACK_SHAPES = HERE.parent / "packs" / "2027-chicago-mayor" / "shapes.json"


def write(name: str, obj, text: str | None = None) -> Path:
    SITE_DATA.mkdir(parents=True, exist_ok=True)
    path = SITE_DATA / name
    if text is None:
        text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"
    if not path.exists() or path.read_text(encoding="utf-8") != text:
        path.write_text(text, encoding="utf-8")
    return path


def wards_geojson() -> dict:
    parts = json.loads(PACK_SHAPES.read_text(encoding="utf-8"))["places"]["CHI"]["parts"]
    feats = [{"type": "Feature", "properties": {"ward": int(w)},
              "geometry": {"type": "MultiPolygon", "coordinates": [[ring] for ring in rings]}}
             for w, rings in sorted(parts.items(), key=lambda kv: int(kv[0]))]
    return {"type": "FeatureCollection", "features": feats}


def places_lookup() -> dict:
    """Community areas and wards for "Find your ward": each area's wards by share of its land, and each ward's
    areas by share of the ward's land (from chicago/data/community_ward.csv, built by tools/fetch_community_areas.py)."""
    with open(HERE / "chicago" / "data" / "community_ward.csv", encoding="utf-8", newline="") as fh:
        rows = list(csv.DictReader(fh))
    areas: dict[str, dict] = {}
    wards: dict[str, list] = {}
    for r in rows:
        a = areas.setdefault(r["community_area"], {"num": int(r["area_num"]), "name": r["community_area"], "wards": []})
        if float(r["share_of_area"]) >= 0.03:
            a["wards"].append([int(r["ward"]), round(100 * float(r["share_of_area"]))])
        if float(r["share_of_ward"]) >= 0.05:
            wards.setdefault(str(int(r["ward"])), []).append([r["community_area"], round(100 * float(r["share_of_ward"]))])
    for a in areas.values():
        a["wards"].sort(key=lambda x: -x[1])
    for v in wards.values():
        v.sort(key=lambda x: -x[1])
    return {"source": "City of Chicago data portal: community areas (igwz-8jzy) and wards (p293-wvbd), "
                      "overlap by land area", "areas": sorted(areas.values(), key=lambda a: a["name"]),
            "wards": dict(sorted(wards.items(), key=lambda kv: int(kv[0])))}


def timeline_row(out: dict) -> dict:
    return {"date": out["as_of"], "p_runoff": out["p_runoff"],
            "p_win": {c["key"]: c["p_win"] for c in out["candidates"]},
            "median_share": {c["key"]: c["share"]["median"] for c in out["candidates"]}}


def polls_table() -> list[dict]:
    """Every poll in portfolio/chicago/polls.csv, used or not, for the forecast page's poll table."""
    import csv
    from portfolio import chicago_model
    rows = []
    with open(chicago_model.CHI / "polls.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            num = lambda v: float(v) if v not in (None, "") else None
            rows.append({"pollster": r["pollster"], "sponsor": r["sponsor"], "start": r["start"], "end": r["end"],
                         "n": num(r["n"]), "population": r["population"], "partisan": r["partisan"],
                         "used": r["include"].strip() == "1", "note": r["note"],
                         "shares": {k: num(r[k]) for k in ("GIANNOULIAS", "JOHNSON", "MENDOZA", "WILSON", "QUIGLEY", "PAPPAS")},
                         "undecided": num(r["undecided"]), "source": r["source"].split(";")[0].strip()})
    return rows


def build_chicago(n_sims: int, today: date | None) -> dict:
    from portfolio import chicago_model
    field = chicago_model.load_field()
    out = chicago_model.run(field=field, today=today, n_sims=n_sims)
    write("chicago_forecast.json", out)
    write("chicago_polls.json", polls_table())
    from portfolio import chicago_sim
    write("chicago_sim.json", chicago_sim.export(field=field, today=today))
    write("chicago_field.json", field)
    write("chicago_wards.geojson", wards_geojson())
    write("chicago_places.json", places_lookup())
    tl_path = SITE_DATA / "chicago_timeline.json"
    rows = json.loads(tl_path.read_text(encoding="utf-8")) if tl_path.exists() else []
    rows = [r for r in rows if r["date"] != out["as_of"]] + [timeline_row(out)]
    write("chicago_timeline.json", sorted(rows, key=lambda r: r["date"]))
    return out


def us_states_geojson() -> dict:
    """State outlines from the bot's state_shapes.json (lon/lat rings), for the election-night replay map."""
    shapes = json.loads((HERE.parent / "state_shapes.json").read_text(encoding="utf-8"))
    feats = []
    for st, rings in sorted(shapes.items()):
        polys = rings if rings and isinstance(rings[0][0][0], list) else [rings]
        feats.append({"type": "Feature", "properties": {"state": st},
                      "geometry": {"type": "MultiPolygon", "coordinates": [[r] for poly in polys for r in poly]}})
    return {"type": "FeatureCollection", "features": feats}


def build_midterm() -> dict:
    import sys
    sys.path.insert(0, str(HERE.parent))
    from portfolio import midterm
    out = midterm.run()
    write("midterm_scorecard.json", out)
    write("us_states.geojson", us_states_geojson())
    return out


def build_datacenter() -> dict:
    from portfolio import datacenter
    out = datacenter.build()
    write("datacenter.json", out)
    return out


def build_worldcup() -> dict:
    from portfolio import worldcup
    out = worldcup.run()
    write("worldcup.json", out)
    return out


def copy_docs():
    """The methods page shows the decision log and the AI-use note as written, so they are copied in beside the data."""
    import re
    for name in ("DECISIONS.md", "ai_note.md"):
        text = (HERE / name).read_text(encoding="utf-8")
        text = re.sub(r"<!-- private -->.*?<!-- /private -->\n*", "", text, flags=re.S)   # notes for Anthony only
        write(name, None, text=text)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sims", type=int, default=None)
    ap.add_argument("--today", type=date.fromisoformat, default=None,
                    help="forecast date (default: the field file's as_of date)")
    args = ap.parse_args()
    from portfolio import chicago_model
    out = build_chicago(args.sims or chicago_model.N_SIMS, args.today)
    lead = out["candidates"][0]
    print(f"chicago: {lead['short']} {lead['p_win']}% to win, runoff {out['p_runoff']}% -> {SITE_DATA}")
    mid = build_midterm()
    print(f"midterm: model Brier {mid['scores']['model']['brier']} on {mid['scores']['model']['n']} races, "
          f"{len(mid['calls']['wrong'])} wrong desk calls of {mid['calls']['checked']}")
    copy_docs()
    wc = build_worldcup()
    print(f"world cup: RPS {wc['scores']['live']['rps']} live vs {wc['scores']['base']['rps']} base rate; "
          f"{wc['champion']} {wc['champion_odds_path'][0]['p']}% before kickoff")
    dc = build_datacenter()
    print(f"data center tool: {len(dc['regions'])} utilities and states, EIA {dc['year']}")


if __name__ == "__main__":
    main()
