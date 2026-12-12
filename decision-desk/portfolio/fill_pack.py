"""Write packs/2027-chicago-mayor/pack.json from portfolio/chicago/field.json.

    python -m portfolio.fill_pack

The field file is the one place the candidate list lives, with a source for every fact. The pack is what the bot and
the website read. Re-run this after the Board certifies the ballot (Dec 17, 2026) or after any ruling removes a
candidate. The pack stays marked "draft" until field.json says the ballot is certified.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DESK = HERE.parent
sys.path.insert(0, str(DESK))

import packs  # noqa: E402

FIELD = HERE / "chicago" / "field.json"
PACK_ID = "2027-chicago-mayor"


def load_field(path: Path = FIELD) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def build(field: dict) -> dict:
    cands = sorted(field["candidates"], key=lambda c: c["short"].split()[-1])     # alphabetical by surname
    # No "holder": the call card reads a holder as a party ("Flip from ..."), and a flip means nothing in a
    # nonpartisan race whose game has no flip bonus. The incumbent is marked in field.json instead.
    certified = bool(field.get("certified"))
    status = ("The ballot is certified." if certified else
              f"Field as of {field['as_of']}: everyone still on track for the ballot. The Board certifies it on "
              f"{field['certification_date']}, and objections are pending against several candidates.")
    close = field.get("polls_close", "19:00")
    pack = {
        "schema": 1, "id": PACK_ID, "name": "Chicago mayoral election, 2027", "draft": not certified,
        "summary": f"{len(cands)} candidates for mayor, nonpartisan, Feb 23, 2027; a runoff on Apr 6 if nobody "
                   f"passes 50%. {status}",
        "election_day": field["election_day"], "timezone": "America/Chicago",
        "predictions_deadline": f"{field['election_day']}T18:00:00-06:00",
        "jurisdictions": {"CHI": "Chicago"},
        "options": {},
        "races": [
            {"id": "CHI-MAYOR", "type": "mayor", "jurisdiction": "CHI", "level": "local", "label": "Mayor of Chicago",
             "options": [{"key": c["key"], "name": c["name"], "color": c["color"]} for c in cands]},
            {"id": "CHI-RUNOFF", "type": "question", "jurisdiction": "CHI", "level": "local",
             "label": "Does it go to a runoff?",
             "options": [{"key": "YES", "name": "Yes, nobody clears 50%", "color": "#b45309"},
                         {"key": "NO", "name": "No, it's won outright", "color": "#0f766e"}]},
        ],
        "closings": {"CHI": [close, close]},
        "game": {
            "categories": [
                {"key": "mayor", "name": "Mayor", "points": 10, "required": True, "races": {"type": "mayor"}},
                {"key": "question", "name": "Side bets", "points": 3, "races": {"type": "question"}},
            ],
            "flip_bonus": 0,
            "tiebreaker": {"label": "What share of the first-round vote does the first-place candidate get?",
                           "name": "the leader's share", "short": "tiebreaker", "min": 0, "max": 100,
                           "hint": "A whole number of percent. Closest guess breaks a tie."},
        },
        "sections": [{"key": "city", "name": "The race", "kind": "list", "category": "mayor"},
                     {"key": "bets", "name": "Side bets", "kind": "list", "category": "question"}],
    }
    return pack


def main():
    pack = build(load_field())
    wrong = packs.problems(pack)
    if wrong:
        raise SystemExit("; ".join(wrong))
    out = packs.ROOT / PACK_ID / "pack.json"
    out.write_text(json.dumps(pack, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{PACK_ID}: {len(pack['races'][0]['options'])} candidates, draft={pack['draft']}")


if __name__ == "__main__":
    main()
