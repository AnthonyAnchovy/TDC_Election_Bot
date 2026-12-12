# Decision log

Every choice made while building the portfolio, in plain English: what was chosen, what was rejected, and why.
Newest entries go at the bottom of each section. Where a choice was a judgment call made without asking Anthony, it
says so.

## Process

- **Questions are not asked; readings are noted here.** The build runs as unattended sessions. When the plan is
  ambiguous, the session takes the most reasonable reading and records it below so it can be reversed.

## 1. Chicago field and pack (2026-12-12)

- **"Certified field" did not exist yet, so the pack holds the field still on track for the ballot.** The plan asks
  for the real certified field. The Chicago Board of Election Commissioners certifies the mayoral ballot on
  **Dec 17, 2026**, five days after this step ran. Waiting would have stalled every later step. So the pack lists the
  14 candidates who filed petitions and have not been struck, and stays marked `"draft": true` until
  `portfolio/chicago/field.json` says `"certified": true`. *Rejected:* waiting for Dec 17 (blocks the model, the
  site and the deadline); listing only candidates with no objection (would drop the incumbent and the front-runner on
  the strength of pending challenges, which is worse than listing someone who is later removed).
  **To do after Dec 17:** update `field.json` (remove anyone struck, set `certified`), then run
  `python -m portfolio.fill_pack` and rebuild the model.
- **Who is out:** John Kitover and Jessica Maronto, struck by the Electoral Board on Nov 24, 2026. Both said they
  would run as write-ins; write-ins are not modeled.
- **Johnson's ballot status is the biggest open question.** Wilson's campaign challenged most of his ~32,000
  signatures. Unofficial counts in early December put his valid total about 2,000 over the 12,500 minimum, pending a
  handwriting review, and either side can go to court afterwards. The model should carry this as a probability that
  he is on the ballot rather than assume either outcome. (Carried into step 1, model.)
- **One source of truth.** The candidate list lives in `portfolio/chicago/field.json` with a source URL list;
  `python -m portfolio.fill_pack` writes the bot's `pack.json` from it, and a test fails if the two drift apart.
  *Rejected:* hand-editing `pack.json` (two places to keep in sync, no room for sources and objection notes).
- **Ballot order is alphabetical by surname.** The official ballot order comes from the Board's lottery and filing
  order, not published in the sources read. Alphabetical is neutral and easy to defend. Change it to the official
  order once the certified ballot is out.
- **No `holder` on the mayoral race.** The bot's call card treats a race's holder as a party ("Flip from D"), and
  crashed when the holder was a candidate key. In a nonpartisan race with no flip bonus a "flip" means nothing, so
  the pack leaves `holder` out and `field.json` marks Johnson as the incumbent. *Rejected:* patching `cards.py`
  (the rule for this build is not to change bot code; the bug only bites a pack that names a non-party holder).
  Latent bug worth a one-line fix later: `cards.editorial` should fall back to the option's name.
- **The placeholder template became its own pack, `example-city-mayor`.** The bot's tests used the old placeholder
  Chicago pack ("Candidate A-D") as a fixture. Filling it with real names would have meant rewriting those tests
  around facts that change on Dec 17. Instead the template moved to `packs/example-city-mayor` unchanged, the tests
  point at it (only the pack id changed), and `tools/make_starter_packs.py` now writes the template there and never
  touches the real pack. A new test runs every slash command against the real 14-candidate pack.
- **Each candidate has a fixed colour.** The default palette has eight colours and would repeat across 14
  candidates, so `field.json` sets one per candidate. No partisan blue/red pairing is implied.
- **Polls: one usable public ballot test.** The only public first-round poll of this field is the UChicago
  Mansueto Institute / NORC survey (Sept 13-23, 2026, 935 likely voters): Giannoulias 24.9, Johnson 13.6, Mendoza 9.5,
  Wilson 6.0, Quigley 3.6, Pappas 3.3, others 5.2, undecided 33.9. The Feb 2025 M3 poll tested a field that no longer
  exists (Vallas, others) and the Sept 2025 Victory Research poll was a Pappas-commissioned two-way hypothetical; both
  are recorded in `polls.csv` with `include = 0`. With one poll and a third undecided, the fundamentals prior will
  carry real weight, and the error bands have to be wide.
- **Fundraising is cash on hand at Sept 30, 2026 (Q3 D-2 reports),** from NBC Chicago and the Sun-Times. Loans are
  flagged where reported (Kelly, Holberg) because borrowed money is a weaker signal of support than donations.
  Pappas, Brewer, Ma and Carter-Walters have no confirmed Q3 figure; they are left null rather than guessed.
