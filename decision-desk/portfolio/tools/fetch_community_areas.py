"""Build the community-area-to-ward lookup for "Find your ward" once and save it as a CSV.

    python portfolio/tools/fetch_community_areas.py [--cache DIR]

Writes portfolio/chicago/data/community_ward.csv: one row for each (community area, ward) pair that overlaps,
with the share of the community area's land in that ward and the share of the ward's land in that community area.

Sources, both from the City of Chicago data portal:
  community areas  dataset igwz-8jzy (the 77 official community areas)
  wards            dataset p293-wvbd (the 2023- ward map the 2027 election uses)

The overlap is by area, not by population: a ward that covers a park or rail yard gets credit for it. Shares under
1% are dropped as boundary slivers. Areas are measured on a local flat projection (longitude scaled by
cos 41.84 degrees), which is accurate to well under 1% across a city this size. The daily build reads only the CSV,
so it needs no network and no shapely.
"""
from __future__ import annotations

import argparse
import json
import math
import subprocess
from pathlib import Path

import pandas as pd
from shapely.geometry import shape
import numpy as np
import shapely

OUT = Path(__file__).resolve().parents[1] / "chicago" / "data" / "community_ward.csv"
SOURCES = {
    "community_areas": "https://data.cityofchicago.org/resource/igwz-8jzy.geojson?$limit=100",
    "wards": "https://data.cityofchicago.org/resource/p293-wvbd.geojson?$limit=100",
}
K = math.cos(math.radians(41.84))
MIN_SHARE = 0.01

# Official names are upper case; these don't title-case cleanly.
NAMES = {"OHARE": "O'Hare", "MCKINLEY PARK": "McKinley Park", "LAKE VIEW": "Lake View", "LOOP": "Loop"}


def nice(name: str) -> str:
    return NAMES.get(name, name.title())


def get(key: str, cache: Path | None) -> dict:
    if cache and (cache / f"{key}.geojson").exists():
        return json.loads((cache / f"{key}.geojson").read_text(encoding="utf-8"))
    text = subprocess.run(["curl", "-sfL", "-m", "120", SOURCES[key]], check=True, capture_output=True, text=True).stdout
    if cache:
        cache.mkdir(parents=True, exist_ok=True)
        (cache / f"{key}.geojson").write_text(text, encoding="utf-8")
    return json.loads(text)


def flat(geom):
    return shapely.transform(geom, lambda c: c * np.array([K, 1.0])).buffer(0)


def overlaps(areas: dict, wards: dict) -> pd.DataFrame:
    A = [(nice(f["properties"]["community"]), int(f["properties"]["area_numbe"]), flat(shape(f["geometry"])))
         for f in areas["features"]]
    W = [(int(float(f["properties"]["ward"])), flat(shape(f["geometry"]))) for f in wards["features"]]
    rows = []
    for name, num, ga in A:
        for ward, gw in W:
            if not ga.intersects(gw):
                continue
            inter = ga.intersection(gw).area
            s_area, s_ward = inter / ga.area, inter / gw.area
            if max(s_area, s_ward) >= MIN_SHARE:
                rows.append({"area_num": num, "community_area": name, "ward": ward,
                             "share_of_area": round(s_area, 4), "share_of_ward": round(s_ward, 4)})
    df = pd.DataFrame(rows).sort_values(["area_num", "share_of_area"], ascending=[True, False])
    assert df["area_num"].nunique() == 77 and df["ward"].nunique() == 50, "every area and ward should appear"
    return df


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", type=Path, help="read or save the downloaded GeoJSON here")
    args = ap.parse_args()
    df = overlaps(get("community_areas", args.cache), get("wards", args.cache))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUT, index=False)
    print(f"wrote {OUT} ({len(df)} rows)")


if __name__ == "__main__":
    main()
