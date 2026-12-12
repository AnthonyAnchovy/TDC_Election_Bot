# Decision log

Every choice made while building the portfolio, in plain English: what was chosen, what was rejected, and why.
This log was written by Claude, the AI agent that built most of this portfolio, as it went; "I" below is that
builder. It exists so that every judgment call can be checked, challenged and defended.

<!-- private -->
## Process

- **Questions are not asked; readings are noted here.** The build runs as unattended sessions. When the plan is
  ambiguous, the session takes the most reasonable reading and records it below so it can be reversed.
<!-- /private -->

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

## 2. Chicago model (2026-12-12)

Code: `portfolio/chicago_model.py`, calibration in `portfolio/chicago_calibrate.py`, historical inputs fetched once
by `portfolio/tools/fetch_chicago_history.py`. `python -m portfolio.build` writes everything the site reads.

**Error comes from Chicago's own history, not federal races.** The single most important number in the model is how
far a Chicago mayoral poll misses. I fitted it on every first-round poll of the 2019 and 2023 races listed on
Wikipedia (41 polls, 262 candidate-poll pairs) against the certified results, on the log-odds scale, as
`miss² = A² + B²·(days out/30) + C²·(undecided)`. Result: A = 0.25, B = 0.43, C = 0.79. In plain terms: polls in the
last three weeks missed candidates' shares by 4.2 points on average; five months out with a third undecided, the
typical miss is about 1.1 on the log-odds scale, which for a 35% candidate is roughly ±15 points. That is wide, and it
should be: Lightfoot (2019) and Johnson (2023) both rose from single digits to make the runoff. *Rejected:* reusing the
bot's federal error model (statewide polls miss the margin by about 6 points; local first rounds with a dozen
candidates are far noisier); a flat guess (can't be defended). Caveats: two elections is a small sample, and the
Wikipedia tables include campaign-sponsored polls.

**Poll average.** Recency half-life of 30 days (the bot uses 14 for federal races; with a handful of local polls a
two-week half-life throws away most of the information), square-root sample-size weights capped at 1,500,
pollster quality (unrated pollsters 0.8), campaign polls at half weight, one pollster's several polls sharing one
weight, and house effects estimated as a pollster's mean gap from the rest, shrunk toward zero. With one usable poll
right now, most of this machinery is idle; it is there so the model improves as polls arrive without a rewrite.
Five running candidates (Kelly, Nee, Quinlan, Carter-Walters, Ma) were not reported in the poll at all, so the poll
says nothing about them: they keep their prior share and get essentially no poll weight. The poll's "others" figure
(5.2%) was Holberg 1.7, Brian Hopkins 1.6, Bill Conway 1.3, Cardenas 0.5 and Brewer 0.1 (Wikipedia's footnote);
Hopkins and Conway are not running, so their 2.9% is dropped. *Correction:* the first version gave that 2.9% to the
five unreported candidates. An independent check of the sources caught it; the fix moved the topline by about two
points (runoff 76% to 80%, Giannoulias 70% to 68%).

**Fundamentals prior.** Score = stature + money + endorsements + past citywide vote:
- stature: statewide officeholders 2.0 (Giannoulias, Mendoza); the mayor 1.6, not 2.0, because his job approval is
  22% (NORC, Oct 2026) and incumbency is not an asset at that level; countywide Pappas 1.6; Wilson 1.4 for three
  races at 9-11%; Quigley 1.2 (district, not citywide, name ID); Cardenas 0.6; the rest 0-0.3.
- money: 0.6 per factor of ten of cash on hand over $25,000 (Sept 30, 2026 D-2 reports), loans counted at half.
- endorsements: 0.15 per union (the CTU counts as three, for its field operation), 0.03 per elected official,
  capped at 1.0.
- past vote: 0.05 per point of past citywide first-round share (Wilson, Mendoza).
These weights are judgment, not fitted: there is no dataset of Chicago races with these inputs. To stop the prior
from being more confident than any poll, its softmax temperature is set so the prior's leader gets 38% of the
decided vote, the mean first-place share in the last four first rounds (2011 55.3, 2015 45.6, 2019 17.5,
2023 32.9). The first version, without this, gave Giannoulias 56% of decided voters, more than the poll's 38%; that
was the reason for the change. *Rejected:* no prior (five candidates have no individual poll number at all);
fundraising alone (Giannoulias's $19M would swamp everything).

**Combining.** Poll and prior are averaged on the log-share scale by precision. The poll's error is the calibrated
error for the days from its fieldwork to election day, without the undecided term (handled next); the prior's is
1.2, a little wider than a five-month-old poll. Today the poll gets 59% of the weight. A week before the election,
with a fresh poll, it would get about 94%.

**Undecided voters (34% in the only poll) are allocated explicitly.** In each simulation they split by a Dirichlet
draw centered half on the decided shares and half on the prior: late deciders pay less attention, so name
recognition and money matter more for them. The Dirichlet's concentration is set from the calibration's undecided
term, so the spread it adds matches how much undecided voters moved results in 2019 and 2023.

**Correlated errors.** Half of each candidate's error variance comes from five shared factors: a progressive surge
(Johnson, a little Brewer and Quigley), Black voters consolidating (Wilson, Johnson, some Giannoulias and Pappas),
Latino voters consolidating (Mendoza, Cardenas, some Giannoulias), a conservative white vote (Kelly,
Carter-Walters, Holberg, Quinlan, some Wilson and Pappas), and the labor/establishment money effect (Giannoulias,
some Mendoza, Quigley, Pappas). So a simulation where Wilson surges is one where Johnson tends to sag. Loadings are
judgment from where each candidate's support is reported to be (NORC crosstabs, coverage). *Rejected:* independent
errors (understates how blocs move together); a fitted covariance (no data to fit 14 candidates).

**Ballot access is a probability, not an assumption.** Each simulation drops candidates with pending objections at
the rates in `field.json` (Johnson on the ballot 85%: unofficial counts put him about 2,000 over the minimum,
pending a handwriting review and possible appeal; Kelly 75%, residency; Carter-Walters and Ma 50%; Mendoza 90%;
Nee 85%; Quinlan 90%; the dual-candidacy challenges to Giannoulias, Pappas and Quigley 97%, since the same theory
already lost in court). Dropped candidates' voters move to the others by the runoff transfer rule. The forecast
reports outcomes with Johnson on and off the ballot separately. These rates are the most perishable numbers in the
model: set each to 1 or remove the candidate as rulings come in.

**Wards.** The 2023 election used the 2015 ward map; 2027 uses the 2023 map. I placed each 2022-map precinct (the
map both 2023 rounds used) in a new ward by a point inside it, which moves the precinct-level 2023 runoff exactly,
and split each old ward's first-round totals across new wards in proportion to where its runoff votes were cast.
The 2023 data are NBC Chicago's election-night snapshots (about 90% of the final count), the only machine-readable
ward and precinct results reachable from the build environment; the Board's own site refused automated requests.
Each candidate's ward lean comes from a 2023 coalition proxy: Wilson from Wilson 2023; Mendoza and Cardenas from
García 2023 (the Southwest Side Latino base); Kelly, Carter-Walters and Holberg from Vallas 2023; Johnson from half
his 2023 first round and half his runoff (his first-round vote was lakefront progressives; his Black-ward strength
showed in the runoff and in the NORC crosstabs); Giannoulias and Pappas from broad mixes (Giannoulias led every
racial group in the NORC poll); Quigley from a lakefront mix plus a North Side tilt. A damping exponent (0.4-1.0)
keeps a proxy from being copied one-for-one. Ward shares are solved so they always add back up to the citywide
share in each simulation. Wards are grouped into four blocs from 2023 results (Black-majority vote; García over 25%;
Johnson won the runoff; Vallas won the runoff): 15, 11, 11 and 13 wards.

**Runoff.** Eliminated candidates' voters split between the two finalists ward by ward: the closer a finalist on a
progressive-to-conservative scale (judgment), and the stronger the finalist in that ward's bloc, the more of them it
gets; 12% skip the runoff. A runoff-campaign shock of 0.35 on the log-odds scale (roughly ±8 points) is added:
the 2023 runoff polls had Vallas ahead and Johnson won by 4.4, and this forecast is four months earlier. The model's
weakest link: the transfer matrix is assumed, not estimated, and it drives the Johnson-vs-Giannoulias result (the
mayor wins about 7% of those runoffs here). *Rejected:* "top two by poll, then a coin flip" (ignores who the
other 60% of first-round voters are).

**First output (2026-12-12, 10,000 simulations, after the correction above):** runoff 80%; Giannoulias wins 68%
(first place 63%, top two 85%), Mendoza 12%, Johnson 4%, Wilson 4%. The likeliest runoffs are Giannoulias-Johnson
(20%) and Giannoulias-Mendoza (19%). Giannoulias leads every ward at the median, with lead probabilities from about
46% in Latino wards, where Mendoza is close, to 72% on the Northwest and Southwest sides.

**Results I'd expect to be challenged on, and the honest answers:**
- *Johnson wins only about 7% of runoffs against Giannoulias, and loses a Johnson-Wilson runoff 86% of the time even
  though Wilson polls 6%.* Both come from the transfer rule: on the progressive-to-conservative scale Johnson sits at
  -0.9 and nearly everyone else between 0 and 0.4, so eliminated candidates' voters flow away from him. That is
  defensible against Giannoulias (22% approval, NORC; a Pappas-commissioned two-way poll had him losing 56-23) and
  weak against Wilson, who has a ceiling the scale doesn't know about. A candidate-specific ceiling or a fitted
  transfer matrix (from 2019 and 2023 runoff precincts) is the next improvement.
- *Giannoulias wins outright (over 50% in February) 17% of the time.* That follows from 35% of decided voters in the
  only poll, a third undecided, and the wide Chicago error; whether a 14-candidate field allows it is a fair question.
- *The undecided split is very spread out* (Dirichlet concentration 3.3 across 14 candidates), because it is set to
  reproduce how much undecided voters moved results in 2019 and 2023. A smaller field would warrant a tighter split.

**Pipeline.** `python -m portfolio.build` is deterministic (fixed seed) and writes only files that changed. A daily
GitHub Action (`.github/workflows/portfolio-build.yml`) reruns it with today's date and commits the data. numpy and
pandas went into `requirements-dev.txt`, not `requirements.txt`: the bot itself doesn't need them.

## 3. Midterm retrospective (2026-12-12)

Code: `portfolio/midterm.py`; results fetched once by `portfolio/tools/fetch_midterm_results.py` into
`portfolio/midterm/data/results_2026.csv`. Output: `site/data/midterm_scorecard.json`.

**What counts as "the forecast", stated plainly.** On election night the desk had no probabilistic pre-election
forecast. The field (6 PM ET) placed each Senate race at its 2024 presidential margin at midterm turnout, and County
Watch had final polls for 15 races. The pre-election model (`cw_pre`: polling average blended with ratings, widths
fitted on 2000-2024) was committed on Nov 17, two weeks *after* the election. Its fit contains no 2026 result, so it
is a fair out-of-sample test, but it is a backtest, and the site says so in those words. *Rejected:* presenting the
Nov 17 model as if it had been published before the election (it wasn't); scoring only the 6 PM baseline (it was
never meant as a forecast and would make a weak strawman).

**Forecasts compared, on the same 71 Senate and governor races:** the model; the polling average alone (14 Senate
races with polls); the 12-rater consensus; Cook, Sabato and Silver Bulletin individually (each rating turned into a
margin and chance by the same lookup, so the comparison is of the ratings, not of different conversions); and the
6 PM baseline (winners and margins only). Scores: Brier, log loss, share of winners right, mean absolute margin
error, and mean signed error (positive = the non-Republican side did better than forecast).

**The raters' national mood was left in.** The model normally swaps the mood the raters assume for the generic
ballot. That needs a final 2026 generic-ballot figure I could not source and verify from here, so the ratings enter
as rated. This probably makes the model look a little worse in a wave year, and the scorecard says so.

**Results.** Wikipedia's 2026 Senate, governor and House pages (they cite the states' canvasses), retrieved
Dec 12, 2026. Margins are the leading Democrat (or an independent who outpolled every Democrat: Nebraska, Idaho and
South Dakota's Senate races, Alaska's House seat) minus the leading Republican; ranked-choice races use the final
round. Two parsing bugs were caught by checking surprising numbers, not by tests: Minnesota's DFL label (which
first made MN-SEN look like R+42) and Alaska's two-round listing. The Senate total was checked against Wikipedia's
own summary (54 D + 2 I = 56). Eight House districts are missing from the parsed table; no statewide race is.

**What it found (the honest version):**
- The model: Brier 0.058, 65 of 71 winners right (92%). All six misses (KS-GOV, KS-SEN, MS-SEN, NV-GOV, SC-SEN,
  TX-GOV) were Republican-favored races that Democrats won, and the average error was 5.8 points toward Republicans.
  Of the 22 races the model gave Democrats 30-90%, they won 21 (the exception: Nebraska's Senate race, 31%, which the
  Republican won). That is not overconfidence but a *one-directional miss*, the signature of a polling and ratings
  error shared across races in a wave, not of bad race-level widths. *Correction:* an earlier version of this line said
  all 22 went Democratic.
- The Senate: the model expected 52.8 Democratic and independent seats and gave 56 or more a 7.6% chance. The
  result was 56.
- Polls alone beat the blend on the 14 polled races (Brier 0.114 vs 0.125; ratings alone 0.181). Ratings pulled the
  blend toward the raters' milder mood. The model's 85/15 polls-to-ratings weights came from 2000-2024, when that was
  the right call more often than not.
- Among raters, Silver Bulletin's ratings had the lowest bias (+4.2) and a Brier (0.060) close to the model's; Cook's
  were the most cautious (Brier 0.085, 12 misses counting toss-ups).
- *Rejected framing:* "the model was 92% accurate." Most races are not close; accuracy flatters any forecast.
  The scorecard leads with Brier and the direction of the misses.

**The night's calls.** The desk called 111 races itself (by majority vote or override); 107 of them have a result
to check against (the rest are House control and districts missing from the results table). 3 were wrong (MN-01 called R, won by the Democrat by 0.1; MS-SEN called R, won by the Democrat by 0.9; MT-02 called D
by apparent mistake) and all three were retracted that night; MT-01 was retracted and then called correctly.
On the 74 races both the desk and the NYT feed called (NYT shows AP's calls), the desk was first every time, by a
median 105 minutes. **That headline number is misleading, and the site doesn't use it.** Split by how close the race
finished: in races decided by 20+ points the desk's median lead was 20 minutes, often 0-6, which is mostly the time
the bot took to read NYT's feed (an outlet's time is when the bot saw the call, not when NYT made it); in races
decided by under 5 points the desk was hours ahead of AP, sometimes a full day, and that is where two of its three
wrong calls were. So the honest finding is a speed-accuracy trade-off, shown on the site as lead time against final
margin. I first wrote here that feed lag was "minutes, not hours" across the board; one safe race (VA-SEN) shows a
99-minute gap, so feed lag can't be ruled out for every race and the page says so. Other caveats: 65 of the 74 are
House races, because NYT's statewide calls weren't read from the feed; Decision Desk HQ's calls were typed in by hand,
so they are left out of the timing entirely.

## 4. World Cup piece (2026-12-12)

Code: `portfolio/worldcup.py`; inputs fetched once by `portfolio/tools/fetch_worldcup.py`. Output:
`site/data/worldcup.json`. Kept small on purpose: the election work is the main piece.

**Ratings: World Football Elo, rebuilt from scratch** over all 50,000 men's internationals since 1872 (the open
martj42 dataset), with that method's published rules: K of 60/50/40/30/20 by competition, a goal-difference
multiplier, 100 points of home advantage, shootouts as draws. *Rejected:* FIFA's ranking (its pre-2018 history is
not a rating system); scraping eloratings.net (not reachable from the build, and rebuilding shows the work). The
rebuilt eve-of-tournament top four (Spain 2219, Argentina 2191, France 2125, England 2091) is in line with the
published Elo table's order.

**One match model for everything.** Each side's goals are Poisson with mean exp(a ± b·gap/400), fitted by maximum
likelihood on 20,064 competitive internationals from 1994 to June 10, 2026 (a = 0.21, b = 0.78: about 2.5 goals in
an even match). The same model gives win/draw/loss odds and the scorelines needed for group tiebreakers. *Rejected:*
the Elo expectancy formula alone (it has no draws), or a separate ordered logit for results plus another model for
scores (two models that can disagree).

**"As if live" means no future data:** before each match the forecast uses only ratings updated through the previous
match and model parameters fitted before kickoff. A test checks that the first match uses the eve-of-tournament
ratings exactly.

**Bracket shortcut, disclosed.** FIFA slots the eight best third-placed teams into the round of 32 with a
495-row lookup table. The pre-tournament simulation uses the real bracket's slots and puts qualifying thirds into the
third-place slots by a random matching that never pairs a team with its own group winner. From the round of 32 on,
title odds use the real bracket, read off the actual results. Knockout scores in the data include extra time; a
draw goes to penalties, scored as a coin flip.

**What it found:**
- Elo beat the base rate comfortably: ranked probability score 0.161 against 0.237, and the likeliest of the three
  results (win, draw, loss) happened in 64% of matches.
- Updating ratings during the tournament made the forecast slightly *worse* (RPS 0.161 live vs 0.158 frozen at
  June 10). Over 104 matches, World Cup results moved ratings by more than they told us. Reported as found.
- Favorites around 55% won 76% of the time (21 matches): the model was a little timid with mid-sized favorites.
- Spain went in as the Elo favorite at 22% to win the title and won it, beating Argentina 1-0 after extra time in the final, which
  the model had at 53-47. The biggest upsets by the model's odds were group-stage draws: Spain 0-0 Cape Verde
  (6%), England 0-0 Ghana (10%).
- *Rejected framing:* "the model picked the champion." A 22% favorite winning is about as surprising as it not
  winning would have been; the page says the forecast was right about the shape of the tournament, not that it
  "called" it.

## 5. Site (2026-12-12)

- **Static, no build step:** plain HTML, one stylesheet, one small shared script, D3 7.9.0 and marked 12.0.2 from
  jsDelivr. Pages read the JSON that `python -m portfolio.build` writes into `site/data/`, so the numbers on the site
  are always the pipeline's, never typed in. *Rejected:* a framework or bundler (nothing here needs one, and a
  reviewer can read the source of any page directly).
- **Hosting:** the site lives in `decision-desk/portfolio/site/` (the build rules keep new work under `portfolio/`) and
  a workflow, `.github/workflows/portfolio-pages.yml`, publishes that folder to GitHub Pages after every change and
  after each daily build. It needs one setting that can't be changed from here: Settings → Pages → Source:
  "GitHub Actions". *Rejected:* copying the site into the repository's `docs/` folder (that folder already holds the
  bot's documentation, and two copies drift).
- **Charts follow one set of rules:** a validated colour-blind-safe palette in light and dark; colour follows the
  entity, not its rank (Giannoulias is always blue, even if he falls behind); at most seven candidate colours, the
  other seven candidates in grey; one axis per chart; hover and keyboard focus on every mark; a table view for each
  chart so no number is only reachable by hovering. The 14-candidate field breaks the usual eight-colour limit, which
  is why the tail is grey rather than seven more hues.
- **Every page was rendered and looked at** in light and dark mode at desktop and phone widths, with no console errors
  and no horizontal scroll. Fixed from that review: overlapping miss labels on the midterm scatter, a clipped
  calibration label, a phone header that took a third of the screen, and two pieces of page copy that overstated the
  data (a calibration sentence and the call-timing claim above).
<!-- private -->
- **The "Final Life model" is not on the Projects page.** The plan lists it, but nothing in the repository or my notes
  describes it, and inventing a description would be worse than leaving it out. `projects.html` has a commented-out
  card ready for a one-line description.
- **The AI-use note** (`portfolio/ai_note.md`, shown on the methods page) is written in Anthony's voice and says plainly
  that Claude wrote most of the code. It describes the plan and rules he set; he should check it matches his own
  account before the site goes out.
<!-- /private -->

<!-- private -->
## Application email (2026-12-12, not published)

- Draft delivered to Anthony directly, not committed: a draft in a public repository shows a job search to anyone,
  including a current employer. It has a resume line. It links the Chicago forecast as "the working
  interactive" the posting asks for, because it is the live, updating piece and the most like the job.
- **The AI paragraph says plainly that Claude wrote most of the code.** The posting says they are "not just looking
  for a vibecoder"; the answer to that is not to understate the AI's part but to show the judgment around it (the plan,
  the rules, the decision log) and be ready to defend every choice. The draft does not credit Anthony with catches made
  during the build, describes the backtest as a backtest, and puts "which I've reviewed" in brackets: only true once he
  has read the log.
- Bracketed placeholders are left for things only Anthony knows (contact details, why Silver Bulletin, his own
  account of his review). The draft was briefly committed (commit 9426888) and then removed; it remains in git
  history unless that history is rewritten, which is Anthony's call. Note that `PORTFOLIO_PLAN.md` at the repository
  root also names the application.
<!-- /private -->

## 6. Independent check (2026-12-12)

Before calling the work done, a separate agent that had not seen the build checked it from scratch: 15+ facts
against primary sources (the Chicago field, poll and cash figures; a dozen Senate and governor results and the
Senate total; the World Cup knockout scores), every number quoted in prose against the data, all six pages at
desktop and phone widths in light and dark mode, and the folder for secrets or personal data. It found no wrong data
and nothing leaked. It did find: the poll's "others" belonged mostly to two people who aren't running (fixed, see
section 2); a false calibration sentence in this log (fixed, section 3); tables whose key columns sat off-screen on a
phone (fixed); internal notes showing on the public methods page (now hidden); and several model results worth
defending, now listed in section 2.

## 7. Newsroom redesign (2026-12-12, round 2)

- **Why.** Anthony's read: the first version looked like a generic generated page (system font, bordered cards on a
  grey page). A portfolio for a publication should look like a publication.
- **What.** A masthead (serif wordmark, a one-line description, the date) over a section bar with a heavy top rule;
  Newsreader for headlines and prose, Libre Franklin for data, labels and controls; a white page, near-black ink and
  one red used for kickers, the active section and notes. Boxes became rules: stat rows divided by hairlines, the
  home page laid out as a front page (lead story with the live odds, two side stories), a three-column footer.
  Bylines on the articles. Chart colours moved to a slightly deeper, print-like palette; every candidate keeps the
  same slot. Light and dark both kept.
- **Rejected.** A full rewrite of the page scripts (the charts already read their colours and fonts from CSS
  variables, so restyling through the stylesheet changed every chart without touching the model code); a webfont
  self-hosted in the repo (Google Fonts is fine on GitHub Pages and keeps the repo small).
- **Wording fix found while restyling.** The Chicago dek said "one poll, five months out", which read as if the
  election were five months away. It now says the only public poll was taken five months before the vote.

## 8. Chicago simulator (2026-12-12, round 2)

Page: `site/simulator.html` (embed: `site/embed/chicago-sim.html`). Engine: `site/assets/sim.js`. Inputs:
`portfolio/chicago_sim.py` -> `site/data/chicago_sim.json`, rebuilt with the forecast.

- **Why this tool.** The listing's own examples are reader tools on top of a model (pull a random simulation; turn a
  spreadsheet into a tool). The forecast already *is* 10,000 simulations; letting a reader see one, ward by ward, is
  the most direct way to show what a 68% means, and a "what if a new poll came out" panel answers the question
  readers actually ask between polls.
- **One model, two languages, one set of inputs.** The browser reruns steps 3-8 of the Python model. Nothing is
  refitted in JavaScript: the calibration, prior, loadings, ward leans and transfer table are exported as numbers
  by calling the same Python functions the forecast uses. *Rejected:* precomputing a few thousand simulations and
  sampling them (can't answer "what if a new poll"); a simplified browser model (would disagree with the forecast
  page, and a reader would notice).
- **Tested against the Python model.** `tests/test_portfolio_sim.py` runs the JavaScript engine under Node: the
  poll-plus-prior blend matches Python's to 1e-5, and 10,000 JavaScript simulations match 10,000 Python ones on
  every candidate's win and top-two odds within 4.5 standard errors. At build time the two agreed to within half a
  point for every candidate (Giannoulias 67.4 vs 68.0; runoff 79.5 vs 79.6).
- **A hypothetical poll counts as fielded today.** It gets the calibrated error for a poll 73 days out, so it carries
  74% of the weight in a named candidate's starting point (the September poll carries 59%). Candidates the sliders
  don't cover keep their September numbers; anything that doesn't add to 100 is rescaled. The scenario presets are
  labelled hypothetical on the page.
- **Seeded, shareable draws.** Each pulled election has a number and the page address carries it (`#sim-4242`), so
  a reader can send a specific simulated night to someone. The engine's generator is a seeded mulberry32 with
  Marsaglia-Tsang gamma draws for the Dirichlet.
- **Runs off the main thread.** 10,000 simulations take about 2.5 seconds; they run in a Web Worker with a progress
  bar, and fall back to the main thread where workers aren't available.
- **A result worth being able to explain.** In the "Johnson's 2023 voters come home" scenario, Giannoulias's odds go
  *up* (68% to 72%): a stronger Johnson takes the second runoff slot from Mendoza, and Johnson loses a runoff with
  Giannoulias far more often than Mendoza does, because most other candidates' voters sit closer to Giannoulias.
  That is the runoff-transfer assumption doing visible work, and it is the first thing to defend or question.
- **Map projection.** The ward outlines are drawn on a flat projection (longitude scaled by cos 41.84°), as on the
  forecast page; a spherical projection read the rings' winding as "everything except the ward".

## 9. AI data center power tool (2026-12-12, round 2)

Page: `site/datacenter.html` (embed: `site/embed/datacenter.html`). Inputs: `portfolio/datacenter.py` ->
`site/data/datacenter.json`, from EIA extracts fetched once by `portfolio/tools/fetch_datacenter.py`.

- **Why this tool.** It is the listing's "turn a spreadsheet into a tool" example in the domain I work in, and it
  touches Silver Bulletin's AI beat. The questions it answers (how big is a gigawatt campus next to a utility? how
  much solar would match it?) are ones readers ask and that are easy to get wrong.
- **Energy versus capacity is the point.** Most coverage converts gigawatts to "homes powered" and stops. The tool
  shows the energy comparisons, then explains why they understate the problem: a utility has to meet the peak every
  hour, and solar and wind earn only part of their nameplate toward it. That is the distinction I deal with daily
  in origination (accredited capacity versus energy), and it is why the largest campuses are getting gas plants.
- **Data.** EIA-861 for 2025 (published Oct 2026), the latest year: state sales sum the bundled and energy-only rows
  so retail-choice states aren't double counted; a utility's figure sums its bundled and delivery-only rows, i.e.
  everything over its wires. Households use the state's 2025 residential kWh per customer (U.S.: 10,491).
  Capacity factors are EIA's 2025 U.S. fleet averages (solar 24.0%, wind 33.8%, nuclear 91.1%, gas combined cycle
  58.7%). Context: LBNL's 176 TWh for all U.S. data centers in 2023; Uptime's 2026 industry-average PUE of 1.52.
- **Assumptions, labelled as such.** An 80% load factor (adjustable); company-stated campus sizes read as peak demand
  at the meter (they may mean IT load; the IT-load option and PUE cover that case). The gas row says that a fleet
  average understates a plant dedicated to a flat load.
- **Rejected.** A bill-impact number: it depends entirely on rate design and the contract, so the tool explains
  that instead of inventing a figure. Hourly matching (an 8,760-hour solar profile against the load): better, but
  needs a solar resource model per location; a good next version.
- **Utility list.** Twelve utilities with data center growth, weighted toward MISO, PJM and the Southeast, plus every
  state.

## 10. Mirroring the site to anthonyanchovy.github.io (2026-12-12, step 13, bot-repo side)

Workflow: `.github/workflows/portfolio-pages-repo.yml`. README it copies: `portfolio/pages_repo/README.md`.
Test: `tests/test_portfolio_pages_repo.py`.

- **Why a workflow, not a one-off copy.** The daily forecast rebuild changes `site/data/` every morning; a copy made
  by hand goes stale the next day. The workflow copies the whole site folder into the github.io repo when the site
  changes on `main`, after each successful daily build, and on demand. *Rejected:* making the github.io repo the
  source (the models, tests and decision log would live apart from the data they build); a git submodule (GitHub
  Pages serves submodules only if they're public and adds a second place to forget to update).
- **Needs one secret, and is harmless without it.** Pushing to another repo needs a token the default
  `GITHUB_TOKEN` can't provide. The workflow reads a `PAGES_REPO_TOKEN` secret (a fine-grained token limited to
  Contents on that one repo); until it exists every step after a notice is skipped and the run passes. The
  scheduled run that built this had no access to the github.io repo, so it could not add the secret or run the
  first sync; the README lists the four one-time clicks.
- **The bot repo's own Pages site keeps working.** `portfolio-pages.yml` is untouched; both copies are built from the
  same folder, so they can't drift apart. The test checks that no page uses a root-absolute link, which would work
  at anthonyanchovy.github.io but break under the bot repo's `/TDC_Election_Bot/` path.
- **The github.io repo is a published copy.** `rsync --delete` makes it match the site folder exactly (keeping only
  `.git` and a custom-domain `CNAME`), and its README says not to edit there.

## 11. Integration (2026-12-12, round 2)

- The home page now leads with the two tools (the simulator as the lead story, with the live odds; the data center
  tool beside it, with a worked figure), and the forecast, scorecard and World Cup sit in a row below. The navigation
  puts the tools first. The forecast page links to the simulator under its headline numbers.
- The AI note now names the tools among the things Anthony chose to build.

## 12. The github.io side of the mirror (2026-12-12, step 13)

- **The Pages repo pulls; it doesn't need to be pushed to.** `AnthonyAnchovy.github.io` now has its own workflow
  (`.github/workflows/sync.yml` there) that checks out this public repo every day at 12:23 UTC, an hour after the
  forecast rebuild, copies `decision-desk/portfolio/site/` over its root and commits if anything changed. Reading a
  public repo needs no token, so the site stays current with no secret to create or rotate. *Kept, not removed:*
  the push workflow from section 10 still works if a `PAGES_REPO_TOKEN` is ever added (it publishes immediately on
  each change instead of daily); without the secret it skips, as designed. Either one alone is enough.
- The live session copied the finished site there by hand as well, so it was current immediately.

## 13. Round 3: the look and conventions of FiveThirtyEight, Silver Bulletin and Split Ticket (2026-12-12)

- **Conventions, not branding.** The pages borrow how those sites present forecasts, not their logos, colours or
  names: a forecast reviewer would read a copy as a knockoff, and the conventions are what make those pages work.
- **Type.** Headlines, numbers and interface moved to a heavy sans (Libre Franklin 800) with tabular figures, the
  data-site register; the news serif survives only in the long-form methods prose.
- **Forecast page as a dashboard.** In order: a Silver Bulletin-style update banner (date, simulations, how many the
  leader won, how many went to a runoff); a 538-style topline in "X in 100" terms; 100 simulated elections as dots
  coloured by the eventual winner, each a link that opens the same draw in the simulator (simulation N on the page
  is `#sim-N` in the simulator, so the two always agree); every candidate's odds in a sortable table; a first-round
  share histogram with a candidate picker and the 50% line; the share ranges; the ward map; a runoff matchup matrix
  (how often each pair meets, and who wins when it does); the Johnson ballot scenarios; every public poll, used or
  not, with the reason; the inputs table; the forecast over time. Each chart ends with a source line, a "Copy link"
  to that section, and "Get the data" as CSV, which is how Datawrapper charts on Silver Bulletin read.
- **Model output widened for the charts, not changed.** The share histogram now covers 0-100% (it stopped at 60%,
  which cut off the top of Giannoulias's distribution), and the forecast file lists every runoff pairing seen 5 or
  more times instead of the top ten, so the matrix doesn't show common pairs as missing. Odds are unchanged.
- **The most debatable thing the new matrix makes visible.** Johnson loses almost every runoff (7% against
  Giannoulias, 14% against Wilson). That follows from the transfer rule (eliminated candidates' voters split by
  ideological closeness and bloc strength, and most of the field sits closer to his opponents) and from his 22-23%
  job approval. It is a strong claim from a judgment-set rule, and it is the first place a skeptic should push.

## 14. Scorecard: the Senate snake and a Split Ticket-style race table (2026-12-12, round 3)

- **Snake.** The 35 Senate races in one line from the forecast's most Democratic to most Republican, shaded by the
  forecast's chance, with the actual winner marked above each and misses outlined. A dashed line marks the tipping
  point: with 34 Democratic seats not up, the 17th race in forecast order is the one that delivers 51. Every seat is
  one block (538's version sizes states by electoral votes; Senate seats are equal). The chart makes the year's
  story visible at a glance: the forecast's order was right, and the misses sit just past the tipping point
  (Kansas, South Carolina, Mississippi), the seats a uniform shift toward Democrats would flip first.
- **Race table.** Cook's and Silver Bulletin's final ratings as colour-coded chips next to the forecast, sortable by
  any column (ratings sort by the chance they imply), with a search box and filters (Senate, governor, the
  forecast's misses). It was a collapsed list before.
- **Source lines** under every chart, with the backtest caveat in the source itself.

## 15. Datawrapper pipeline (2026-12-12, round 3)

Code: `portfolio/datawrapper.py`; workflow `.github/workflows/portfolio-datawrapper.yml`; setup in
`portfolio/DATAWRAPPER.md`; tests `tests/test_portfolio_datawrapper.py`.

- **Why.** Silver Bulletin builds its charts in Datawrapper inside Substack, and the listing asks for pipelines that
  update interactives when a model runs. So the forecast also lives as three Datawrapper charts (chance of winning as
  split bars, the forecast over time as lines, first-round share ranges as a range plot) that the daily build
  updates and republishes. They embed anywhere Datawrapper does, which my own D3 pages can't promise inside Substack.
- **How.** Datawrapper API v3: create the chart on the first run (`POST /charts`), then every run uploads the CSV
  (`PUT /charts/{id}/data`), sets the title, description, byline, source line and notes (`PATCH /charts/{id}`)
  and publishes (`POST /charts/{id}/publish`). Chart IDs are committed to `portfolio/datawrapper_charts.json`, so
  later runs update the same charts and their embed codes never change. Standard library only (urllib), so the
  workflow needs no extra packages.
- **Safe without a token.** Anthony is creating the account; until the `DATAWRAPPER_TOKEN` secret exists the job
  prints one line and passes. The forecast page shows the embeds only once IDs exist.
- **Tested without the network.** A fake API records every call: three charts are created on the first run and
  reused after, each gets data, metadata and a publish in that order, and the metadata carries the source line.
  The chart type IDs are Datawrapper's documented ones (d3-bars-split, d3-lines, d3-range-plot). Not yet tested
  against the live API; the first real run will show any field Datawrapper rejects, with the HTTP error in the log.
- **Rejected.** Hand-made Datawrapper charts updated by pasting (stale by the next morning); Datawrapper's "live
  data" feature pointed at a raw GitHub CSV (needs a paid plan, and the CSV still has to be built somewhere).

## 16. Round 4: visuals and plain language (2026-12-12)

- **Original illustrations, drawn in code** (`portfolio/tools/make_art.py`): a Chicago skyline with an L train and
  the municipal flag's six-pointed stars, a data center campus with its substation, transmission lines and solar,
  wind and gas supply, and a soccer pitch. They head the Chicago, simulator, data center and World Cup pages and the
  home page stories. SVG, so they are small and sharp at any size. *Rejected:* stock or AI-generated photos (licensing,
  and an editor would spot them); photos of the candidates (not ours to publish).
- **Placeholder portraits.** Each candidate has an initials portrait in their chart colour (`site/img/candidates/`),
  shown in the forecast topline the way forecast sites show candidate photos; `site/img/README.md` lists the files to
  swap for photos Anthony has the rights to, and his own headshot placeholder.
- **Jargon gets a definition where it appears.** Terms like runoff, "X in 100", simulation, Brier score, tipping
  point, capacity factor and PUE are dotted-underlined; hovering, tapping or tabbing to one shows a one- or
  two-sentence plain definition, and screen readers read it inline. One glossary in `common.js`, so a definition is
  written once.

## 17. "How it works, in pictures" (2026-12-12, round 4)

Page: `site/learn.html`, script `site/assets/learn.js`.

- **For readers who have never read a forecast.** It starts from the most common misreading (that 68% is a vote
  share or a promise) and answers it three ways: 100 squares coloured by how many of 100 elections each candidate
  wins (the real odds, rounded to whole elections by largest remainder so they add to 100), a weather-forecast
  analogy, and a five-step illustrated outline of the model, each step linked to the decision log.
- **"Watch 10,000 elections" runs the real model.** The animation calls the same browser engine as the simulator
  with the official inputs, one election per seed, so election 17 on this page is simulation 17 in the simulator.
  Each falling dot lands in the pile of the eventual winner; at higher speeds only a sample of elections get a
  visible dot and the rest go straight to the piles, so the counts stay exact. In one full run Giannoulias won
  6,861 of 10,000 (68.6%) against the forecast's 68.0%; the page explains that gap as sampling noise rather than
  hiding it. With reduced motion on, the piles fill in chunks with no falling dots.
- **Why the ranges are wide** draws the model's own calibrated error for the September poll (153 days out, 34%
  undecided) around a 35% candidate: an 80% band of roughly 12% to 69%.
- The home page links to it in a "New to election forecasts?" strip, and the Chicago topline links to it.

## 18. About page (2026-12-12, round 4)

- Built from the resume details on record, in the **generic version Anthony chose**: employers, titles, dates and
  plain descriptions of the work. No client, utility or counterparty names, no deal counts or dollar figures and no
  internal tools, since those may be confidential to his employers. No phone number, address or email.
- A career timeline (bars by date, hover or tab for each), role summaries, projects, education, tools and languages.
  What isn't confirmed (degree, major and year; LinkedIn URL) was first shown as yellow placeholders; the final check
  (section 22) moved them into HTML comments so readers never see them. The headshot is a placeholder like the
  candidates'. "About" replaces "Projects" in the navigation; the projects page is linked from it.

## 19. Election-night replay and the Senate seat chart (2026-12-12, round 4)

- **Replay.** Every call the desk made on Nov. 3, from the bot's own call log, replayed on a clock from 6 PM ET:
  press play (18 minutes of the night per second) or drag the slider. A state map fills in as Senate or governor
  races are called (toggle), wrong calls are outlined, and a ticker lists every call, House seats included, marking
  the wrong ones and the retractions. A running caption counts calls, how many came before the New York Times feed
  showed one, and how many were wrong so far. "Before the NYT feed" is worded that way on purpose: in lopsided races
  the gap is mostly the bot's polling delay (section 4). State outlines come from the bot's `state_shapes.json`;
  rings are rewound per polygon so the spherical projection draws each state rather than the rest of the globe.
- **Seat chart.** The 100-seat Senate as a hemicycle, the chamber graphic forecast sites use: seats not up in 2026
  faded, the 35 contested seats solid and ordered by margin, the forecast's misses outlined, hover or tab for each
  race. It assumes the 34 Democratic and allied seats not up, as the forecast did.

## 20. Find your ward (2026-12-12, round 4)

- **Why.** A citywide 68% means little to most readers; "what about where I live?" is the first question people ask
  of an election map. The card answers it in plain words: who finishes first in the ward and how often (out of 100
  simulated elections, with a bar), a typical result, the 2023 runoff there, and the ward's bloc and why that matters.
- **Ways in.** Type a neighborhood or ward number, use your location, or click the map (forecast page and simulator).
  Neighborhoods are the city's 77 official community areas; about 30 everyday names (Wicker Park, Pilsen, Wrigleyville,
  West Loop...) point to the community area they sit in, and the card says so rather than pretending to precision it
  doesn't have. Location is matched to a ward in the browser (point in polygon on the ward outlines) and never sent.
- **The lookup.** `tools/fetch_community_areas.py` overlaps the community areas (data portal igwz-8jzy) with the ward
  map (p293-wvbd) once and saves `chicago/data/community_ward.csv`; the build reads only the CSV. Overlap is by land
  area, not population, which over-weights parks and rail yards. The card shows every ward holding 3% or more of a
  neighborhood so readers pick their own. Shares add to within 1% for 75 of 77 areas; the gap is slivers under 1%, which are dropped, and stretches where the two maps draw the lakefront differently.
- **In the simulator** the same card adds who led that ward in the election just drawn, so a reader can see their own
  ward flip from one simulation to the next.

## 21. Cross-page polish (2026-12-12, round 4)

- Every chart now carries the same foot the forecast sites use: a source line with links, "Copy link" and, where
  there's a table behind it, "Get the data" as CSV. Added on the World Cup page (four), the data center tool (two) and
  the simulator.
- **Links reopen what you were looking at.** The data center tool keeps its scenario in the address
  (`#mw=300&lf=80&r=util:...`), so a copied link opens the same campus, load factor and comparison; the simulator
  already did this for a simulated election (`#sim-N`); the forecast page does it for a ward card (`#ward-N`).
- World Cup tables sort like the others (the forecast bar sorts by the first team's chance). The simulator's ward map
  uses the site's hover card instead of the browser's slow native tooltip, keeping a text label for screen readers
  and the native tooltip only inside embeds, which don't load the site script.
- The data center heading names what it compares against ("Against Virginia's electricity use") instead of always
  saying "the utility".

## 22. Final independent check (2026-12-12, step 20)

Two fresh agents that had not seen the build checked the finished site: one rebuilt every JSON file from scratch
(byte-identical to what is committed) and rechecked the numbers against the data and the code; the other loaded all
12 pages at desktop and phone width in light, dark and toggled themes (no console errors, no failed requests),
exercised every control and tested the embeds inside iframes. What they found and what changed:

- **The replay said 7 wrong calls; the page says 3.** The replay counted calls never checked against a result
  (`correct` is null for 4 of 111) as wrong, and its ticker labelled them "wrong, later retracted". Both now count only
  `correct === false`. The same null-as-wrong slip sat in a tooltip on the speed chart; fixed too.
- **A wrong call was plotted as a "lead".** MT-02's lead over NYT was measured from the desk's (wrong) Democratic call
  to NYT's Republican call, which is not a lead at all. `midterm.py` now measures lead only when the desk and NYT called
  the same party. The chart caption had also said the wrong calls were where the long leads were; none of the three is
  on that chart (NYT never called MN-01 or MS-SEN and called MT-02 the other way), and the caption now says so.
- **The backtest was worded like a live forecast** on the home and learn cards. Both now say "backtested".
- **Claims trimmed to what is true.** "Consensus of 12 raters" is "up to 12" (8 rated every race; 4 rated the Senate
  only). The About card no longer lists Datawrapper as running: the pipeline is built but publishes nothing until the
  `DATAWRAPPER_TOKEN` secret exists. The AI note said "nothing ships if the bot's tests fail", which no workflow
  enforced; it now says every push waited for the full suite, and the daily data rebuild now runs the full suite
  (bot included) instead of only the Chicago tests before committing anything. *Rejected:* gating every Pages deploy
  on the test workflow, because the github.io copy also pulls on its own schedule, so the claim still would not hold.
- **Numbers typed into pages now come from the data:** "68 in 100" on the home and learn pages and the candidate
  count, so they follow the daily rebuild and the Dec 17 ballot certification. The glossary uses "X in 100".
- **About page placeholders** (LinkedIn, degree) moved into HTML comments for Anthony to fill; readers see nothing
  missing. The About intro names Invenergy, as the home page and the approved role summaries already did.
- **Embeds.** Heights are measured from the content, not `documentElement.scrollHeight` (which can never shrink
  below the iframe's own height), and the data center embed now re-measures on any size change and when its "size it
  from the IT load" panel opens. Links in embeds open a new tab instead of navigating the iframe. Embeds default to
  light so they don't go black inside a white host page on a dark-mode phone; `?theme=dark` or `?theme=auto` opts
  out. Open question for Anthony, not verified here: Substack's editor is believed to embed only from providers it
  supports (Datawrapper among them), not arbitrary iframes. If so, a Substack post would carry a Datawrapper chart
  or a link to the tool, and the iframe is for sites that take raw embeds.
- **Theme toggle and phone fixes.** The runoff matrix and the learn page's range chart redraw when the theme changes.
  The learn page's falling-elections canvas shrinks or shortens pile labels to fit each column and wraps its caption.
  About timeline labels wrap under their bars on phones instead of being cut off. The histogram's median label moves
  to the other side of its line when the 50% line is close. The speed chart's y scale is clamped so long leads can't
  be drawn over the legend.
- **"The forecast over time"** is hidden until the daily rebuild has a second point; a one-point line is not a chart.
- **Methods page** drops the log's opening paragraph (it repeated the page's dek), strips build dates and "round"
  tags from section titles and adds a contents list. The log itself is unchanged.
- **Accessibility.** Every focusable dot, bar and seat on the scorecard has an accessible name, the replay slider
  reads out the clock time, and the World Cup calibration chart is labelled. The data center MW field snaps back to
  the value actually used when it is left empty, zero or over 10 GW.
- **Left as is, on purpose:** the public repo holds the plan and private notes (Anthony's call, flagged to him), the
  phone navigation stays a sideways-scrolling strip, and there is still no skip link.
