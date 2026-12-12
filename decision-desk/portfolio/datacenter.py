"""The data center power tool's inputs: site/data/datacenter.json.

    python -m portfolio.datacenter

Every number the tool uses is here, with its source. The raw EIA extracts are fetched once by
portfolio/tools/fetch_datacenter.py into portfolio/datacenter/data/; this module only reads them, so the build
is offline and repeatable. The arithmetic the page does is deliberately simple and is spelled out under the tool:

  annual energy (MWh) = peak demand (MW) x load factor x 8,760 hours
  households          = annual energy / average residential use per customer in that state (EIA-861, 2025)
  share of sales      = annual energy / the utility's or state's 2025 sales
  nameplate to match  = annual energy / (8,760 x the technology's 2025 U.S. average capacity factor)
"""
from __future__ import annotations

import csv
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "datacenter" / "data"

STATE_NAMES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado",
    "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia", "FL": "Florida", "GA": "Georgia",
    "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky",
    "LA": "Louisiana", "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota",
    "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire",
    "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York", "NC": "North Carolina", "ND": "North Dakota",
    "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina",
    "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia",
    "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}

# technologies the tool compares, by their names in EIA Electric Power Monthly Tables 6.07.A/B
TECH = [("solar", "Solar | Photovoltaic", "Solar"), ("wind", "Wind", "Wind"), ("nuclear", "Nuclear", "Nuclear"),
        ("gas_cc", "Natural Gas | Combined Cycle", "Gas, combined cycle")]

# A U.S. average capacity factor describes how a technology's fleet ran, not what one plant could do. For gas that
# matters: combined-cycle plants are dispatched up and down, so their 2025 average understates a plant built to serve
# a flat load.
TECH_NOTES = {"gas_cc": "fleet average; a plant run for a flat load would run harder and need less"}

# Sizes to start from. The named projects are stated capacities, read here as peak demand at the meter; the page
# says so. Sources are listed on the page.
PRESETS = [
    {"id": "enterprise", "label": "Enterprise data center", "mw": 20, "region": "state:IL",
     "note": "A single large corporate or colocation building."},
    {"id": "hyperscale", "label": "Hyperscale campus", "mw": 300, "region": "util:Dominion Energy Virginia",
     "note": "Several buildings on one site, the kind clustered in Northern Virginia."},
    {"id": "prometheus", "label": "Meta Prometheus, Ohio", "mw": 1000, "region": "util:AEP Ohio",
     "note": "Meta's 1 GW AI cluster in New Albany, Ohio, in AEP Ohio's territory.",
     "source": "https://techcrunch.com/2025/07/14/mark-zuckerberg-says-meta-is-building-a-5gw-ai-data-center"},
    {"id": "hyperion2", "label": "Meta Hyperion, first phase", "mw": 2000, "region": "util:Entergy Louisiana",
     "note": "Richland Parish, Louisiana: about 2 GW by 2030, served by Entergy Louisiana.",
     "source": "https://datacenterknowledge.com/data-center-construction/meta-s-5-gw-hyperion-campus-signals-ai-s-shift-into-utility-territory"},
    {"id": "hyperion5", "label": "Meta Hyperion, full build", "mw": 5000, "region": "util:Entergy Louisiana",
     "note": "Meta's stated eventual scale for the Louisiana campus.",
     "source": "https://www.datacenterdynamics.com/en/news/meta-expands-data-center-campus-in-richland-parish-louisiana-to-5gw-will-invest-50bn/"},
]

CONTEXT = {
    "us_datacenter_twh_2023": 176,
    "us_datacenter_twh_2028_low": 325, "us_datacenter_twh_2028_high": 580,
    "us_datacenter_share_2023": 4.4,
    "lbnl_source": "https://eta-publications.lbl.gov/sites/default/files/2024-12/us_data_center_energy_usage_report_lbnl-2001637.pdf",
    "pue_industry": 1.52, "pue_industry_source": "https://intelligence.uptimeinstitute.com/pdf-download/node/156402",
    "pue_hyperscale": 1.1,
    "load_factor_default": 0.8,
}

SOURCES = [
    ("EIA-861 annual electric power industry report, 2025 data: retail sales and customers by utility and state",
     "https://www.eia.gov/electricity/data/eia861/"),
    ("EIA Electric Power Monthly, Tables 6.07.A and 6.07.B: capacity factors by technology",
     "https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_6_07_b"),
    ("Lawrence Berkeley National Laboratory, 2024 United States Data Center Energy Usage Report (Dec. 2024)",
     CONTEXT["lbnl_source"]),
    ("Uptime Institute, Global Data Center Survey 2026: industry-average PUE of 1.52", CONTEXT["pue_industry_source"]),
]


def _rows(name: str) -> list[dict]:
    with open(DATA / name, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def build() -> dict:
    states = {r["state"]: r for r in _rows("sales_2025_states.csv")}
    us = states.pop("US")
    regions = [{"id": "util:" + r["label"], "kind": "utility", "label": r["label"], "state": r["state"],
                "twh": float(r["twh"]), "res_kwh": float(r["res_kwh_per_customer"]),
                "state_res_kwh": float(states[r["state"]]["res_kwh_per_customer"])}
               for r in _rows("sales_2025_utilities.csv")]
    regions += [{"id": "state:" + k, "kind": "state", "label": STATE_NAMES.get(k, k), "state": k,
                 "twh": float(v["twh"]), "res_kwh": float(v["res_kwh_per_customer"]),
                 "state_res_kwh": float(v["res_kwh_per_customer"])}
                for k, v in sorted(states.items(), key=lambda kv: STATE_NAMES.get(kv[0], kv[0])) if k in STATE_NAMES]
    cf = {(r["technology"], int(r["year"])): float(r["capacity_factor"]) for r in _rows("capacity_factors.csv")}
    tech = [{"id": t, "label": label, "cf": cf[(eia, 2025)], "note": TECH_NOTES.get(t, "")} for t, eia, label in TECH]
    return {
        "year": 2025,
        "us": {"twh": float(us["twh"]), "res_kwh": float(us["res_kwh_per_customer"])},
        "regions": regions, "tech": tech, "presets": PRESETS, "context": CONTEXT,
        "sources": [{"label": a, "url": b} for a, b in SOURCES],
    }


def main():
    from portfolio.build import write
    out = build()
    write("datacenter.json", out)
    print(f"datacenter.json: {len(out['regions'])} regions; US sales {out['us']['twh']} TWh; "
          + ", ".join(f"{t['label']} {t['cf']:.1%}" for t in out["tech"]))


if __name__ == "__main__":
    main()
