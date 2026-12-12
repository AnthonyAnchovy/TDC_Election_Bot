# Portfolio build: plan and handoff

Goal: a static portfolio site to attach to Anthony Oliveira's application for Silver Bulletin's
**Associate Interactive Developer** role (part-time, $50/hr). Applications are due **Fri Dec 18, 2026, 5 pm ET**
(email silverbulletin.media@gmail.com, subject "Associate Interactive Developer"). The posting asks for a link to a
working interactive with a short description of the applicant's role, plus a note on how AI tools were used. They
say they are "not just looking for a vibecoder."

Any session that picks this up: read this file and the STATUS section, do the first unchecked step, commit and push
to `main` after each finished step (Anthony approved pushing to main), and update STATUS. Never break the bot:
everything new goes under `decision-desk/portfolio/` or new modules, and `pytest` in `decision-desk/` must pass
before every push.

## Pieces

1. **Chicago 2027 mayoral forecast (main piece).** Fill `packs/2027-chicago-mayor` with the real certified field
   (election Feb 23, 2027; runoff Apr 6, 2027 if nobody passes 50%). Pre-election model:
   - Poll average: recency-weighted, pollster-quality weights, house effects (Silver-style); sample-size weights.
   - Fundamentals prior for sparse polling: fundraising, endorsements, name ID, 2023 coalitions by ward.
   - Monte Carlo: correlated candidate errors (Dirichlet / logit-normal), undecided allocation, error sized from
     historical local-race poll error (wider than federal races).
   - Runoff: transfer matrix of eliminated candidates' voters by ward bloc, then head-to-head simulation.
   - Outputs: P(first place), P(top two), P(runoff), P(win), share distributions, ward map of projected leader.
   - Pipeline: `python -m portfolio.build` rebuilds every JSON the site reads; a GitHub Action can run it daily.
2. **2026 midterm retrospective.** Score the Decision Desk / County Watch pre-election forecast and the night's
   calls against certified results: Brier score, log loss, calibration plot, comparison with ratings, lead time of
   desk calls against AP. Be honest about misses.
3. **Sports piece (small).** 2026 World Cup: Elo-style forecast run as if live, scored against what happened.
   Anthony followed that tournament. Do not oversell esports as sports.
4. **Site.** Static HTML/CSS/JS (D3 from a CDN), no build step, works on GitHub Pages from `/docs` or the folder.
   Pages: Home/about, Chicago forecast, Midterm scorecard, World Cup, Methods + decision log, Projects (Decision Desk,
   County Watch, Final Life model; RFP Tracker Bot described in one line only, since it is Invenergy-internal).
5. **Decision log** (`portfolio/DECISIONS.md`): every modeling choice in plain English, alternatives rejected, and
   why, so Anthony can defend it in an interview.
6. **Application email draft** with an honest AI-use paragraph, and a short resume-line update.
7. **Verification pass** by a fresh agent that has not seen the build: numbers vs sources, site renders, no
   secrets or Discord IDs exposed.

## STATUS

- [x] 1 Chicago field researched and pack filled (2026-12-12: 14 candidates on track; ballot certified Dec 17, so re-run `python -m portfolio.fill_pack` after that. See portfolio/DECISIONS.md)
- [x] 1 Chicago model + outputs (2026-12-12: `python -m portfolio.build` -> portfolio/site/data/; daily Action)
- [x] 2 Midterm retrospective (2026-12-12: portfolio/midterm.py -> site/data/midterm_scorecard.json)
- [x] 3 World Cup piece (2026-12-12: portfolio/worldcup.py -> site/data/worldcup.json)
- [x] 4 Site (2026-12-12: decision-desk/portfolio/site/, six pages; Pages workflow needs Settings -> Pages -> Source: GitHub Actions)
- [x] 5 Decision log (portfolio/DECISIONS.md, kept current through each step; shown on methods.html)
- [x] 6 Email draft (2026-12-12: sent to Anthony directly, kept out of the public repo; with resume line; bracketed bits for Anthony)
- [x] 7 Verification (2026-12-12: independent agent pass; findings fixed, see DECISIONS.md section 6. Open: enable Pages; update field after Dec 17 certification)
- [ ] 8 Certified ballot (do only once the Chicago Board of Election Commissioners has certified the mayoral ballot,
      expected Dec 17, 2026; before that, skip this step and report that it is waiting): update
      `decision-desk/portfolio/chicago/field.json` (remove struck candidates, set `certified: true`, set every
      remaining `p_on_ballot` to 1, record rulings and sources), add any new public polls to `chicago/polls.csv`, run
      `python -m portfolio.fill_pack` and `python -m portfolio.build`, update the numbers quoted in DECISIONS.md
      section 2 and the site copy, and push before Dec 18.

