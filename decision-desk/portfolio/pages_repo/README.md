# anthonyanchovy.github.io

Anthony Oliveira's portfolio of interactive data journalism: reader tools, election forecasts, and an honest
scorecard of past forecasts against what actually happened.

Live at **https://anthonyanchovy.github.io/**.

## Where the code lives

This repo is a published copy. Every page, script and data file here is copied automatically from
[`decision-desk/portfolio/site/`](https://github.com/AnthonyAnchovy/TDC_Election_Bot/tree/main/decision-desk/portfolio/site)
in [AnthonyAnchovy/TDC_Election_Bot](https://github.com/AnthonyAnchovy/TDC_Election_Bot), which also holds the
Python models that build the data (`decision-desk/portfolio/`), their tests, and the decision log
(`decision-desk/portfolio/DECISIONS.md`). **Don't edit files here**: the next sync overwrites them.

## How it updates

The workflow `.github/workflows/portfolio-pages-repo.yml` in the code repo copies the site here whenever the site
changes on `main` and after each daily forecast rebuild (11:17 UTC). It can also be run by hand from the code repo's
Actions tab ("portfolio mirror to github.io" -> Run workflow).

## One-time setup

1. On GitHub: Settings (your account) -> Developer settings -> Personal access tokens -> Fine-grained tokens ->
   Generate new token. Repository access: **Only select repositories** -> `AnthonyAnchovy.github.io`.
   Permissions: **Contents: Read and write** (nothing else). Pick an expiry past the hiring process.
2. In `TDC_Election_Bot`: Settings -> Secrets and variables -> Actions -> New repository secret, named
   `PAGES_REPO_TOKEN`, value = the token.
3. In this repo: Settings -> Pages -> Build and deployment -> Source: **Deploy from a branch**, branch `main`,
   folder `/ (root)`.
4. In `TDC_Election_Bot`: Actions -> "portfolio mirror to github.io" -> Run workflow. The site appears here within a
   minute or two.

Until step 2 is done the workflow passes without copying anything.
