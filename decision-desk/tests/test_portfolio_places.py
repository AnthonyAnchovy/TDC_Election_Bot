"""The "Find your ward" lookup: every community area reaches a ward, every ward has a neighborhood, shares add up."""
import csv
from collections import defaultdict
from pathlib import Path

from portfolio import build

CSV = Path(build.__file__).resolve().parent / "chicago" / "data" / "community_ward.csv"


def test_overlap_shares_add_up():
    by_area, by_ward = defaultdict(float), defaultdict(float)
    with open(CSV, encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            by_area[r["area_num"]] += float(r["share_of_area"])
            by_ward[int(r["ward"])] += float(r["share_of_ward"])
    assert len(by_area) == 77 and sorted(by_ward) == list(range(1, 51))
    assert all(0.95 <= v <= 1.01 for v in by_area.values())
    assert all(0.95 <= v <= 1.01 for v in by_ward.values())


def test_lookup_export():
    out = build.places_lookup()
    assert len(out["areas"]) == 77 and len(out["wards"]) == 50
    names = {a["name"] for a in out["areas"]}
    assert {"Lake View", "O'Hare", "McKinley Park", "Loop", "Hyde Park"} <= names
    for a in out["areas"]:
        assert a["wards"], a["name"]
        assert [s for _, s in a["wards"]] == sorted((s for _, s in a["wards"]), reverse=True)
    hp = next(a for a in out["areas"] if a["name"] == "Hyde Park")
    assert hp["wards"][0][0] == 5  # the 5th ward is Hyde Park's
