// 2026 World Cup page.
(async function () {
  "use strict";
  let D;
  try { D = await P.data("worldcup.json"); } catch (e) { P.fail(document.querySelector("main"), e); return; }
  const cps = D.checkpoints, S = D.scores;
  // the five teams with the best pre-tournament odds, in that order, keep fixed colours
  const TEAMS = Object.keys(cps[0].odds).slice(0, 5);
  const SLOTS = ["--s1", "--s2", "--s3", "--s4", "--s5"];
  const color = t => P.css(SLOTS[TEAMS.indexOf(t)] || "--other");
  const path = D.champion_odds_path;

  [[`${D.champion}`, `won, beating ${D.runner_up} in the final`],
   [`${path[0].p}%`, `${D.champion}'s title odds before kickoff, the highest of any team`],
   [S.live.rps.toFixed(3), `RPS on 104 matches, vs. ${S.base.rps.toFixed(3)} for the base rate`],
   [`${Math.round(S.live.top_pick_right * 100)}%`, "of matches ended in the forecast's likeliest result"]]
    .forEach(([v, l]) => { const t = document.createElement("div"); t.className = "tile"; t.innerHTML = '<div class="v"></div><div class="l"></div>'; t.querySelector(".v").textContent = v; t.querySelector(".l").textContent = l; document.getElementById("tiles").appendChild(t); });

  function titleChart() {
    const el = document.getElementById("title");
    const lg = document.getElementById("title-legend"); lg.replaceChildren();
    TEAMS.forEach(t => { const s = document.createElement("span"); const i = document.createElement("i"); i.className = "line"; i.style.background = color(t); s.append(i, t); lg.appendChild(s); });
    const W = Math.max(el.clientWidth, 300), narrow = W < 560, H = 320, m = { t: 16, r: narrow ? 16 : 120, b: narrow ? 60 : 40, l: 40 };
    const labels = ["Before kickoff", "Round of 32", "Round of 16", "Quarterfinals", "Semifinals", "Final"];
    const x = d3.scalePoint(d3.range(cps.length), [m.l, W - m.r]);
    const ymax = Math.min(100, Math.ceil(d3.max(cps, c => d3.max(TEAMS, t => c.odds[t] || 0)) / 10) * 10);
    const y = d3.scaleLinear([0, ymax], [H - m.b, m.t]);
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", "Title odds by round");
    const yt = y.ticks(5);
    svg.append("g").attr("class", "grid").selectAll("line").data(yt).join("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", d => y(d)).attr("y2", d => y(d));
    svg.append("g").selectAll("text").data(yt).join("text").attr("x", m.l - 6).attr("y", d => y(d)).attr("dy", "0.32em").attr("text-anchor", "end").text(d => d + "%");
    svg.append("g").selectAll("text").data(labels).join("text").attr("x", (d, i) => x(i)).attr("y", H - m.b + 18)
      .attr("text-anchor", (d, i) => narrow ? "end" : i === 0 ? "start" : i === labels.length - 1 ? "end" : "middle")
      .attr("transform", (d, i) => narrow ? `rotate(-35,${x(i)},${H - m.b + 18})` : null).text(d => d);
    TEAMS.forEach(t => {
      // a team that has been knocked out drops to 0 and the line ends there
      const pts = []; for (let i = 0; i < cps.length; i++) { const v = cps[i].odds[t] || 0; pts.push([i, v]); if (!v) break; }
      svg.append("path").attr("fill", "none").attr("stroke", color(t)).attr("stroke-width", 2).attr("stroke-linejoin", "round").attr("stroke-linecap", "round")
        .attr("d", d3.line(p => x(p[0]), p => y(p[1]))(pts));
      svg.append("g").selectAll("circle").data(pts).join("circle").attr("cx", p => x(p[0])).attr("cy", p => y(p[1])).attr("r", 4)
        .attr("fill", color(t)).attr("stroke", P.css("--surface")).attr("stroke-width", 2);
      const last = pts[pts.length - 1];
      if (!narrow && last[1] > 0) svg.append("text").attr("x", x(last[0]) + 10).attr("y", y(last[1])).attr("dy", "0.32em").attr("class", "label-strong").text(`${t} ${last[1]}%`);
    });
    // crosshair-style hover per round: everyone's odds at that point
    const band = (W - m.l - m.r) / (cps.length - 1);
    svg.append("g").selectAll("rect").data(cps).join("rect").attr("x", (c, i) => x(i) - band / 2).attr("width", band).attr("y", m.t).attr("height", H - m.t - m.b)
      .attr("fill", "transparent").attr("tabindex", 0)
      .on("pointermove focus", (ev, c) => P.showTip(ev, c.label, Object.entries(c.odds).slice(0, 6).map(([k, v]) => ({ label: k, value: v + "%", color: TEAMS.includes(k) ? color(k) : null }))))
      .on("pointerleave blur", P.hideTip);
  }
  if (!document.querySelector("#title").parentElement.querySelector("details"))
    P.tableView(document.getElementById("title").parentElement, ["Team"].concat(cps.map(c => c.label)),
      Object.keys(cps[0].odds).slice(0, 12).map(t => [t].concat(cps.map(c => c.odds[t] !== undefined ? c.odds[t] + "%" : "out"))));

  function scores() {
    const t = document.createElement("table"); t.className = "data";
    t.innerHTML = "<thead><tr><th>Forecast</th><th>RPS, all</th><th>Group stage</th><th>Knockouts</th><th>Log loss</th><th>Likeliest result happened</th></tr></thead>";
    const tb = document.createElement("tbody");
    [["live", "Elo, updated after every match"], ["frozen", "Elo, frozen at June 10"], ["base", "Base rate"]].forEach(([k, label]) => {
      const s = S[k]; const tr = document.createElement("tr"); if (k === "base") tr.className = "dim";
      [label, s.rps.toFixed(3), s.group ? s.group.rps.toFixed(3) : "—", s.knockout ? s.knockout.rps.toFixed(3) : "—", s.log_loss.toFixed(3), Math.round(s.top_pick_right * 100) + "%"]
        .forEach(v => { const td = document.createElement("td"); td.textContent = v; tr.appendChild(td); });
      tb.appendChild(tr);
    });
    t.appendChild(tb); document.getElementById("scores").replaceChildren(P.sortable(t));
  }

  function calib() {
    const el = document.getElementById("calib");
    const bins = D.calibration;
    const W = Math.max(el.clientWidth, 300), H = 280, m = { t: 12, r: 16, b: 40, l: 48 };
    const x = d3.scaleLinear([0, 1], [m.l, W - m.r]), y = d3.scaleLinear([0, 1], [H - m.b, m.t]);
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
      .attr("aria-label", "Calibration: how often outcomes happened against the probability the model gave them");
    const t = [0, .25, .5, .75, 1];
    svg.append("g").attr("class", "grid").selectAll("line").data(t).join("line").attr("y1", d => y(d)).attr("y2", d => y(d)).attr("x1", m.l).attr("x2", W - m.r);
    svg.append("g").selectAll("text").data(t).join("text").attr("x", d => x(d)).attr("y", H - m.b + 18).attr("text-anchor", "middle").text(d => Math.round(d * 100) + "%");
    svg.append("g").selectAll("text").data(t).join("text").attr("y", d => y(d)).attr("x", m.l - 6).attr("dy", "0.32em").attr("text-anchor", "end").text(d => Math.round(d * 100) + "%");
    svg.append("text").attr("x", (m.l + W - m.r) / 2).attr("y", H - 4).attr("text-anchor", "middle").text("Forecast probability (bin average)");
    svg.append("line").attr("class", "ref").attr("x1", x(0)).attr("y1", y(0)).attr("x2", x(1)).attr("y2", y(1));
    const g = svg.append("g").selectAll("g").data(bins).join("g").attr("transform", b => `translate(${x(b.forecast)},${y(b.observed)})`);
    g.append("circle").attr("r", b => 3 + Math.sqrt(b.n) * 0.8).attr("fill", P.css("--s1")).attr("fill-opacity", 0.85).attr("stroke", P.css("--surface")).attr("stroke-width", 2);
    g.append("circle").attr("r", 16).attr("fill", "transparent").attr("tabindex", 0)
      .on("pointermove focus", (ev, b) => P.showTip(ev, `Forecast ${b.bin}`, [{ label: "Average forecast", value: Math.round(b.forecast * 100) + "%" }, { label: "Happened", value: Math.round(b.observed * 100) + "%" }, { label: "Outcomes", value: String(b.n) }]))
      .on("pointerleave blur", P.hideTip);
    if (!el.parentElement.querySelector("details"))
      P.tableView(el.parentElement, ["Forecast bin", "Outcomes", "Average forecast", "Happened"], bins.map(b => [b.bin, b.n, Math.round(b.forecast * 100) + "%", Math.round(b.observed * 100) + "%"]));
  }

  let stage = "upsets";
  const stages = ["Group stage", "Round of 32", "Round of 16", "Quarterfinals", "Semifinals", "Third place", "Final"];
  P.segmented(document.getElementById("stage-controls"), [["upsets", "Biggest upsets"]].concat(stages.map(s => [s, s])), "upsets", k => { stage = k; matches(); }, "Stage");
  function matches() {
    const rows = stage === "upsets" ? D.upsets : D.matches.filter(m => m.stage === stage);
    const t = document.createElement("table"); t.className = "data";
    t.innerHTML = "<thead><tr><th>Match</th><th>Score</th><th class='l bar-cell'>Forecast: win · draw · win</th><th>Chance of what happened</th></tr></thead>";
    const tb = document.createElement("tbody");
    const ns = "http://www.w3.org/2000/svg";
    const cols = [P.css("--s1"), P.css("--mid"), P.css("--s2")];
    rows.forEach(r => {
      const tr = document.createElement("tr");
      const a = document.createElement("td"); a.textContent = `${r.home} vs. ${r.away}`; a.title = `${r.date}, ${r.stage}. Elo ${r.elo[0]} vs ${r.elo[1]}`;
      a.dataset.sort = r.date + " " + r.home;
      const b = document.createElement("td"); b.textContent = r.score + (r.shootout ? ` (${r.shootout} on pens)` : "");
      b.dataset.sort = r.score.split("-").reduce((x, y) => +x + +y, 0);
      const c = document.createElement("td"); c.className = "l bar-cell"; c.dataset.sort = r.p[0];
      const svg = document.createElementNS(ns, "svg"); svg.setAttribute("width", 180); svg.setAttribute("height", 16);
      const [h, a2] = r.score.split("-").map(Number); const y = h > a2 ? 0 : h === a2 ? 1 : 2;
      let x0 = 0;
      r.p.forEach((p, i) => {
        const w = Math.max(0, 180 * p - 2);
        const rect = document.createElementNS(ns, "rect"); rect.setAttribute("x", x0); rect.setAttribute("width", w); rect.setAttribute("height", 16); rect.setAttribute("rx", 3);
        rect.setAttribute("fill", cols[i]); rect.setAttribute("opacity", i === y ? 1 : 0.35);
        if (i === y) { rect.setAttribute("stroke", P.css("--ink")); rect.setAttribute("stroke-width", 1.5); }
        svg.appendChild(rect); x0 += 180 * p;
      });
      svg.setAttribute("aria-label", `${r.home} ${Math.round(r.p[0] * 100)}%, draw ${Math.round(r.p[1] * 100)}%, ${r.away} ${Math.round(r.p[2] * 100)}%`);
      svg.addEventListener("pointermove", ev => P.showTip(ev, `${r.home} vs. ${r.away}`, [
        { label: `${r.home} wins`, value: Math.round(r.p[0] * 100) + "%", color: cols[0] }, { label: "Draw", value: Math.round(r.p[1] * 100) + "%", color: cols[1] },
        { label: `${r.away} wins`, value: Math.round(r.p[2] * 100) + "%", color: cols[2] }], `${r.stage}, ${r.date}`));
      svg.addEventListener("pointerleave", P.hideTip);
      c.appendChild(svg);
      const d = document.createElement("td"); d.textContent = Math.round(r.p_result * 100) + "%";
      tr.append(a, b, c, d); tb.appendChild(tr);
    });
    t.appendChild(tb); document.getElementById("matches").replaceChildren(P.sortable(t));
  }

  scores(); matches();
  const SRC = [{ label: "Mart Jürisoo's international results dataset (CC0)", url: "https://github.com/martj42/international_results" },
    { label: "Elo method after World Football Elo Ratings", url: "https://www.eloratings.net/about" }];
  const panel = id => document.getElementById(id).closest(".panel");
  // give each chart's heading the id its "Copy link" points to
  [["title", "title-odds"], ["scores", "scores-h"], ["calib", "calib-h"], ["matches", "matches-h"]].forEach(([id, h]) => {
    let e = panel(id).previousElementSibling; while (e && e.tagName !== "H2") e = e.previousElementSibling; if (e) e.id = h; });
  P.chartFoot(panel("title"), { id: "title-odds", sources: SRC,
    csv: () => [["team"].concat(cps.map(c => c.label))].concat(Object.keys(cps[0].odds).map(t => [t].concat(cps.map(c => c.odds[t] !== undefined ? c.odds[t] : "")))) });
  P.chartFoot(panel("scores"), { id: "scores-h", sources: SRC,
    csv: () => [["forecast", "rps", "rps_group", "rps_knockout", "log_loss", "top_pick_right"]].concat(["live", "frozen", "base"].map(k =>
      [k, S[k].rps, S[k].group ? S[k].group.rps : "", S[k].knockout ? S[k].knockout.rps : "", S[k].log_loss, S[k].top_pick_right])) });
  P.chartFoot(panel("calib"), { id: "calib-h", sources: SRC,
    csv: () => [["bin", "n", "forecast", "observed"]].concat(D.calibration.map(c => [c.bin, c.n, c.forecast, c.observed])) });
  P.chartFoot(panel("matches"), { id: "matches-h", sources: SRC,
    csv: () => [["date", "stage", "team_1", "team_2", "score", "shootout", "elo_1", "elo_2", "p_team_1", "p_draw", "p_team_2", "rps"]]
      .concat(D.matches.map(m => [m.date, m.stage, m.home, m.away, m.score, m.shootout || "", m.elo[0], m.elo[1], m.p[0], m.p[1], m.p[2], m.rps])) });
  P.responsive(() => { titleChart(); calib(); matches(); });
})();
