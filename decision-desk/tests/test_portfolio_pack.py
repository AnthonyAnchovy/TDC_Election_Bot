"""The real 2027 Chicago pack is built from portfolio/chicago/field.json and loads like any other pack."""
import json

import packs
from portfolio import fill_pack


def test_pack_matches_the_field_file():
    field = fill_pack.load_field()
    on_disk = json.loads((packs.ROOT / fill_pack.PACK_ID / "pack.json").read_text(encoding="utf-8"))
    assert on_disk == fill_pack.build(field), "run `python -m portfolio.fill_pack` after editing field.json"


def test_pack_loads_with_every_candidate():
    field = fill_pack.load_field()
    pack = packs.load(fill_pack.PACK_ID, fresh=True)
    data = pack.data["races"][0]
    assert {o["key"] for o in data["options"]} == {c["key"] for c in field["candidates"]}
    assert len({o["color"] for o in data["options"]}) == len(field["candidates"])      # no two share a colour
    assert pack.data["draft"] is (not field["certified"])
    assert [o["key"] for o in pack.races["CHI-MAYOR"]["options"]][0] == "BREWER"          # ballot-neutral A-Z order


def test_field_has_no_removed_candidate():
    field = fill_pack.load_field()
    names = {c["name"] for c in field["candidates"]}
    assert not names & {r["name"] for r in field["removed"]}


def test_every_command_answers_under_the_real_pack(tmp_path):
    from tests.test_commands_every_pack import run_pack
    got = run_pack(fill_pack.PACK_ID, tmp_path)
    assert got["failed"] == {}, "\n\n".join(f"/{k}\n{v}" for k, v in got["failed"].items())
