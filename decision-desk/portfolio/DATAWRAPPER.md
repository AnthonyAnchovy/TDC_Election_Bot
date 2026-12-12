# Datawrapper charts: one-time setup

The daily build also keeps three live Datawrapper charts of the Chicago forecast (chance of winning, the forecast
over time, first-round share ranges). Code: `portfolio/datawrapper.py`. Workflow:
`.github/workflows/portfolio-datawrapper.yml`, which runs after each successful `portfolio build`.

1. Create a free account at https://www.datawrapper.de.
2. In Datawrapper: Settings → API Tokens → Create new token. Give it the **chart: read** and **chart: write**
   scopes (folder scopes aren't needed). Copy the token; it's shown once.
3. In GitHub: this repo → Settings → Secrets and variables → Actions → New repository secret. Name
   `DATAWRAPPER_TOKEN`, value the token.
4. Actions tab → "portfolio datawrapper" → Run workflow. The first run creates the charts and commits their IDs to
   `portfolio/datawrapper_charts.json`; after that, every daily build updates and republishes the same charts.

Once the IDs exist, the forecast page shows the three Datawrapper embeds in a "These charts in Datawrapper"
section, and each chart can be embedded anywhere, Substack included, from its Datawrapper page.

Locally: `DATAWRAPPER_TOKEN=... python -m portfolio.datawrapper` after `python -m portfolio.build`.
