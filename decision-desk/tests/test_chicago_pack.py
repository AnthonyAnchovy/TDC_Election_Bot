"""The real 2027 Chicago pack loads, gives every candidate a colour of their own, and answers every command."""
import packs

PACK = "2027-chicago-mayor"


def test_pack_loads_with_a_colour_each():
    options = packs.load(PACK, fresh=True).data["races"][0]["options"]
    assert len(options) == 14
    assert len({o["color"] for o in options}) == len(options)


def test_every_command_answers_under_the_real_pack(tmp_path):
    from tests.test_commands_every_pack import run_pack
    got = run_pack(PACK, tmp_path)
    assert got["failed"] == {}, "\n\n".join(f"/{k}\n{v}" for k, v in got["failed"].items())
