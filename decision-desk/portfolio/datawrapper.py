"""Push the Chicago forecast into Datawrapper charts, creating them on the first run and updating them after.

    DATAWRAPPER_TOKEN=... python -m portfolio.datawrapper          # after python -m portfolio.build

Silver Bulletin publishes on Substack and builds its charts in Datawrapper, so the same forecast is also kept as
three live Datawrapper charts: chance of winning (bars), the forecast over time (lines) and first-round share
ranges (range plot). Each run uploads the latest numbers, sets the title, description, notes and source line, and
republishes, so an embed on any page updates by itself.

Chart IDs are kept in portfolio/datawrapper_charts.json (committed by the workflow), and a copy goes to
site/data/datawrapper_charts.json so the site can show the embeds once they exist. Without a token the module
prints one line and exits cleanly: the daily workflow runs before anyone has set the secret up.

API: Datawrapper v3 (https://developer.datawrapper.de/reference). The token needs chart read and write scopes.
"""
from __future__ import annotations

import csv
import io
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Callable

HERE = Path(__file__).resolve().parent
SITE_DATA = HERE / "site" / "data"
STATE = HERE / "datawrapper_charts.json"
API = "https://api.datawrapper.de/v3"
BYLINE = "Anthony Oliveira"
SOURCE_NAME = "Anthony Oliveira's Chicago mayoral forecast"
SOURCE_URL = "https://anthonyanchovy.github.io/chicago.html"
TOP = 7          # candidates shown in the bar and range charts; the rest are under 1% to win


# ------------------------------------------------------------------ the three charts
def _csv(rows: list[list]) -> str:
    buf = io.StringIO()
    csv.writer(buf, lineterminator="\n").writerows(rows)
    return buf.getvalue()


def chart_specs(forecast: dict, timeline: list[dict]) -> list[dict]:
    C = forecast["candidates"]
    lead = C[0]
    as_of = forecast["as_of"]
    notes = (f"Updated {as_of}. {forecast['n_sims']:,} simulated elections, including an April 6 runoff whenever "
             "nobody passes 50% on Feb. 23. Candidates facing ballot challenges are dropped from simulations at "
             "stated odds.")
    win = [["Candidate", "Wins", "Makes the runoff or wins outright"]] + \
          [[c["name"], c["p_win"], c["p_top2"]] for c in C[:TOP]]
    keys = [c["key"] for c in C[:4]]
    names = {c["key"]: c["short"] for c in C}
    over = [["Date"] + [names[k] for k in keys]] + \
           [[r["date"]] + [r["p_win"].get(k, 0) for k in keys] for r in timeline]
    ranges = [["Candidate", "Low (10th percentile)", "High (90th percentile)"]] + \
             [[c["name"], c["share"]["p10"], c["share"]["p90"]]
              for c in sorted(C, key=lambda c: -c["share"]["median"])[:TOP]]
    return [
        {"key": "win", "type": "d3-bars-split",
         "title": f"{lead['short']} is the favorite for Chicago mayor",
         "intro": "Chance of winning the 2027 election, and of finishing in the top two (which reaches the runoff), in %.",
         "notes": notes, "csv": _csv(win)},
        {"key": "over_time", "type": "d3-lines",
         "title": "The Chicago mayoral forecast over time",
         "intro": "Chance of winning, in %, as of each daily run of the model.",
         "notes": notes, "csv": _csv(over)},
        {"key": "ranges", "type": "d3-range-plot",
         "title": "How much of the February vote each candidate could get",
         "intro": "The middle 80% of first-round vote shares across the simulations, in %.",
         "notes": notes, "csv": _csv(ranges)},
    ]


# ------------------------------------------------------------------ HTTP
Send = Callable[[str, str, bytes | None, str | None], dict]


def http_sender(token: str) -> Send:
    def send(method: str, path: str, body: bytes | None, content_type: str | None) -> dict:
        req = urllib.request.Request(API + path, data=body, method=method)
        req.add_header("Authorization", f"Bearer {token}")
        if content_type:
            req.add_header("Content-Type", content_type)
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                text = r.read().decode("utf-8") or "{}"
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"Datawrapper {method} {path}: HTTP {e.code} {e.read()[:300]!r}") from None
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            return {}
    return send


def _json(send: Send, method: str, path: str, obj: dict | None = None) -> dict:
    return send(method, path, None if obj is None else json.dumps(obj).encode("utf-8"),
                None if obj is None else "application/json")


# ------------------------------------------------------------------ sync
def sync(specs: list[dict], state: dict, send: Send) -> dict:
    """Create any chart not in `state`, then upload data, set text and publish every chart. Returns the new state."""
    state = dict(state)
    for spec in specs:
        entry = state.get(spec["key"])
        if not entry:
            made = _json(send, "POST", "/charts", {"title": spec["title"], "type": spec["type"]})
            entry = {"id": made["id"]}
        cid = entry["id"]
        send("PUT", f"/charts/{cid}/data", spec["csv"].encode("utf-8"), "text/csv")
        _json(send, "PATCH", f"/charts/{cid}", {
            "title": spec["title"], "type": spec["type"],
            "metadata": {"describe": {"intro": spec["intro"], "byline": BYLINE,
                                      "source-name": SOURCE_NAME, "source-url": SOURCE_URL},
                         "annotate": {"notes": spec["notes"]}}})
        pub = _json(send, "POST", f"/charts/{cid}/publish")
        url = (pub.get("data") or {}).get("publicUrl") or pub.get("url") or f"https://datawrapper.dwcdn.net/{cid}/"
        state[spec["key"]] = {"id": cid, "public_url": url, "title": spec["title"]}
    return state


def load_state() -> dict:
    return json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}


def save_state(state: dict) -> None:
    text = json.dumps(state, indent=1, sort_keys=True) + "\n"
    STATE.write_text(text, encoding="utf-8")
    (SITE_DATA / "datawrapper_charts.json").write_text(text, encoding="utf-8")


def main() -> int:
    token = os.environ.get("DATAWRAPPER_TOKEN", "").strip()
    if not token:
        print("DATAWRAPPER_TOKEN is not set: nothing pushed to Datawrapper.")
        return 0
    forecast = json.loads((SITE_DATA / "chicago_forecast.json").read_text(encoding="utf-8"))
    timeline = json.loads((SITE_DATA / "chicago_timeline.json").read_text(encoding="utf-8"))
    state = sync(chart_specs(forecast, timeline), load_state(), http_sender(token))
    save_state(state)
    for k, v in state.items():
        print(f"{k}: {v['public_url']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
