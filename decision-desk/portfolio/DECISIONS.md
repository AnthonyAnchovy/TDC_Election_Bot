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

## 1. Chicago model (2026-12-12)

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
Candidates the poll lumped into "other" (Kelly, Nee, Quinlan, Carter-Walters, Ma: 2.9% combined) share that
figure in proportion to the prior, and get 1.5× the poll error because their individual numbers are inferred.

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
mayor wins about 9% of those runoffs here). *Rejected:* "top two by poll, then a coin flip" (ignores who the
other 60% of first-round voters are).

**First output (2026-12-12, 10,000 simulations):** runoff 76%; Giannoulias wins 70% (first place 65%, top two 86%),
Mendoza 13%, Johnson 5%, Wilson 4%. The likeliest runoffs are Giannoulias-Johnson (21%) and Giannoulias-Mendoza
(19%). Giannoulias leads every ward at the median, with lead probabilities from about 47% in Latino wards, where
Mendoza is close, to 75% on the Northwest and Southwest sides.

**Pipeline.** `python -m portfolio.build` is deterministic (fixed seed) and writes only files that changed. A daily
GitHub Action (`.github/workflows/portfolio-build.yml`) reruns it with today's date and commits the data. numpy and
pandas went into `requirements-dev.txt`, not `requirements.txt`: the bot itself doesn't need them.
