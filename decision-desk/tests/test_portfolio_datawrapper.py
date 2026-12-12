"""The Datawrapper pipeline, against a fake API: no network, no token."""
import json

import pytest

from portfolio import datawrapper as DW


@pytest.fixture
def inputs():
    f = json.loads((DW.SITE_DATA / "chicago_forecast.json").read_text(encoding="utf-8"))
    t = json.loads((DW.SITE_DATA / "chicago_timeline.json").read_text(encoding="utf-8"))
    return DW.chart_specs(f, t)


class FakeAPI:
    def __init__(self):
        self.calls, self.n = [], 0

    def __call__(self, method, path, body, content_type):
        self.calls.append((method, path, content_type, body))
        if method == "POST" and path == "/charts":
            self.n += 1
            return {"id": f"abc{self.n}"}
        if path.endswith("/publish"):
            cid = path.split("/")[2]
            return {"data": {"publicUrl": f"https://datawrapper.dwcdn.net/{cid}/1/"}}
        return {}


def test_first_run_creates_then_fills_and_publishes(inputs):
    api = FakeAPI()
    state = DW.sync(inputs, {}, api)
    assert [c[:2] for c in api.calls if c[1] == "/charts"] == [("POST", "/charts")] * 3
    assert set(state) == {"win", "over_time", "ranges"}
    for v in state.values():
        cid = v["id"]
        steps = [(m, p) for m, p, _, _ in api.calls if p.startswith(f"/charts/{cid}")]
        assert steps == [("PUT", f"/charts/{cid}/data"), ("PATCH", f"/charts/{cid}"), ("POST", f"/charts/{cid}/publish")]
        assert v["public_url"].startswith("https://datawrapper.dwcdn.net/")
    put = next(c for c in api.calls if c[0] == "PUT")
    assert put[2] == "text/csv" and put[3].decode().startswith("Candidate,")


def test_later_runs_reuse_the_charts(inputs):
    api = FakeAPI()
    state = DW.sync(inputs, {}, api)
    api2 = FakeAPI()
    again = DW.sync(inputs, state, api2)
    assert not [c for c in api2.calls if c[1] == "/charts"]
    assert {k: v["id"] for k, v in again.items()} == {k: v["id"] for k, v in state.items()}


def test_patch_carries_source_and_notes(inputs):
    api = FakeAPI()
    DW.sync(inputs, {}, api)
    patch = json.loads(next(c for c in api.calls if c[0] == "PATCH")[3])
    d = patch["metadata"]["describe"]
    assert d["source-name"] and d["source-url"].startswith("https://") and d["byline"] == DW.BYLINE
    assert "simulated elections" in patch["metadata"]["annotate"]["notes"]


def test_no_token_does_nothing(monkeypatch, capsys):
    monkeypatch.delenv("DATAWRAPPER_TOKEN", raising=False)
    assert DW.main() == 0
    assert "not set" in capsys.readouterr().out


def test_chart_types_are_datawrapper_ids(inputs):
    assert {s["type"] for s in inputs} <= {"d3-bars-split", "d3-lines", "d3-range-plot", "d3-bars"}
