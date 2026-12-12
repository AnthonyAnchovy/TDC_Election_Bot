"""The workflow that mirrors the portfolio site into AnthonyAnchovy.github.io.

Checks the things that would break it quietly: the workflow parses, every step is gated on the token (so the job
passes before the secret exists), the copy points at folders that exist, the site uses no root-absolute links
(which would break when served from the bot repo's /TDC_Election_Bot/ Pages path), and the README it copies exists.
"""
import re
from pathlib import Path

import pytest

yaml = pytest.importorskip("yaml")

DD = Path(__file__).resolve().parents[1]
ROOT = DD.parent
WORKFLOW = ROOT / ".github" / "workflows" / "portfolio-pages-repo.yml"
SITE = DD / "portfolio" / "site"
README = DD / "portfolio" / "pages_repo" / "README.md"


def _workflow():
    return yaml.safe_load(WORKFLOW.read_text())


def test_workflow_parses_and_triggers():
    wf = _workflow()
    on = wf.get("on", wf.get(True))  # PyYAML reads the bare key `on` as True
    assert "push" in on and "workflow_run" in on and "workflow_dispatch" in on
    assert on["workflow_run"]["workflows"] == ["portfolio build"]


def test_every_step_after_the_notice_needs_the_token():
    steps = _workflow()["jobs"]["mirror"]["steps"]
    assert steps[0]["if"] == "env.HAS_TOKEN != 'true'"
    for step in steps[1:]:
        assert step["if"] == "env.HAS_TOKEN == 'true'", step["name"]


def test_copy_paths_exist():
    text = WORKFLOW.read_text()
    assert "src/decision-desk/portfolio/site/" in text and SITE.is_dir()
    assert "src/decision-desk/portfolio/pages_repo/README.md" in text and README.is_file()
    assert (SITE / "index.html").is_file()


def test_site_links_are_relative():
    bad = []
    for page in SITE.rglob("*.html"):
        for m in re.finditer(r'(?:href|src)="(/[^/"][^"]*)"', page.read_text()):
            bad.append(f"{page.relative_to(SITE)}: {m.group(1)}")
    assert not bad, bad
