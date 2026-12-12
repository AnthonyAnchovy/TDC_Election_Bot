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
- [-] 8 Certified ballot: **dropped** (Anthony, Dec 12: "we basically know what the ballot will be"). Do not do it.

## Round 2 (Anthony, Dec 12, 11:30 CT)

Anthony's feedback: the listing is for an *interactive developer*, so the site must show reader-facing tools, not
only forecasts (their examples: turning an "when to leave for the airport" spreadsheet into a tool; letting readers
pull a random simulation from a model). And the site looks like a generic Claude artifact; it must look like his own
website. Decisions he made: tools = **Chicago simulator** and **AI data center power tool**; look = **Newsroom**
(serif headlines, plain white page, ink, one strong red, like a newspaper's data desk); address =
**anthonyanchovy.github.io** (he is creating an empty public repo named `AnthonyAnchovy.github.io`).

### Rules for working in parallel

Several sessions may run at once. Before starting a step, claim it: change its box to `[~]` with your start time
(CT), commit only PORTFOLIO_PLAN.md, and push. If the push is rejected, pull and re-read: someone else may have
claimed it. A claim older than 5 hours is abandoned; you may take it over. Steps 9, 10 and 11 can run in parallel:
10 and 11 only ADD new files (new pages, new JS/CSS/JSON, new Python modules) and must not edit existing pages,
`site/assets/site.css` or `site/assets/common.js`. Step 12 starts only after 9, 10 and 11 are all `[x]`.
Pull and rebase before every push. pytest in decision-desk/ must pass before every push.

### Steps

- [x] 9 Redesign (done 2026-12-12 by the live chat session; see DECISIONS.md section 7) (Newsroom). New visual identity for every existing page: a wordmark, Google Fonts (a news serif
      for headlines, a clean sans for UI and numbers), white page, near-black ink, one red accent, one secondary
      ink for charts; hairline rules instead of bordered cards; a masthead-style header and a real footer. Must not
      look like a template. Keep every number and claim; keep light/dark. Update chart colours in the page scripts.
- [x] 10 (done 2026-12-12 by the live chat session; DECISIONS.md section 8) Chicago simulator (`site/simulator.html`, `site/assets/sim.js`, `site/data/chicago_sim.json`). Export
      from `portfolio/chicago_model.py` everything needed to rerun the Monte Carlo in the browser (means, loadings,
      undecided allocation, ballot-access odds, runoff transfers, ward profiles). Features: (a) **Pull a random
      simulation**: one simulated February night, ward map of the leader, first-round shares, and the April runoff if
      there is one; (b) **Your scenario**: sliders for each major candidate's decided share and the undecided
      share, a Johnson-on-ballot toggle, rerun 10,000 sims in a Web Worker, show win/runoff odds vs. the official
      forecast. Validate: with default inputs the JS odds match the Python output within Monte Carlo error; add a
      Python test or a node script that checks this. Must work on a phone. Also make an embeddable version
      (`embed/chicago-sim.html`: no site chrome, resizes to its content), since Silver Bulletin publishes on
      Substack and embeds interactives.
- [x] 11 (done 2026-12-12 by the live chat session; DECISIONS.md section 9) AI data center power tool (`site/datacenter.html`, `site/assets/datacenter.js`, `site/data/datacenter.json`
      built by a new `portfolio/datacenter.py`). Reader picks a campus size (MW of IT load) or a named real project,
      a PUE, a load factor and a grid region/utility; tool shows annual energy, equivalent households, share of that
      utility's or state's annual sales, and how much solar, wind, storage or gas capacity it takes to supply it
      (capacity factors), with every constant sourced (EIA-861 sales, EIA household consumption, EIA capacity
      factors, LBNL 2024 data center report) and listed under the tool. Plain-English caveats (bill impact depends
      on rate design; do not claim a bill number unless it is a clearly labelled scenario). Embeddable version too
      (`embed/datacenter.html`). This is Anthony's professional domain (he originates power projects for utilities),
      so the framing should read like someone who knows load, capacity and energy are different things.
- [x] 12 (done 2026-12-12 by the live chat session; DECISIONS.md section 11) Integrate: nav and home page feature the two tools first (home leads with tools, then forecasts); apply
      the step-9 design to the step-10/11 pages; update projects copy, `ai_note.md` and DECISIONS.md.
- [x] 13 (github.io side done 2026-12-12 by the live chat session: a pull-based daily sync workflow in that repo, no secret needed, DECISIONS.md section 12; site live at https://anthonyanchovy.github.io) (Bot-repo side done 2026-12-12 by the scheduled run: `.github/workflows/portfolio-pages-repo.yml` mirrors the site into the github.io repo on every site change and daily build once the `PAGES_REPO_TOKEN` secret exists; setup steps in `portfolio/pages_repo/README.md`, DECISIONS.md section 10. Left for a session with access to that repo, after step 12: add the secret, set its Pages source to main / root, run the workflow once, check the live site.) (Repo exists as of Dec 12 11:45 CT; the live session pushed a first copy of the redesigned site there. Re-copy the final site.) Move to `AnthonyAnchovy/AnthonyAnchovy.github.io`: try add_repo (push). If the repo doesn't exist yet,
      skip this step and say so. If it does: copy the built site there (site root = repo root), add a README
      linking the code repo, and set the bot repo's daily Action to also push rebuilt `data/` into it (needs a token:
      if that can't be done without a secret, document the one-time setup in the README instead). Keep the bot repo's
      own Pages workflow working too.
- [-] 14 (moved to step 20; do not do it here) Verify with a fresh agent (numbers, phone layout, light/dark, embeds, no secrets); fix; send Anthony the
      final link, what changed, and an updated application email draft.

## Round 3 (Anthony, Dec 12, 12:10 CT)

Anthony wants the design, layout and interactivity to match what FiveThirtyEight, Silver Bulletin and Split Ticket
do. Read: adopt their information design and interaction conventions, not their branding (no copied logos,
colours or names). His choices: **data-desk sans** look (bold sans headlines, tabular numbers, denser chart grids,
"X in 100" toplines, chart source lines); **yes to a Datawrapper pipeline** (he is creating a free Datawrapper
account and will add an API token as the GitHub secret `DATAWRAPPER_TOKEN`).

Conventions to use: 538's "X in 100" phrasing and a sample of simulations near the top (dots or histogram), a
"what-if" tool, the Senate "snake" chart, forecast-over-time lines with hover; Silver Bulletin's update banner with
simulation counts ("Updated ... 10,000 simulations; X won N of them"), Datawrapper-style charts with a source line
under each, pollster tables; Split Ticket's colour-coded rating chips and sortable, searchable race tables.

Parallel rules as in round 2. Step 15 owns `site.css` and `common.js`; 16 owns `chicago.html`/`chicago.js`; 17 owns
`midterm.html`/`midterm.js`; 18 adds only new files (Python module, workflow, tests); 19 starts after 15-17.

- [x] 15 (done 2026-12-12 by the live chat session; DECISIONS.md section 13) Data-desk restyle: sans headlines (Libre Franklin
      800), tabular numbers, tighter chart grid, chart source/credit line style (`.chart-foot`), rating chip styles,
      sortable-table helper in common.js (`P.sortable(table)`), "copy link to this chart" anchors.
- [x] 16 (done 2026-12-12 by the live chat session; DECISIONS.md section 13) Chicago forecast page as a forecast dashboard:
      update banner with simulation counts; "X in 100" topline for the leading candidates; 100 simulated elections as
      dots coloured by winner, each linking to that simulation in the simulator; first-round share histogram with a
      candidate picker and the 50% line; runoff matchup matrix; polls table (used and excluded, with weights and
      reasons); source lines under every chart.
- [x] 17 (done 2026-12-12 by the live chat session; DECISIONS.md section 14) Midterm scorecard, Split Ticket and 538 conventions: a Senate snake chart (races ordered by the forecast
      margin, coloured by forecast probability, each marked with the actual winner and whether the model missed), a
      sortable, searchable race table with colour-coded rating chips (Safe/Likely/Lean/Tossup from the raters' data
      already in midterm_scorecard.json), source lines under every chart.
- [x] 18 (done 2026-12-12 by the live chat session; DECISIONS.md section 15; goes live when Anthony adds DATAWRAPPER_TOKEN) Datawrapper pipeline: `portfolio/datawrapper.py` creates (first run) or updates (later runs) three charts
      from the Chicago forecast via the Datawrapper API v3 (win probability bars, forecast over time, first-round
      share ranges), uploads the data, sets titles/notes/source lines, and publishes; chart IDs are stored in
      `portfolio/datawrapper_charts.json` and committed by the workflow. Workflow
      `.github/workflows/portfolio-datawrapper.yml` runs after the daily build when `DATAWRAPPER_TOKEN` exists and
      skips cleanly when it doesn't. Tests with a mocked HTTP layer (no network). A short README section with the
      one-time setup (create account, create token with chart read/write and folder scopes, add the secret, run the
      workflow once). The site's Chicago page shows the Datawrapper embeds only once chart IDs exist.
- [x] 19 (done 2026-12-12 by the live chat session; DECISIONS.md section 21) Cross-page polish: sortable tables everywhere tables exist, source lines on the World Cup, data center and
      simulator charts, "copy link" on each chart, consistent hover cards.
- [x] 20 (done 2026-12-12 by the scheduled run; DECISIONS.md section 22; email draft and Datawrapper steps sent to Anthony directly. Left for Anthony: LinkedIn/degree in about.html comments, headshot and candidate photos, DATAWRAPPER_TOKEN, the AI paragraph in his words; decide whether the public repo should keep PORTFOLIO_PLAN.md and the private notes) Verify with a fresh agent (numbers, phone layout, light/dark, embeds, no secrets); fix; send Anthony the final
      link, what changed, the Datawrapper setup clicks, and an updated application email draft.

## Round 4 (Anthony, Dec 12, 13:12 CT)

Anthony: more visuals, like the forecast sites, not just widgets, numbers and words; generate what can be generated
and use placeholder images he will replace; technically impressive; take the forecast sites' approach and make it
more useful, interactive and fun; maximally accessible to people new to forecasts; use his resume.

Rules for this round: no photos of real people are downloaded or embedded. Candidates get placeholder portraits
(initials in their colour) in `site/img/candidates/<KEY>.svg`, listed in `site/img/README.md` for Anthony to replace
with photos he has rights to; same for his headshot (`site/img/anthony.svg`). Every playful piece must show real
model output, never invented numbers. Plain language first; jargon gets a hover/tap definition. Keyboard and
screen-reader access and `prefers-reduced-motion` respected everywhere. Parallel rules as before; 19 and 20 from
round 3 still stand, and step 20 (verification) runs last, after this round.

- [x] 21 (done 2026-12-12 by the live chat session; DECISIONS.md section 16) Visual assets: original SVG illustrations drawn in
      code (a Chicago skyline header for the Chicago pages, a data center and transmission scene for the tool, a
      pitch for the World Cup page, small spot illustrations for the home page cards); placeholder portraits; a
      shared glossary tooltip helper (`P.term`) and glossary data.
- [x] 22 (done 2026-12-12 by the live chat session; DECISIONS.md section 17) "How the forecast works" for newcomers
      (`site/learn.html`): "What does 68% mean?" in pictures (100 people, a weather-forecast analogy); an animation
      that drops 10,000 real simulated elections (from sim.js, official inputs) into piles by winner, with
      play/pause and a reduced-motion fallback; the steps of the model as an illustrated flow; linked from the
      Chicago pages and the home page.
- [x] 23 (done 2026-12-12 by the live chat session; DECISIONS.md section 20) "Find your ward": pick a Chicago neighborhood (community area) or ward, or click the map, and get a
      plain-language card: who leads there and how often, the 2023 result, and the ward's bloc. Build the
      community-area-to-ward lookup once from the City of Chicago data portal (community areas, dataset igwz-8jzy,
      area-weighted overlap with the ward shapes in the pack) into `portfolio/chicago/data/`, and export it with the
      build. Lives on the Chicago forecast page and in the simulator.
- [x] 24 (done 2026-12-12 by the live chat session; DECISIONS.md section 19) Election-night replay on the scorecard: a time slider and play button that replays the desk's 2026 calls in
      order (from `midterm_scorecard.json` calls rows), filling a state map and a running count, with the misses
      flagged when they happened and when they were retracted. Plain-language captions.
- [x] 25 (done 2026-12-12 by the live chat session; DECISIONS.md section 19) A Senate seat chart (hemicycle) on the scorecard: 100 seats, held seats and the 35 contested ones, coloured
      by result, hover for each seat; and a forecast seat-distribution chart beside it.
- [x] 26 (done 2026-12-12 by the live chat session, generic version approved by Anthony; DECISIONS.md section 18) About page (`site/about.html`) from Anthony's
      resume: a career timeline (Zephyr, Acciona development, Acciona M&A, Invenergy), what he works on, projects,
      education; no phone number or street address; placeholders where facts aren't confirmed. Link in nav.
