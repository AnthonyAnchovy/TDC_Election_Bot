# Application email (draft)

**To:** silverbulletin.media@gmail.com
**Subject:** Associate Interactive Developer
**Send by:** Friday, Dec 18, 2026, 5 pm ET
**Attach:** resume (PDF)

Before sending, check:
1. The site is live: Settings → Pages → Source: "GitHub Actions", then open the link below.
2. After the Board certifies the ballot (Dec 17), the Chicago field is updated (`portfolio/chicago/field.json`,
   then `python -m portfolio.fill_pack` and `python -m portfolio.build`), so the forecast you send shows the real
   ballot.
3. The AI paragraph matches what you would say in an interview. Change anything that doesn't.
4. Fill or delete the bracketed bits.

---

Hi,

I'm applying for the Associate Interactive Developer role. The working interactive I'd like you to look at is a
forecast of Chicago's Feb. 23 mayoral election:

https://anthonyanchovy.github.io/TDC_Election_Bot/chicago.html

It runs 10,000 simulations of a 14-candidate race and its likely April runoff. It blends a weighted poll average with
a fundamentals prior, splits undecided voters explicitly, moves candidates' errors together in voting blocs, treats
pending ballot challenges (including the one against Mayor Johnson) as probabilities, and projects every ward on
the new map. The error bands come from how far Chicago's own 2019 and 2023 polls missed, which is why they're wide.
It reruns every morning.

My role: I defined the project, decided what each piece should show and how it should be judged, and own every
modeling choice. Those choices are written up in a decision log on the site (alternatives rejected, and why) that I
can walk through in an interview. The same site has two smaller pieces: a scorecard of my election-night
Discord "decision desk" against the 2026 results, which reports that our forecast underestimated the Democratic wave
and that our three wrong calls came in the close races we called fastest; and an Elo forecast of the 2026 World Cup
run as if live.

How I used AI: I built this with Claude as a coding and research agent. Claude wrote most of the code and gathered
the data, working from a plan and rules I set: log every judgment call, report misses as found, and don't ship
anything that breaks the existing bot's test suite. What I'd point to as mine is the judgment: what to model, what
counts as evidence, and whether a number holds up. The log also records the mistakes caught during the build,
including a parser that read Minnesota's DFL as Republican and a timing comparison that would have made our desk look
faster than AP for the wrong reason. [Add one or two sentences in your own words about a choice you made or changed
yourself after reading the log. Only claim what you did.]

A little about me: I'm a Senior Analyst in origination at Invenergy in Chicago, where I bid power projects into
utility procurements, and before that I worked in M&A. I studied at the University of Chicago. [One line on why
Silver Bulletin, in your words.]

The code is public: https://github.com/AnthonyAnchovy/TDC_Election_Bot/tree/main/decision-desk/portfolio

Thanks for considering me,
Anthony Oliveira
[phone / email]

---

## Resume line (Projects section)

**Election forecasting portfolio** (anthonyanchovy.github.io/TDC_Election_Bot) · Built a daily-updating Monte Carlo
forecast of Chicago's 2027 mayoral race (poll average, fundamentals prior, correlated bloc errors, ward-level runoff
transfers; error calibrated on 41 local polls) and a public scorecard of a 2026 election-night calling desk I ran for
111 races; Python, D3, GitHub Actions.

Shorter variant: **Chicago 2027 mayoral forecast** · Daily-updating 10,000-simulation forecast with a ward map and a
public decision log; Python, D3.
