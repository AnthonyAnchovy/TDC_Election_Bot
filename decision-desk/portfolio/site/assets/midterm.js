// 2026 midterm scorecard page.
(async function () {
  "use strict";
  let D;
  try { D = await P.data("midterm_scorecard.json"); } catch (e) { P.fail(document.querySelector("main"), e); return; }
  const S = D.scores, M = S.model, seats = D.senate_seats, calls = D.calls;
  const OFFICE = { SEN: ["Senate", "--s1"], GOV: ["Governor", "--s2"] };
  const misses = new Set(M.misses.map(m => m.race));
  const name = r => r.replace("-SEN", " Senate").replace("-GOV", " governor");

  // --- tiles
  const pAtLeast = seats.forecast ? Object.entries(seats.forecast.seats).filter(([k]) => +k >= seats.actual).reduce((a, [, v]) => a + v, 0) : null;
  const correctCalls = calls.checked - calls.wrong.length;
  [[M.brier.toFixed(3), "Brier score on 71 races (0 is perfect; always saying 50% scores 0.25)"],
   [`${Math.round(M.accuracy * M.n)} of ${M.n}`, "winners right; all misses went the same way"],
   [`+${M.margin_bias.toFixed(1)}`, "points: how far Democrats beat the forecast, on average"],
   [`${seats.actual} seats`, `Senate result; the model said ${seats.forecast.mean_seats.toFixed(1)} and gave ${seats.actual}+ a ${Math.round(pAtLeast * 100)}% chance`],
   [`${correctCalls} of ${calls.checked}`, "desk calls right; the 3 wrong ones were retracted that night"]]
    .forEach(([v, l]) => { const t = document.createElement("div"); t.className = "tile"; t.innerHTML = '<div class="v"></div><div class="l"></div>'; t.querySelector(".v").textContent = v; t.querySelector(".l").textContent = l; document.getElementById("tiles").appendChild(t); });

  const legend = (id, items) => {
    const el = document.getElementById(id); el.replaceChildren();
    items.forEach(([cls, col, text]) => { const s = document.createElement("span"); const i = document.createElement("i"); i.className = cls; if (col) i.style.background = col; s.append(i, text); el.appendChild(s); });
  };
  const axisText = (g, scale, ticks, fmt, horizontal, pos) => {
    g.selectAll("text").data(ticks).join("text")
      .attr(horizontal ? "x" : "y", d => scale(d)).attr(horizontal ? "y" : "x", pos)
      .attr("text-anchor", horizontal ? "middle" : "end").attr("dy", horizontal ? 0 : "0.32em").text(fmt);
  };

  // --- scatter: forecast margin vs actual
  function scatter() {
    const el = document.getElementById("scatter");
    legend("sc-legend", [["dot", P.css("--s1"), "Senate"], ["dot", P.css("--s2"), "Governor"], ["ring", null, "winner called wrong"], ["line", P.css("--ink-2"), "forecast = result"]]);
    const rows = D.races.filter(r => r.model && r.actual !== null);
    const W = Math.max(el.clientWidth, 300), H = Math.min(520, Math.max(320, W * 0.7)), m = { t: 12, r: 16, b: 40, l: 48 };
    const ext = 50;
    const x = d3.scaleLinear([-ext, ext], [m.l, W - m.r]).clamp(true), y = d3.scaleLinear([-ext, ext], [H - m.b, m.t]).clamp(true);
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", "Forecast margin against actual margin");
    const ticks = [-40, -20, 0, 20, 40];
    const g = svg.append("g").attr("class", "grid");
    g.selectAll(".v").data(ticks).join("line").attr("x1", d => x(d)).attr("x2", d => x(d)).attr("y1", m.t).attr("y2", H - m.b);
    g.selectAll(".h").data(ticks).join("line").attr("y1", d => y(d)).attr("y2", d => y(d)).attr("x1", m.l).attr("x2", W - m.r);
    axisText(svg.append("g"), x, ticks, d => P.marginTxt(d).replace(".0", ""), true, H - m.b + 18);
    axisText(svg.append("g"), y, ticks, d => P.marginTxt(d).replace(".0", ""), false, m.l - 6);
    svg.append("text").attr("x", (m.l + W - m.r) / 2).attr("y", H - 4).attr("text-anchor", "middle").text("Forecast margin");
    svg.append("text").attr("transform", `translate(12,${(m.t + H - m.b) / 2}) rotate(-90)`).attr("text-anchor", "middle").text("Actual margin");
    svg.append("line").attr("class", "ref").attr("x1", x(-ext)).attr("y1", y(-ext)).attr("x2", x(ext)).attr("y2", y(ext));
    svg.append("line").attr("stroke", P.css("--axis")).attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", H - m.b);
    svg.append("line").attr("stroke", P.css("--axis")).attr("y1", y(0)).attr("y2", y(0)).attr("x1", m.l).attr("x2", W - m.r);
    const dots = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", r => `translate(${x(r.model.m)},${y(r.actual)})`);
    dots.append("circle").attr("r", 5).attr("fill", r => P.css(OFFICE[r.office][1])).attr("stroke", P.css("--surface")).attr("stroke-width", 2);
    dots.filter(r => misses.has(r.race)).append("circle").attr("r", 9).attr("fill", "none").attr("stroke", P.css("--ink")).attr("stroke-width", 1.5);
    // labels for the misses: stacked in a column to the left of the cluster, each with a leader line
    const lab = rows.filter(r => misses.has(r.race)).map(r => ({ r, x: x(r.model.m), y: y(r.actual) })).sort((a, b) => a.y - b.y);
    const gap = 15, colX = Math.max(m.l + 40, d3.min(lab, l => l.x) - 110);
    let prev = -Infinity;
    lab.forEach(l => { l.ly = Math.max(l.y - (lab.length - 1) * gap / 2, prev + gap); prev = l.ly; });
    const shift = d3.mean(lab, l => l.y) - d3.mean(lab, l => l.ly);
    lab.forEach(l => { l.ly += shift; });
    const lg = svg.append("g");
    lg.selectAll("line").data(lab).join("line").attr("x1", colX + 4).attr("y1", l => l.ly).attr("x2", l => l.x - 9).attr("y2", l => l.y)
      .attr("stroke", P.css("--axis")).attr("stroke-width", 1);
    lg.selectAll("text").data(lab).join("text").attr("x", colX).attr("y", l => l.ly).attr("dy", "0.32em").attr("text-anchor", "end")
      .attr("class", "label-strong").text(l => l.r.race);
    dots.append("circle").attr("r", 12).attr("fill", "transparent").attr("tabindex", 0)
      .attr("aria-label", r => `${name(r.race)}: model forecast ${P.marginTxt(r.model.m)}, result ${P.marginTxt(r.actual)}` + (misses.has(r.race) ? ". The model favored the other side." : ""))
      .on("pointermove focus", (ev, r) => P.showTip(ev, name(r.race), [
        { label: "Model forecast", value: `${P.marginTxt(r.model.m)} (${P.chance(r.model.p * 100)} D)`, color: P.css(OFFICE[r.office][1]) },
        { label: "Result", value: P.marginTxt(r.actual) },
        { label: "Cook rating", value: r.Cook ? r.Cook.rating : "—" },
        { label: "Silver Bulletin rating", value: r.Silver ? r.Silver.rating : "—" }],
        misses.has(r.race) ? "The model favored the other side." : null))
      .on("pointerleave blur", P.hideTip);
  }

  // --- calibration
  function calib() {
    const el = document.getElementById("calib");
    const bins = M.calibration;
    const W = Math.max(el.clientWidth, 300), H = 300, m = { t: 12, r: 16, b: 40, l: 48 };
    const x = d3.scaleLinear([0, 1], [m.l, W - m.r]), y = d3.scaleLinear([0, 1], [H - m.b, m.t]);
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", "Calibration of the model");
    const t = [0, .25, .5, .75, 1];
    const g = svg.append("g").attr("class", "grid");
    g.selectAll(".h").data(t).join("line").attr("y1", d => y(d)).attr("y2", d => y(d)).attr("x1", m.l).attr("x2", W - m.r);
    axisText(svg.append("g"), x, t, d => Math.round(d * 100) + "%", true, H - m.b + 18);
    axisText(svg.append("g"), y, t, d => Math.round(d * 100) + "%", false, m.l - 6);
    svg.append("text").attr("x", (m.l + W - m.r) / 2).attr("y", H - 4).attr("text-anchor", "middle").text("Forecast chance (bin average)");
    svg.append("text").attr("transform", `translate(12,${(m.t + H - m.b) / 2}) rotate(-90)`).attr("text-anchor", "middle").text("How often it happened");
    svg.append("line").attr("class", "ref").attr("x1", x(0)).attr("y1", y(0)).attr("x2", x(1)).attr("y2", y(1));
    const d = svg.append("g").selectAll("g").data(bins).join("g").attr("transform", b => `translate(${x(b.forecast)},${y(b.observed)})`);
    d.append("circle").attr("r", b => 4 + Math.sqrt(b.n) * 1.6).attr("fill", P.css("--s1")).attr("fill-opacity", 0.85).attr("stroke", P.css("--surface")).attr("stroke-width", 2);
    d.append("text").attr("x", b => (x(b.forecast) > W - 90 ? -1 : 1) * (8 + Math.sqrt(b.n) * 1.6)).attr("dy", b => b.observed > 0.9 ? "1.4em" : "0.32em")
      .attr("text-anchor", b => x(b.forecast) > W - 90 ? "end" : "start").text(b => `${b.n} races`);
    d.append("circle").attr("r", 16).attr("fill", "transparent").attr("tabindex", 0)
      .attr("aria-label", b => `Forecast ${b.bin}: ${b.n} races, average forecast ${Math.round(b.forecast * 100)}%, happened ${Math.round(b.observed * 100)}%`)
      .on("pointermove focus", (ev, b) => P.showTip(ev, `Forecast ${b.bin}`, [{ label: "Average forecast", value: Math.round(b.forecast * 100) + "%" }, { label: "Happened", value: Math.round(b.observed * 100) + "%" }, { label: "Races", value: String(b.n) }]))
      .on("pointerleave blur", P.hideTip);
    if (!el.parentElement.querySelector("details")) P.tableView(el.parentElement, ["Forecast bin", "Races", "Average forecast", "Happened"], bins.map(b => [b.bin, b.n, Math.round(b.forecast * 100) + "%", Math.round(b.observed * 100) + "%"]));
  }

  // --- score table
  function scores() {
    const order = [["model", "The desk's model (polls + ratings)"], ["Silver", "Silver Bulletin ratings"], ["Sabato", "Sabato's Crystal Ball ratings"],
      ["ratings", "Consensus of up to 12 raters"], ["Cook", "Cook Political Report ratings"], ["baseline", "6 PM field: 2024 margins (Senate only)"], ["polls", "Polling average alone (14 polled races)"]];
    const t = document.createElement("table"); t.className = "data";
    t.innerHTML = "<thead><tr><th>Forecast</th><th>Races</th><th>Brier</th><th>Log loss</th><th>Winners right</th><th>Average miss</th><th>Bias</th></tr></thead>";
    const tb = document.createElement("tbody");
    order.forEach(([k, label]) => {
      const s = S[k]; if (!s) return;
      const tr = document.createElement("tr"); if (k === "baseline" || k === "polls") tr.className = "dim";
      [label, s.n, s.brier !== undefined ? s.brier.toFixed(3) : "—", s.log_loss !== undefined ? s.log_loss.toFixed(3) : "—",
       Math.round(s.accuracy * 100) + "%", s.margin_mae.toFixed(1), P.signed(s.margin_bias)].forEach(v => { const td = document.createElement("td"); td.textContent = v; tr.appendChild(td); });
      tb.appendChild(tr);
    });
    t.appendChild(tb); document.getElementById("scores").replaceChildren(t);
    const pv = D.polls_vs_model_on_polled;
    document.getElementById("polled-note").textContent =
      `On the 14 Senate races that had polls, the polling average alone (Brier ${pv.polls.brier.toFixed(3)}) beat both the blended model (${pv.model.brier.toFixed(3)}) and the ratings alone (${pv.ratings.brier.toFixed(3)}). In a wave year, the raters' milder assumptions pulled the blend the wrong way.`;
  }

  // --- Senate seats histogram
  function seatsChart() {
    const el = document.getElementById("seats");
    const f = seats.forecast;
    document.getElementById("senate-dek").textContent =
      `Seats held by Democrats and the independents who caucus with them after the election. The model gave them a ${Math.round(f.p_majority * 100)}% chance of a majority and expected ${f.mean_seats.toFixed(1)} seats. They won ${seats.actual}: the forecast's direction was right, and the result was out in its tail.`;
    const data = Object.entries(f.seats).map(([k, v]) => ({ s: +k, p: v })).filter(d => d.s >= 44 && d.s <= 62);
    const W = Math.max(el.clientWidth, 300), H = 240, m = { t: 22, r: 16, b: 34, l: 40 };
    const x = d3.scaleBand(data.map(d => d.s), [m.l, W - m.r]).padding(0.12);
    const y = d3.scaleLinear([0, d3.max(data, d => d.p) * 1.1], [H - m.b, m.t]);
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", "Forecast distribution of Senate seats");
    const yt = y.ticks(3);
    svg.append("g").attr("class", "grid").selectAll("line").data(yt).join("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", d => y(d)).attr("y2", d => y(d));
    axisText(svg.append("g"), y, yt, d => Math.round(d * 100) + "%", false, m.l - 6);
    const bw = Math.min(24, x.bandwidth());
    svg.append("g").selectAll("path").data(data).join("path")
      .attr("d", d => { const x0 = x(d.s) + (x.bandwidth() - bw) / 2, y0 = y(d.p), h = H - m.b - y0, r = Math.min(4, h); return `M${x0},${H - m.b}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + bw - r}Q${x0 + bw},${y0} ${x0 + bw},${y0 + r}V${H - m.b}Z`; })
      .attr("fill", d => d.s >= 51 ? P.css("--s1") : P.css("--other")).attr("tabindex", 0)
      .attr("aria-label", d => `${d.s} Democratic seats: ${(d.p * 100).toFixed(1)}% forecast chance` + (d.s === seats.actual ? ". What happened." : ""))
      .on("pointermove focus", (ev, d) => P.showTip(ev, `${d.s} seats`, [{ label: "Forecast chance", value: (d.p * 100).toFixed(1) + "%" }], d.s === seats.actual ? "What happened" : null))
      .on("pointerleave blur", P.hideTip);
    svg.append("g").selectAll("text").data(data.filter(d => d.s % 2 === 0)).join("text").attr("x", d => x(d.s) + x.bandwidth() / 2).attr("y", H - m.b + 16).attr("text-anchor", "middle").text(d => d.s);
    const ax = x(seats.actual) + x.bandwidth() / 2;
    svg.append("line").attr("class", "ref").attr("x1", ax).attr("x2", ax).attr("y1", m.t - 4).attr("y2", H - m.b);
    svg.append("text").attr("x", ax + 6).attr("y", m.t + 6).attr("class", "label-strong").text(`Result: ${seats.actual}`);
    const mx = m.l + (W - m.l - m.r) * ((f.mean_seats - 44 + 0.5) / data.length);
    svg.append("text").attr("x", mx).attr("y", m.t - 8).attr("text-anchor", "middle").text(`Expected: ${f.mean_seats.toFixed(1)}`);
    svg.append("text").attr("x", W - m.r).attr("y", H - 2).attr("text-anchor", "end").text("Blue: majority (51+)");
  }

  // --- calls: margin vs lead
  function callsChart() {
    const el = document.getElementById("calls");
    const rows = calls.rows.filter(r => r.lead_vs_nyt_min !== null && r.margin !== null);
    const wrongSet = new Set(calls.wrong.map(w => w.race));
    legend("calls-legend", [["dot", P.css("--s1"), "statewide race"], ["dot", P.css("--s3"), "House race"]].concat(rows.some(r => wrongSet.has(r.race)) ? [["ring", null, "wrong call, retracted"]] : []));
    const W = Math.max(el.clientWidth, 300), H = 320, m = { t: 12, r: 24, b: 40, l: 56 };
    const x = d3.scaleLinear([0, 50], [m.l, W - m.r]).clamp(true);
    const y = d3.scaleSymlog().constant(10).domain([0, 2400]).range([H - m.b, m.t]).clamp(true);
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", "Minutes ahead of NYT by final margin");
    const yt = [0, 10, 60, 240, 1440];
    svg.append("g").attr("class", "grid").selectAll("line").data(yt).join("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", d => y(d)).attr("y2", d => y(d));
    axisText(svg.append("g"), y, yt, d => d === 0 ? "0" : d < 60 ? d + " min" : d < 1440 ? d / 60 + " hr" : "1 day", false, m.l - 6);
    const xt = [0, 10, 20, 30, 40, 50];
    axisText(svg.append("g"), x, xt, d => d + (d === 50 ? "+" : ""), true, H - m.b + 18);
    svg.append("text").attr("x", (m.l + W - m.r) / 2).attr("y", H - 4).attr("text-anchor", "middle").text("Final margin, points (either party)");
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", r => `translate(${x(Math.abs(r.margin))},${y(Math.max(0, r.lead_vs_nyt_min))})`);
    const statewide = r => /-(SEN|GOV)$/.test(r.race);
    g.append("circle").attr("r", 5).attr("fill", r => P.css(statewide(r) ? "--s1" : "--s3")).attr("stroke", P.css("--surface")).attr("stroke-width", 2);
    g.filter(r => wrongSet.has(r.race)).append("circle").attr("r", 9).attr("fill", "none").attr("stroke", P.css("--ink")).attr("stroke-width", 1.5);
    g.filter(r => wrongSet.has(r.race)).append("text").attr("x", 12).attr("dy", "0.32em").attr("class", "label-strong").text(r => r.race);
    g.append("circle").attr("r", 12).attr("fill", "transparent").attr("tabindex", 0)
      .attr("aria-label", r => `${r.race}: desk called ${r.party} at ${r.time_et}, ${Math.round(r.lead_vs_nyt_min)} minutes ahead of NYT; final margin ${P.marginTxt(r.margin)}`)
      .on("pointermove focus", (ev, r) => P.showTip(ev, r.race, [
        { label: "Desk called", value: `${r.party} at ${r.time_et}` },
        { label: "Ahead of NYT by", value: r.lead_vs_nyt_min >= 60 ? (r.lead_vs_nyt_min / 60).toFixed(1) + " hr" : Math.round(r.lead_vs_nyt_min) + " min" },
        { label: "Final margin", value: P.marginTxt(r.margin) }], r.correct === false ? "Wrong, and retracted that night." : null))
      .on("pointerleave blur", P.hideTip);
    const close = rows.filter(r => Math.abs(r.margin) < 5).map(r => r.lead_vs_nyt_min).sort(d3.ascending);
    const safe = rows.filter(r => Math.abs(r.margin) >= 20).map(r => r.lead_vs_nyt_min).sort(d3.ascending);
    document.getElementById("calls-note").textContent =
      `${calls.desk_calls} races were called by the desk itself, by majority vote or an admin override. Median lead over NYT: ${Math.round(d3.median(safe))} minutes in races decided by 20+ points (${safe.length} races), ` +
      `${(d3.median(close) / 60).toFixed(1)} hours in races decided by under 5 (${close.length}). Outlet times are when the bot read the call from NYT's feed, so they usually trail NYT's own call by a few minutes (in one lopsided race, by over an hour); ` +
      `that is why lopsided races show a small "lead." Decision Desk HQ's calls were typed in by hand, so they are left out of the timing.`;
  }

  function wrongTable() {
    const t = document.createElement("table"); t.className = "data";
    t.innerHTML = "<thead><tr><th>Wrong call</th><th>Desk called</th><th>When (ET)</th><th>Result</th><th class='l'>What happened</th></tr></thead>";
    const tb = document.createElement("tbody");
    calls.wrong.forEach(w => {
      const tr = document.createElement("tr");
      [w.race, w.party, w.time_et, P.marginTxt(w.margin), "Retracted the same night"].forEach((v, i) => { const td = document.createElement("td"); td.textContent = v; if (i === 4) td.className = "l"; tr.appendChild(td); });
      tb.appendChild(tr);
    });
    t.appendChild(tb); document.getElementById("wrong").replaceChildren(t);
  }

  const CHIP = { Solid: "s", Likely: "l", Lean: "t", Tilt: "t" };
  function chip(rating) {
    const sp = document.createElement("span");
    if (!rating) { sp.textContent = "—"; return sp; }
    const m = /^(Solid|Likely|Lean|Tilt)\s+([DRI])/.exec(rating);
    sp.className = "chip " + (m ? CHIP[m[1]] + (m[2] === "R" ? "r" : "d") : "tu");
    sp.textContent = rating.replace(" (flip)", "") + (/\(flip\)/.test(rating) ? " · flip" : "");
    return sp;
  }
  let raceFilter = "all";
  function racesTable() {
    const t = document.createElement("table"); t.className = "data";
    t.innerHTML = "<thead><tr><th>Race</th><th>Forecast chance (non-R)</th><th>Forecast margin</th><th>Result</th><th>Miss</th><th class='l'>Cook</th><th class='l'>Silver Bulletin</th></tr></thead>";
    const tb = document.createElement("tbody");
    D.races.forEach(r => {
      const tr = document.createElement("tr");
      tr.dataset.office = r.office; tr.dataset.miss = misses.has(r.race) ? "1" : "0"; tr.dataset.name = name(r.race).toLowerCase() + " " + r.race.toLowerCase();
      const cells = [name(r.race), r.model ? P.chance(r.model.p * 100) : "—", r.model ? P.marginTxt(r.model.m) : "—", P.marginTxt(r.actual),
        r.model ? P.signed(r.actual - r.model.m) : "—"];
      cells.forEach((v, i) => {
        const td = document.createElement("td"); td.textContent = v;
        if (i === 0 && misses.has(r.race)) td.className = "miss";
        if (i === 2 && r.model) td.dataset.sort = r.model.m;
        if (i === 3) td.dataset.sort = r.actual;
        tr.appendChild(td);
      });
      ["Cook", "Silver"].forEach(k => { const td = document.createElement("td"); td.className = "l"; td.dataset.sort = r[k] ? r[k].p : ""; td.appendChild(chip(r[k] && r[k].rating)); tr.appendChild(td); });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    document.getElementById("races").replaceChildren(P.sortable(t));
    const apply = () => {
      const q = document.getElementById("race-search").value.trim().toLowerCase();
      Array.from(tb.rows).forEach(tr => {
        const ok = (raceFilter === "all" || (raceFilter === "miss" ? tr.dataset.miss === "1" : tr.dataset.office === raceFilter)) && (!q || tr.dataset.name.includes(q));
        tr.hidden = !ok;
      });
    };
    document.getElementById("race-search").addEventListener("input", apply);
    P.segmented(document.getElementById("race-filter"), [["all", "All 71"], ["SEN", "Senate"], ["GOV", "Governor"], ["miss", "Forecast missed"]], "all",
      k => { raceFilter = k; apply(); }, "Filter races");
    document.getElementById("source").textContent = `Results: ${D.results_source}. Ratings: final ratings from up to 12 raters (8 rated every race; 4 rated the Senate only) as listed on Wikipedia's 2026 pages. Margins are the leading Democrat, or an independent who outpolled every Democrat, minus the leading Republican; ranked-choice races use the final round.`;
  }

  // --- the Senate snake, 538 style
  function snake() {
    const el = document.getElementById("snake-chart");
    const sen = D.races.filter(r => r.office === "SEN" && r.model).sort((a, b) => b.model.m - a.model.m);
    const need = 51 - (seats.held_not_up || 34);
    const W = Math.max(el.clientWidth, 300), n = sen.length, gap = 2;
    const bw = Math.max(8, (W - gap * (n - 1)) / n), H = 96, top = 30, bh = 34;
    const red = P.css("--s8"), blue = P.css("--s1"), mid = P.css("--mid");
    const col = p => p >= 0.5 ? d3.interpolateRgb(mid, blue)(Math.min(1, (p - 0.5) * 2.2)) : d3.interpolateRgb(mid, red)(Math.min(1, (0.5 - p) * 2.2));
    legend2([["box", blue, "forecast favored the non-Republican"], ["box", red, "forecast favored the Republican"], ["dot", P.css("--ink"), "actual winner (above)"], ["ring", null, "forecast missed"]]);
    const svg = d3.select(el).html("").append("svg").attr("width", n * bw + (n - 1) * gap).attr("height", H).attr("role", "img")
      .attr("aria-label", "Senate races ordered by forecast margin, with actual winners");
    const g = svg.selectAll("g").data(sen).join("g").attr("transform", (d, i) => `translate(${i * (bw + gap)},0)`).attr("tabindex", 0)
      .attr("aria-label", d => `${name(d.race)}: ${P.chance(d.model.p * 100)} Democratic in the forecast; won by the ${d.winner === "R" ? "Republican" : d.winner === "I" ? "independent" : "Democrat"}` + (misses.has(d.race) ? ". A miss." : ""));
    g.append("rect").attr("y", top).attr("width", bw).attr("height", bh).attr("fill", d => col(d.model.p))
      .attr("stroke", d => misses.has(d.race) ? P.css("--ink") : "none").attr("stroke-width", 2);
    g.append("circle").attr("cx", bw / 2).attr("cy", top - 9).attr("r", Math.min(5, bw / 2 - 1))
      .attr("fill", d => d.winner === "R" ? red : d.winner === "I" ? P.css("--s3") : blue);
    if (bw >= 22) g.append("text").attr("x", bw / 2).attr("y", top + bh + 14).attr("text-anchor", "middle").text(d => d.race.slice(0, 2));
    const tipX = need * (bw + gap) - gap / 2;
    svg.append("line").attr("x1", tipX).attr("x2", tipX).attr("y1", 6).attr("y2", top + bh + 4).attr("stroke", P.css("--ink")).attr("stroke-width", 1.5).attr("stroke-dasharray", "3 2");
    svg.append("text").attr("x", tipX + 4).attr("y", 10).attr("class", "label-strong").text(`tipping point: seat ${need} of this class`);
    g.on("pointermove focus", (ev, d) => P.showTip(ev, name(d.race), [
      { label: "Forecast chance (non-R)", value: P.chance(d.model.p * 100) },
      { label: "Forecast margin", value: P.marginTxt(d.model.m) },
      { label: "Result", value: P.marginTxt(d.actual) },
      { label: "Cook", value: d.Cook ? d.Cook.rating : "—" }], misses.has(d.race) ? "The forecast got this winner wrong." : "")).on("pointerleave blur", P.hideTip);
  }
  function legend2(items) {
    const el = document.getElementById("snake-legend"); el.replaceChildren();
    items.forEach(([cls, c, text]) => { const s = document.createElement("span"); const i = document.createElement("i"); i.className = cls === "box" ? "" : cls; if (c) i.style.background = c; s.append(i, text); el.appendChild(s); });
  }

  // --- the Senate as 100 seats in a hemicycle
  function hemicycle() {
    const el = document.getElementById("hemicycle");
    const sen = D.races.filter(r => r.office === "SEN");
    const heldD = seats.held_not_up || 34, heldR = 100 - sen.length - heldD;
    const wonD = sen.filter(r => r.winner !== "R").sort((a, b) => b.actual - a.actual);
    const wonR = sen.filter(r => r.winner === "R").sort((a, b) => b.actual - a.actual);
    const list = [].concat(Array.from({ length: heldD }, () => ({ side: "D", held: true })), wonD.map(r => ({ side: "D", r })),
      wonR.map(r => ({ side: "R", r })), Array.from({ length: heldR }, () => ({ side: "R", held: true })));
    const W = Math.min(el.clientWidth, 640), H = W * 0.56, cx = W / 2, cy = H - 10;
    const R1 = W * 0.47, R0 = W * 0.2, rows = 6;
    const radii = d3.range(rows).map(i => R0 + (R1 - R0) * i / (rows - 1));
    const tot = d3.sum(radii);
    const per = radii.map(r => Math.round(100 * r / tot)); per[rows - 1] += 100 - d3.sum(per);
    const pts = [];
    radii.forEach((r, i) => { for (let j = 0; j < per[i]; j++) { const a = Math.PI * (1 - j / (per[i] - 1)); pts.push({ a, x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) }); } });
    pts.sort((p, q) => q.a - p.a);
    const sr = Math.min(11, (R1 - R0) / (rows - 1) * 0.42);
    const blue = P.css("--s1"), red = P.css("--s8");
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
      .attr("aria-label", `The Senate after 2026: ${heldD + wonD.length} Democrats and independents who caucus with them, ${heldR + wonR.length} Republicans`);
    svg.selectAll("circle").data(list).join("circle")
      .attr("cx", (d, i) => pts[i].x).attr("cy", (d, i) => pts[i].y).attr("r", sr)
      .attr("fill", d => d.side === "D" ? blue : red).attr("opacity", d => d.held ? 0.32 : 1)
      .attr("stroke", d => d.r && misses.has(d.r.race) ? P.css("--ink") : "none").attr("stroke-width", 2.5)
      .attr("tabindex", d => d.r ? 0 : null)
      .attr("aria-label", d => d.r ? `${name(d.r.race)}: result ${P.marginTxt(d.r.actual)}` + (misses.has(d.r.race) ? ". The forecast got this winner wrong." : "") : null)
      .on("pointermove focus", (ev, d) => d.r ?P.showTip(ev, name(d.r.race), [
        { label: "Result", value: P.marginTxt(d.r.actual) },
        { label: "Forecast chance (non-R)", value: d.r.model ? P.chance(d.r.model.p * 100) : "—" }], misses.has(d.r.race) ? "The forecast got this winner wrong." : "")
        : P.showTip(ev, d.side === "D" ? "Democratic seat, not up in 2026" : "Republican seat, not up in 2026", []))
      .on("pointerleave blur", P.hideTip);
    svg.append("text").attr("x", cx).attr("y", cy - 26).attr("text-anchor", "middle").attr("class", "label-strong")
      .style("font-size", "34px").style("font-weight", 800).style("fill", P.css("--ink")).text(`${heldD + wonD.length}–${heldR + wonR.length}`);
    svg.append("text").attr("x", cx).attr("y", cy - 6).attr("text-anchor", "middle").text("Democrats and allies – Republicans");
    const lg = document.getElementById("chamber-legend"); lg.replaceChildren();
    [["dot", blue, `Won by Democrats or an allied independent (${wonD.length})`], ["dot", red, `Won by Republicans (${wonR.length})`], ["ring", null, "Forecast missed"]]
      .forEach(([c, col, t]) => { const s = document.createElement("span"); const i = document.createElement("i"); i.className = c; if (col) i.style.background = col; s.append(i, t); lg.appendChild(s); });
  }

  // --- replay election night
  let GEO = null;
  try { GEO = await P.data("us_states.geojson"); } catch (e) { GEO = null; }
  const toMin = t => { const m = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(t); if (!m) return null; let h = +m[1] % 12 + (m[3] === "PM" ? 12 : 0); if (h < 12) h += 24; return (h - 18) * 60 + +m[2]; };
  const fmtMin = v => { const h = 18 + Math.floor(v / 60), mm = String(Math.round(v % 60)).padStart(2, "0"); const hh = h % 12 || 12; return `${hh}:${mm} ${h % 24 < 12 ? "AM" : "PM"} ET`; };
  const CALLS = calls.rows.map(r => ({ ...r, t: toMin(r.time_et) })).filter(r => r.t !== null).sort((a, b) => a.t - b.t);
  const rp = { t: 0, office: "SEN", playing: false };
  const tMin = 0, tMax = Math.max(...CALLS.map(c => c.t)) + 5;
  const slider = document.getElementById("rp-slider");
  slider.min = tMin; slider.max = tMax; slider.step = 1; slider.value = tMin;
  slider.addEventListener("input", () => { rp.t = +slider.value; replayDraw(); });
  P.segmented(document.getElementById("rp-office"), [["SEN", "Senate"], ["GOV", "Governor"]], "SEN", k => { rp.office = k; replayDraw(); }, "Races on the map");
  document.getElementById("rp-play").addEventListener("click", () => {
    rp.playing = !rp.playing; document.getElementById("rp-play").textContent = rp.playing ? "Pause" : "Play";
    if (rp.t >= tMax) rp.t = tMin;
    let last = performance.now();
    const tick = now => {
      if (!rp.playing) return;
      rp.t = Math.min(tMax, rp.t + (now - last) / 1000 * 18); last = now;   // 18 minutes of the night per second
      slider.value = rp.t; replayDraw();
      if (rp.t >= tMax) { rp.playing = false; document.getElementById("rp-play").textContent = "Play again"; return; }
      requestAnimationFrame(tick);
    };
    if (rp.playing) requestAnimationFrame(tick);
  });
  function replayDraw() {
    document.getElementById("rp-time").textContent = fmtMin(rp.t);
    slider.setAttribute("aria-valuetext", fmtMin(rp.t));
    const done = CALLS.filter(c => c.t <= rp.t);
    const el = document.getElementById("rp-map");
    if (GEO && !el.dataset.ready) {
      const feats = GEO.features.map(f => { const g = JSON.parse(JSON.stringify(f)); g.geometry.coordinates.forEach(p => { if (d3.geoArea({ type: "Polygon", coordinates: p }) > 2 * Math.PI) p.forEach(r => r.reverse()); }); return g; });
      el._feats = feats; el.dataset.ready = "1";
    }
    if (GEO) {
      const W = Math.max(el.clientWidth, 300), H = W * 0.62;
      const proj = d3.geoAlbersUsa().fitSize([W, H], { type: "FeatureCollection", features: el._feats });
      const path = d3.geoPath(proj);
      const byState = {};
      done.filter(c => c.race.endsWith("-" + rp.office)).forEach(c => { byState[c.race.slice(0, 2)] = c; });
      const contested = new Set(D.races.filter(r => r.office === rp.office).map(r => r.race.slice(0, 2)));
      const col = c => c.party === "R" ? P.css("--s8") : c.party === "I" ? P.css("--s3") : P.css("--s1");
      const svg = d3.select(el).selectAll("svg").data([0]).join("svg").attr("width", W).attr("height", H).attr("role", "img")
        .attr("aria-label", `Map of ${rp.office === "SEN" ? "Senate" : "governor"} races the desk had called by ${fmtMin(rp.t)}`);
      svg.selectAll("path").data(el._feats, f => f.properties.state).join("path").attr("d", path)
        .attr("fill", f => { const c = byState[f.properties.state]; return c ? col(c) : contested.has(f.properties.state) ? P.css("--axis") : P.css("--mid"); })
        .attr("stroke", f => { const c = byState[f.properties.state]; return c && !c.correct ? P.css("--ink") : P.css("--page"); })
        .attr("stroke-width", f => { const c = byState[f.properties.state]; return c && !c.correct ? 2.5 : 0.8; });
    }
    const tk = document.getElementById("rp-ticker"); tk.replaceChildren();
    done.slice(-14).reverse().forEach(c => {
      const li = document.createElement("li");
      const t = document.createElement("span"); t.className = "t"; t.textContent = c.time_et;
      const w = document.createElement("span");
      const party = c.party === "R" ? "Republican" : c.party === "I" ? "independent" : "Democrat";
      w.textContent = `${name(c.race)} called for the ${party}`;
      if (c.correct === false) { const b = document.createElement("span"); b.className = "bad"; b.textContent = " · wrong, later retracted"; w.appendChild(b); }
      else if (c.retracted) { const b = document.createElement("span"); b.textContent = " · retracted, then right"; w.appendChild(b); }
      li.append(t, w); tk.appendChild(li);
    });
    const wrong = done.filter(c => c.correct === false).length, ahead = done.filter(c => c.lead_vs_nyt_min !== null && c.lead_vs_nyt_min > 0).length;
    document.getElementById("rp-caption").textContent = done.length
      ? `By ${fmtMin(rp.t)}, the desk had called ${done.length} race${done.length > 1 ? "s" : ""}` + (ahead ? `, ${ahead} of them before the New York Times feed did` : "") + (wrong ? `. ${wrong} of those calls ${wrong > 1 ? "were" : "was"} wrong.` : ", none of them wrong so far.")
      : "The first polls close at 6 PM ET, in parts of Indiana and Kentucky. Press play.";
  }
  replayDraw();

  const SRC = [{ label: "Decision Desk forecast (backtest, finished Nov. 17)", url: "methods.html" }, { label: D.results_source }];
  [["scatter", "Forecast vs. result"], ["calib", ""], ["scores", ""], ["seats", ""], ["calls", ""]].forEach(([id]) => {
    const host = document.getElementById(id); if (!host) return;
    const panel = host.closest(".panel"); const wrap = document.createElement("div"); panel.after(wrap);
    P.chartFoot(wrap, { sources: SRC });
  });
  P.chartFoot(document.getElementById("snake"), { id: "snake", sources: SRC.concat([{ label: "Cook Political Report final ratings" }]),
    csv: () => [["race", "forecast_p_nonR", "forecast_margin", "actual_margin", "winner"]].concat(D.races.filter(r => r.office === "SEN" && r.model).map(r => [r.race, r.model.p, r.model.m, r.actual, r.winner])) });
  P.chartFoot(document.getElementById("every-race"), { id: "every-race", sources: SRC.concat([{ label: "Cook Political Report and Silver Bulletin final ratings via Wikipedia" }]),
    csv: () => [["race", "forecast_p_nonR", "forecast_margin", "actual_margin", "cook", "silver_bulletin"]].concat(D.races.map(r => [r.race, r.model ? r.model.p : "", r.model ? r.model.m : "", r.actual, r.Cook ? r.Cook.rating : "", r.Silver ? r.Silver.rating : ""])) });

  scores(); wrongTable(); racesTable();
  P.responsive(() => { scatter(); calib(); seatsChart(); callsChart(); snake(); hemicycle(); const m = document.getElementById("rp-map"); if (m) { m.innerHTML = ""; replayDraw(); } });
})();
