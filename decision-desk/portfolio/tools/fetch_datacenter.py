"""Fetch the public data behind the data center power tool, once, into portfolio/datacenter/data/.

    python -m portfolio.tools.fetch_datacenter

Sources (all U.S. Energy Information Administration):
  - EIA-861 annual electric power industry report, 2025 data (Sales_Ult_Cust_2025.xlsx in f8612025.zip):
    retail sales and customers by utility and state.
  - Electric Power Monthly, Tables 6.07.A and 6.07.B: capacity factors by technology, annual 2025.

Writes:
  sales_2025_states.csv     state retail sales (bundled + energy-only rows, so retail choice isn't double counted)
                            and residential kWh per customer
  sales_2025_utilities.csv  for a short list of utilities: energy delivered over their wires in one state
                            (bundled + delivery-only rows), and their residential kWh per customer
  capacity_factors.csv      2024 and 2025 annual capacity factors for the technologies the tool compares
"""
from __future__ import annotations

import io
import urllib.request
import zipfile
from pathlib import Path

import pandas as pd

OUT = Path(__file__).resolve().parents[1] / "datacenter" / "data"
F861 = "https://www.eia.gov/electricity/data/eia861/zip/f8612025.zip"
CF = {"6_07_a": "https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_6_07_a",
      "6_07_b": "https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_6_07_b"}

# (label, EIA utility name, state): utilities with data-center growth, most in Anthony's MISO/PJM/SERC territory
UTILITIES = [
    ("ComEd (Illinois)", "Commonwealth Edison Co", "IL"),
    ("Ameren Illinois", "Ameren Illinois Company", "IL"),
    ("Dominion Energy Virginia", "Virginia Electric & Power Co", "VA"),
    ("Georgia Power", "Georgia Power Co", "GA"),
    ("Entergy Louisiana", "Entergy Louisiana LLC", "LA"),
    ("AEP Ohio", "Ohio Power Co", "OH"),
    ("Arizona Public Service", "Arizona Public Service Co", "AZ"),
    ("Indiana Michigan Power (Indiana)", "Indiana Michigan Power Co", "IN"),
    ("NIPSCO (Indiana)", "Northern Indiana Pub Serv Co", "IN"),
    ("Duke Energy Indiana", "Duke Energy Indiana, LLC", "IN"),
    ("We Energies (Wisconsin)", "Wisconsin Electric Power Co", "WI"),
    ("Xcel Energy Minnesota", "Northern States Power Co - Minnesota", "MN"),
]
COLS = ["year", "num", "name", "part", "svc", "dtype", "state", "own", "ba", "res_rev", "res_mwh", "res_cust",
        "com_rev", "com_mwh", "com_cust", "ind_rev", "ind_mwh", "ind_cust", "tr_rev", "tr_mwh", "tr_cust",
        "tot_rev", "tot_mwh", "tot_cust"]


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (portfolio data fetch)"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


def sales() -> None:
    z = zipfile.ZipFile(io.BytesIO(get(F861)))
    df = pd.read_excel(z.open("Sales_Ult_Cust_2025.xlsx"), sheet_name=0, header=[0, 1, 2])
    df.columns = COLS
    df = df[pd.to_numeric(df["num"], errors="coerce").notna()].copy()
    for c in COLS[9:]:
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0)
    retail = df[df["svc"].isin(["Bundled", "Energy"])]
    st = retail.groupby("state")[["tot_mwh", "res_mwh", "res_cust"]].sum()
    us = st.sum()
    st.loc["US"] = us
    st["twh"] = (st["tot_mwh"] / 1e6).round(2)
    st["res_kwh_per_customer"] = (st["res_mwh"] * 1000 / st["res_cust"]).round(0)
    st[["twh", "res_kwh_per_customer"]].to_csv(OUT / "sales_2025_states.csv")
    rows = []
    for label, name, state in UTILITIES:
        m = df[(df["name"] == name) & (df["state"] == state) & df["svc"].isin(["Bundled", "Delivery"])]
        if m.empty:
            raise SystemExit(f"not found in EIA-861: {name} ({state})")
        rows.append({"label": label, "eia_name": name, "state": state,
                     "twh": round(m["tot_mwh"].sum() / 1e6, 2),
                     "res_kwh_per_customer": round(m["res_mwh"].sum() * 1000 / m["res_cust"].sum())})
    pd.DataFrame(rows).to_csv(OUT / "sales_2025_utilities.csv", index=False)


def capacity_factors() -> None:
    out = []
    for key, url in CF.items():
        t = [x for x in pd.read_html(io.StringIO(get(url).decode("utf-8", "ignore"))) if x.shape[0] > 5][0]
        hdr = [" | ".join(str(x) for x in c if "Unnamed" not in str(x)) for c in t.columns]
        for yr in ("2024", "2025"):
            row = t[t.iloc[:, 0].astype(str) == yr].iloc[0]
            for i, h in enumerate(hdr):
                if "Capacity Factor" in h:
                    out.append({"table": key, "year": int(yr), "technology": h.replace(" | Capacity Factor", ""),
                                "capacity_factor": float(str(row.iloc[i]).rstrip("%")) / 100})
    pd.DataFrame(out).to_csv(OUT / "capacity_factors.csv", index=False)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    sales()
    capacity_factors()
    print("wrote", ", ".join(p.name for p in sorted(OUT.glob("*.csv"))))


if __name__ == "__main__":
    main()
