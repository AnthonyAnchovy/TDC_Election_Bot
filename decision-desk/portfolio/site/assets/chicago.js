// Chicago 2027 mayoral forecast page.
(async function () {
  "use strict";
  // colour follows the candidate, never the rank: seven fixed slots, everyone else grey
  const SLOT = { GIANNOULIAS: "--s1", MENDOZA: "--s2", JOHNSON: "--s3", WILSON: "--s4", PAPPAS: "--s5", QUIGLEY: "--s6", KELLY: "--s7" };
  const color = k => P.css(SLOT[k] || "--other");
  let F, field, geo, timeline, SIMD, POLLS, PLACES;
  try {
    [F, field, geo, timeline, SIMD, POLLS, PLACES] = await Promise.all([P.data("chicago_forecast.json"), P.data("chicago_field.json"),
      P.data("chicago_wards.geojson"), P.data("chicago_timeline.json"), P.data("chicago_sim.json"), P.data("chicago_polls.json"), P.data("chicago_places.json")]);
  } catch (e) { P.fail(document.querySelector("main"), e); return; }
  const C = F.candidates;
  const byKey = Object.fromEntries(C.map(c => [c.key, c]));
  const fieldBy = Object.fromEntries(field.candidates.map(c => [c.key, c]));
  const lead = C[0];
  const fmtDate = s => new Date(s + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  // --- header text
  document.getElementById("dek").textContent =
    `${lead.name} is the favorite, winning ${P.chance(lead.p_win)} of simulations. A runoff is likely (${P.chance(F.p_runoff)}), ` +
    `and the field is still uncertain: only one public poll, taken five months before the vote, with a third of voters undecided.`;
  const st = document.getElementById("status");
  if (F.certified) st.remove();
  else {
    const pending = field.candidates.filter(c => c.objection === "pending").map(c => c.short);
    st.innerHTML = "<strong>The ballot isn't final.</strong> ";
    st.append(`The Board of Election Commissioners certifies it on ${fmtDate(field.certification_date)}. Objections are pending against ${pending.length} candidates, ` +
      `including Mayor Johnson, whose petition signatures were challenged. The model drops candidates from simulations at stated odds rather than guessing who survives.`);
  }

  const in100 = v => v >= 99.5 ? ">99 in 100" : v > 0 && v < 0.5 ? "<1 in 100" : Math.round(v) + " in 100";
  const johnson = byKey.JOHNSON;
  const SRC_MODEL = { label: "Anthony Oliveira's Chicago forecast", url: "methods.html" };
  const SRC_POLL = { label: "Mansueto Institute / NORC poll, Sept. 13–23, 2026", url: "https://en.wikipedia.org/wiki/2027_Chicago_mayoral_election" };

  // --- update banner, Silver Bulletin style: the date and what the simulations did
  const banner = document.getElementById("banner");
  const wins = Math.round(lead.p_win / 100 * F.n_sims), runs = Math.round(F.p_runoff / 100 * F.n_sims);
  const bits = [["Updated", fmtDate(F.as_of)], ["Simulations", F.n_sims.toLocaleString()],
    [lead.short + " wins", wins.toLocaleString()], ["Go to a runoff", runs.toLocaleString()]];
  const live = document.createElement("span"); live.className = "live"; live.setAttribute("aria-hidden", "true");
  banner.appendChild(live);
  bits.forEach(([k, v]) => { const sp = document.createElement("span"); sp.append(k + ": "); const b = document.createElement("b"); b.textContent = v; sp.appendChild(b); banner.appendChild(sp); });
  const run = document.createElement("a"); run.href = "simulator.html"; run.textContent = "Run it yourself →"; run.style.marginLeft = "auto"; run.style.fontWeight = "700";
  banner.appendChild(run);

  // --- topline, 538 style: "X in 100"
  const top = document.getElementById("topline");
  C.slice(0, 4).forEach(c => {
    const d = document.createElement("div"); d.className = "who";
    const nm = document.createElement("div"); nm.className = "nm";
    const img = document.createElement("img"); img.className = "portrait"; img.src = "img/candidates/" + c.key + ".svg"; img.alt = ""; img.width = 40; img.height = 40;
    img.style.boxShadow = "0 0 0 3px " + color(c.key); nm.append(img, c.name);
    const pc = document.createElement("div"); pc.className = "pct"; pc.textContent = P.chance(c.p_win); pc.style.color = color(c.key);
    const inn = document.createElement("div"); inn.className = "in"; inn.textContent = `wins ${in100(c.p_win)} · reaches the runoff ${in100(c.p_top2)}`;
    d.append(nm, pc, inn); top.appendChild(d);
  });
  { const d = document.createElement("div"); d.className = "who";
    const nm = document.createElement("div"); nm.className = "nm"; nm.textContent = "A runoff on April 6";
    const pc = document.createElement("div"); pc.className = "pct"; pc.textContent = P.chance(F.p_runoff);
    const inn = document.createElement("div"); inn.className = "in"; inn.textContent = `nobody passes 50% in ${Math.round(F.p_runoff)} of every 100 simulations`;
    d.append(nm, pc, inn); top.appendChild(d); }
  P.chartFoot(document.getElementById("topline-foot"), { id: "topline-sec", sources: [SRC_MODEL, SRC_POLL],
    csv: () => [["candidate", "p_win", "p_top2", "p_first", "median_share"]].concat(C.map(c => [c.name, c.p_win, c.p_top2, c.p_first, c.share.median])) });

  // --- 100 simulated elections as dots, grouped by winner; each opens in the simulator
  function dots() {
    const el = document.getElementById("dots");
    if (!window.SIM) { el.textContent = ""; return; }
    const S = SIM.makeSimulator(SIMD), inp = SIM.official(SIMD);
    const K = SIMD.keys, short = i => SIMD.shorts[i];
    const sims = [];
    for (let seed = 1; seed <= 100; seed++) {
      const r = S.single(inp, seed);
      sims.push({ seed, winner: K[r.winner], r });
    }
    const order = C.map(c => c.key);
    sims.sort((a, b) => order.indexOf(a.winner) - order.indexOf(b.winner) || a.seed - b.seed);
    const counts = {}; sims.forEach(x => { counts[x.winner] = (counts[x.winner] || 0) + 1; });
    legend("dots-legend", Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => ["dot", color(k), `${byKey[k].short} ${n}`]));
    const W = Math.max(el.clientWidth, 300), cols = W < 480 ? 10 : 20, gap = W < 480 ? 6 : 8;
    const size = Math.min(30, (W - gap * (cols - 1)) / cols), rows = Math.ceil(100 / cols);
    const svg = d3.select(el).html("").append("svg").attr("width", cols * size + (cols - 1) * gap).attr("height", rows * size + (rows - 1) * gap)
      .attr("role", "img").attr("aria-label", "100 simulated elections colored by winner");
    const a = svg.selectAll("a").data(sims).join("a").attr("href", d => "simulator.html#sim-" + d.seed)
      .attr("aria-label", d => `Simulation ${d.seed}: ${byKey[d.winner].short} wins`);
    a.append("circle")
      .attr("cx", (d, i) => (i % cols) * (size + gap) + size / 2).attr("cy", (d, i) => Math.floor(i / cols) * (size + gap) + size / 2)
      .attr("r", size / 2).attr("fill", d => color(d.winner)).attr("stroke", P.css("--page")).attr("stroke-width", 1.5);
    a.on("pointermove focus", (ev, d) => {
      const r = d.r, A = r.first, B = r.second;
      const head = r.outright ? `${short(A)} wins outright` : `${short(A)} vs. ${short(B)} in the runoff`;
      const rows = [{ label: short(A) + ", Feb. 23", value: (r.city[A] * 100).toFixed(1) + "%", color: color(K[A]) },
                    { label: short(B) + ", Feb. 23", value: (r.city[B] * 100).toFixed(1) + "%", color: color(K[B]) }];
      if (!r.outright) rows.push({ label: short(r.winner) + " wins the runoff", value: ((r.winner === A ? r.runoffA : 1 - r.runoffA) * 100).toFixed(1) + "%" });
      P.showTip(ev, `Simulation ${d.seed}: ${head}`, rows, "Click to open it in the simulator.");
    }).on("pointerleave blur", P.hideTip);
  }

  // --- win table with inline bars
  function barSvg(v, col, w = 150) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg"); svg.setAttribute("width", w); svg.setAttribute("height", 14);
    const bg = document.createElementNS(ns, "rect"); bg.setAttribute("width", w); bg.setAttribute("height", 14); bg.setAttribute("rx", 3); bg.setAttribute("fill", P.css("--grid")); bg.setAttribute("opacity", "0.5");
    const r = document.createElementNS(ns, "rect"); r.setAttribute("width", Math.max(v > 0 ? 2 : 0, w * v / 100)); r.setAttribute("height", 14); r.setAttribute("rx", 3); r.setAttribute("fill", col);
    svg.append(bg, r); return svg;
  }
  function winTable() {
    const el = document.getElementById("win");
    const t = document.createElement("table"); t.className = "data";
    t.innerHTML = '<thead><tr><th>Candidate</th><th class="l">Wins</th><th class="bar-cell"></th><th class="l">Makes the runoff or wins outright</th><th class="bar-cell"></th></tr></thead>';
    const tb = document.createElement("tbody");
    C.forEach(c => {
      const tr = document.createElement("tr");
      if (!SLOT[c.key]) tr.className = "dim";
      const name = document.createElement("td");
      const sw = document.createElement("span"); sw.className = "sw"; sw.style.background = color(c.key);
      name.append(sw, c.name + (c.incumbent ? " (mayor)" : ""));
      name.title = c.role;
      const v1 = document.createElement("td"); v1.textContent = P.chance(c.p_win);
      const b1 = document.createElement("td"); b1.className = "bar-cell"; b1.appendChild(barSvg(c.p_win, color(c.key)));
      const v2 = document.createElement("td"); v2.textContent = P.chance(c.p_top2);
      const b2 = document.createElement("td"); b2.className = "bar-cell"; b2.appendChild(barSvg(c.p_top2, color(c.key)));
      tr.append(name, v1, b1, v2, b2); tb.appendChild(tr);
    });
    t.appendChild(tb); el.replaceChildren(P.sortable(t));
  }

  // --- share intervals
  const legend = (id, items) => {
    const el = document.getElementById(id); el.replaceChildren();
    items.forEach(([cls, col, text]) => { const s = document.createElement("span"); const i = document.createElement("i"); i.className = cls; if (col) i.style.background = col; s.append(i, text); el.appendChild(s); });
  };
  function shareChart() {
    const el = document.getElementById("share");
    const rows = C.slice().sort((a, b) => b.share.median - a.share.median);
    legend("share-legend", [["line", P.css("--ink-2"), "80% of simulations"], ["dot", P.css("--ink"), "median"], ["ring", null, "Sept. poll, decided voters"]]);
    const W = Math.max(el.clientWidth, 300), rowH = 26, m = { t: 20, r: 24, b: 28, l: Math.min(150, W * 0.36) };
    const H = m.t + m.b + rows.length * rowH;
    const xmax = Math.min(80, Math.ceil(d3.max(rows, d => d.share.p90) / 10) * 10);
    const x = d3.scaleLinear([0, xmax], [m.l, W - m.r]);
    const y = d3.scaleBand(rows.map(d => d.key), [m.t, H - m.b]).padding(0.3);
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
      .attr("aria-label", "First-round vote share ranges by candidate");
    svg.append("g").attr("class", "grid").selectAll("line").data(x.ticks(W < 500 ? 4 : 8)).join("line")
      .attr("x1", d => x(d)).attr("x2", d => x(d)).attr("y1", m.t - 6).attr("y2", H - m.b);
    svg.append("g").attr("transform", `translate(0,${H - m.b})`).selectAll("text").data(x.ticks(W < 500 ? 4 : 8)).join("text")
      .attr("x", d => x(d)).attr("y", 16).attr("text-anchor", "middle").text(d => d + "%");
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", d => `translate(0,${y(d.key) + y.bandwidth() / 2})`);
    g.append("text").attr("x", m.l - 10).attr("dy", "0.35em").attr("text-anchor", "end")
      .attr("class", d => SLOT[d.key] ? "label-strong" : null).text(d => W < 420 ? d.short : d.name);
    g.append("line").attr("x1", d => x(d.share.p10)).attr("x2", d => x(d.share.p90)).attr("stroke", d => color(d.key))
      .attr("stroke-width", 2).attr("stroke-linecap", "round");
    g.append("circle").attr("cx", d => x(d.share.median)).attr("r", 5).attr("fill", d => color(d.key)).attr("stroke", P.css("--surface")).attr("stroke-width", 2);
    g.filter(d => d.inputs.poll !== null && d.inputs.named_in_poll).append("path")
      .attr("d", d3.symbol(d3.symbolDiamond, 64)).attr("transform", d => `translate(${x(d.inputs.poll)},0)`)
      .attr("fill", "none").attr("stroke", P.css("--ink")).attr("stroke-width", 1.5);
    g.append("rect").attr("x", m.l - 150).attr("width", W - m.r - m.l + 150).attr("y", -rowH / 2).attr("height", rowH).attr("fill", "transparent")
      .attr("tabindex", 0)
      .on("pointermove focus", (ev, d) => P.showTip(ev, d.name, [
        { label: "Median share", value: d.share.median + "%", color: color(d.key) },
        { label: "80% range", value: `${d.share.p10}–${d.share.p90}%` },
        { label: "Sept. poll (decided)", value: d.inputs.named_in_poll ? d.inputs.poll + "%" : "not named" },
        { label: "Chance on ballot", value: Math.round(d.p_on_ballot * 100) + "%" }]))
      .on("pointerleave blur", P.hideTip);
  }

  // --- ward map
  const COS = Math.cos(41.84 * Math.PI / 180);
  const flat = JSON.parse(JSON.stringify(geo));
  flat.features.forEach(f => f.geometry.coordinates.forEach(poly => poly.forEach(ring => ring.forEach(p => { p[0] *= COS; }))));
  const wardBy = Object.fromEntries(F.wards.map(w => [w.ward, w]));
  const mapOptions = [["lead", "Chance the leader leads"]].concat(
    C.filter(c => SLOT[c.key]).slice(0, 4).map(c => [c.key, c.short + "'s share"]));
  let mapMode = "lead", picked = null;
  P.segmented(document.getElementById("map-controls"), mapOptions, mapMode, k => { mapMode = k; map(); }, "Map view");
  function map() {
    const el = document.getElementById("map");
    const W = Math.min(el.clientWidth, 620), H = W * 1.25;
    const proj = d3.geoIdentity().reflectY(true).fitSize([W, H], flat);
    const path = d3.geoPath(proj);
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
      .attr("aria-label", "Map of Chicago's 50 wards");
    let fill, scaleLabel;
    if (mapMode === "lead") {
      const leaderKey = lead.key;
      const s = d3.scaleSequential([30, 90], d3.interpolateRgb(P.css("--seq-lo"), color(leaderKey))).clamp(true);
      fill = w => s(w.lead_probs[leaderKey] || 0);
      scaleLabel = [`Chance ${lead.short} finishes first in the ward:`, s, 30, 90];
    } else {
      const vals = F.wards.map(w => w.median_share[mapMode] || 0);
      const hi = Math.max(10, Math.ceil(d3.max(vals) / 5) * 5);
      const s = d3.scaleSequential([0, hi], d3.interpolateRgb(P.css("--seq-lo"), color(mapMode)));
      fill = w => (w.median_share[mapMode] !== undefined ? s(w.median_share[mapMode]) : s(0));
      scaleLabel = [`${byKey[mapMode].short}'s median share in the ward:`, s, 0, hi];
    }
    svg.append("g").selectAll("path").data(flat.features).join("path").attr("d", path)
      .attr("fill", f => fill(wardBy[f.properties.ward])).attr("stroke", P.css("--surface")).attr("stroke-width", 1)
      .attr("tabindex", 0)
      .on("pointermove focus", (ev, f) => {
        const w = wardBy[f.properties.ward];
        const rows = Object.entries(w.lead_probs).map(([k, v]) => ({ label: `${byKey[k].short} finishes first`, value: P.chance(v), color: color(k) }))
          .concat(Object.entries(w.median_share).slice(0, 3).map(([k, v]) => ({ label: `${byKey[k].short}, median share`, value: v + "%" })));
        P.showTip(ev, `Ward ${w.ward}`, rows, `${w.bloc}. Johnson won ${w.johnson_runoff_2023}% here in the 2023 runoff.`);
        d3.select(ev.currentTarget).attr("stroke", P.css("--ink")).attr("stroke-width", 2).raise();
      })
      .on("pointerleave blur", ev => { P.hideTip(); if (+ev.currentTarget.dataset.ward !== picked) d3.select(ev.currentTarget).attr("stroke", P.css("--surface")).attr("stroke-width", 1); })
      .attr("data-ward", f => f.properties.ward).style("cursor", "pointer")
      .attr("aria-label", f => `Ward ${f.properties.ward}. Press Enter for its card.`)
      .on("click", (ev, f) => { finder.select(f.properties.ward, true); document.getElementById("your-ward").scrollIntoView({ behavior: "smooth", block: "start" }); })
      .on("keydown", (ev, f) => { if (ev.key === "Enter") { ev.preventDefault(); finder.select(f.properties.ward, true); document.getElementById("your-ward").scrollIntoView({ block: "start" }); } });
    if (picked) svg.select(`path[data-ward="${picked}"]`).attr("stroke", P.css("--ink")).attr("stroke-width", 2.5).raise();
    // continuous legend
    const [text, s, lo, hi] = scaleLabel;
    const lg = document.getElementById("map-legend"); lg.replaceChildren();
    const span = document.createElement("span"); span.textContent = text; lg.appendChild(span);
    const ns = "http://www.w3.org/2000/svg", ls = document.createElementNS(ns, "svg");
    ls.setAttribute("width", 180); ls.setAttribute("height", 24);
    for (let i = 0; i < 30; i++) { const r = document.createElementNS(ns, "rect"); r.setAttribute("x", i * 5); r.setAttribute("width", 5); r.setAttribute("height", 10); r.setAttribute("fill", s(lo + (hi - lo) * i / 29)); ls.appendChild(r); }
    [[0, lo], [150, hi]].forEach(([xx, v]) => { const t = document.createElementNS(ns, "text"); t.setAttribute("x", xx); t.setAttribute("y", 22); t.setAttribute("text-anchor", xx ? "end" : "start"); t.setAttribute("font-size", 11); t.setAttribute("fill", P.css("--ink-2")); t.textContent = v + "%"; ls.appendChild(t); });
    lg.appendChild(ls);
  }
  const finder = P.wardFinder(document.getElementById("finder"), {
    wards: F.wards, places: PLACES, geo, name: k => byKey[k].name, short: k => byKey[k].short, color,
    onSelect: w => { picked = w; map(); history.replaceState(null, "", "#ward-" + w); } });
  { const m = location.hash.match(/^#ward-(\d{1,2})$/); if (m) { finder.select(+m[1], true); requestAnimationFrame(() => document.getElementById("your-ward").scrollIntoView()); } }
  P.tableView(document.getElementById("map").parentElement, ["Ward", "Bloc", "Leader", "Chance leader is first", "Top median shares"],
    F.wards.map(w => [w.ward, w.bloc, byKey[w.leader].short, P.chance(w.p_leader),
      Object.entries(w.median_share).slice(0, 3).map(([k, v]) => `${byKey[k].short} ${v}%`).join(", ")]), "Show every ward as a table");

  // --- pairings
  function pairs() {
    const el = document.getElementById("pairs");
    const t = document.createElement("table"); t.className = "data";
    t.innerHTML = "<thead><tr><th>Runoff</th><th>How often</th><th>Winner when it happens</th></tr></thead>";
    const tb = document.createElement("tbody");
    F.pairings.slice(0, 8).forEach(p => {
      const a = byKey[p.a], b = byKey[p.b];
      const fav = p.p_a_wins >= 50 ? [a, p.p_a_wins] : [b, 100 - p.p_a_wins];
      const tr = document.createElement("tr");
      [`${a.short} vs. ${b.short}`, P.chance(p.p), `${fav[0].short}, ${Math.round(fav[1])}%`].forEach(v => { const td = document.createElement("td"); td.textContent = v; tr.appendChild(td); });
      tb.appendChild(tr);
    });
    const tr = document.createElement("tr"); tr.className = "dim";
    ["No runoff: someone passes 50%", P.chance(100 - F.p_runoff), ""].forEach(v => { const td = document.createElement("td"); td.textContent = v; tr.appendChild(td); });
    tb.appendChild(tr);
    t.appendChild(tb); el.replaceChildren(t);
  }

  // --- Johnson on/off
  function johnsonTable() {
    const cond = F.conditional || {};
    const on = cond.johnson_on, off = cond.johnson_off;
    const dek = document.getElementById("johnson-dek");
    if (!on || !off) { dek.textContent = "No conditional results in this build."; return; }
    dek.textContent = `A challenge from Willie Wilson's campaign could leave Johnson short of the 12,500 valid signatures he needs. Unofficial counts put him about 2,000 over, pending review. The model assumes he survives ${Math.round(johnson.p_on_ballot * 100)}% of the time. Here is how the race looks either way.`;
    const keys = Object.keys(on).filter(k => (on[k] || 0) + (off[k] || 0) >= 1).sort((a, b) => (off[b] || 0) - (off[a] || 0));
    const t = document.createElement("table"); t.className = "data";
    t.innerHTML = "<thead><tr><th>Candidate</th><th>Wins if Johnson is on the ballot</th><th>Wins if he is off</th></tr></thead>";
    const tb = document.createElement("tbody");
    keys.forEach(k => {
      const tr = document.createElement("tr");
      const name = document.createElement("td"); const sw = document.createElement("span"); sw.className = "sw"; sw.style.background = color(k); name.append(sw, byKey[k].name);
      const a = document.createElement("td"); a.textContent = P.chance(on[k] || 0);
      const b = document.createElement("td"); b.textContent = k === "JOHNSON" ? "not running" : P.chance(off[k] || 0);
      tr.append(name, a, b); tb.appendChild(tr);
    });
    t.appendChild(tb); document.getElementById("johnson").replaceChildren(P.sortable(t));
  }

  // --- inputs
  function inputs() {
    const t = document.createElement("table"); t.className = "data";
    t.innerHTML = "<thead><tr><th>Candidate</th><th>Sept. poll</th><th>Fundamentals</th><th>Blended</th><th>Weight on poll</th><th>Cash on hand, Sept. 30</th><th class='l'>Ballot status</th></tr></thead>";
    const tb = document.createElement("tbody");
    C.slice().sort((a, b) => b.inputs.center - a.inputs.center).forEach(c => {
      const f = fieldBy[c.key] || {};
      const cash = f.cash_on_hand ? "$" + (f.cash_on_hand >= 1e6 ? (f.cash_on_hand / 1e6).toFixed(1) + "M" : Math.round(f.cash_on_hand / 1e3) + "K") : "not reported";
      const status = f.objection === "pending" ? `objection pending (${Math.round(c.p_on_ballot * 100)}% on)` : "no objection";
      const tr = document.createElement("tr");
      [c.name, c.inputs.named_in_poll ? c.inputs.poll + "%" : "not in poll", c.inputs.prior + "%", c.inputs.center + "%",
       Math.round(c.inputs.poll_weight * 100) + "%", cash, status].forEach((v, i) => { const td = document.createElement("td"); td.textContent = v; if (i === 6) td.className = "l"; tr.appendChild(td); });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    const note = document.createElement("p"); note.className = "note";
    note.textContent = "Shares are of decided voters among candidates who are running (the poll's 2.9% for two people who aren't, Brian Hopkins and Bill Conway, is dropped). Candidates the poll didn't report keep their fundamentals share. Cash from Illinois D-2 reports via NBC Chicago and the Sun-Times; loans count half in the score.";
    document.getElementById("inputs").replaceChildren(P.sortable(t), note);
  }

  // --- timeline
  function timelineChart() {
    const el = document.getElementById("timeline");
    const sec = document.getElementById("over-time");
    if (sec) sec.hidden = timeline.length < 2;          // a one-point line is not a chart: show it once there is a second daily run
    if (timeline.length < 2) {
      legend("time-legend", []);
      el.innerHTML = '<p class="note">The model reruns every day. This chart fills in as the race moves; the first run was on ' + fmtDate(timeline[0].date) + ".</p>";
      return;
    }
    const keys = C.filter(c => SLOT[c.key]).slice(0, 4).map(c => c.key);
    legend("time-legend", keys.map(k => ["line", color(k), byKey[k].short]));
    const W = Math.max(el.clientWidth, 300), H = 260, m = { t: 16, r: 90, b: 28, l: 36 };
    const pts = timeline.map(r => ({ d: new Date(r.date + "T12:00:00"), v: r.p_win }));
    const x = d3.scaleTime(d3.extent(pts, p => p.d), [m.l, W - m.r]);
    const y = d3.scaleLinear([0, 100], [H - m.b, m.t]);
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H);
    svg.append("g").attr("class", "grid").selectAll("line").data(y.ticks(4)).join("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", d => y(d)).attr("y2", d => y(d));
    svg.append("g").selectAll("text").data(y.ticks(4)).join("text").attr("x", m.l - 6).attr("y", d => y(d)).attr("dy", "0.32em").attr("text-anchor", "end").text(d => d + "%");
    svg.append("g").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(W < 500 ? 3 : 6).tickSizeOuter(0)).attr("class", "axis");
    keys.forEach(k => {
      svg.append("path").datum(pts).attr("fill", "none").attr("stroke", color(k)).attr("stroke-width", 2).attr("stroke-linejoin", "round")
        .attr("d", d3.line(p => x(p.d), p => y(p.v[k] || 0)));
      const last = pts[pts.length - 1];
      svg.append("text").attr("x", W - m.r + 6).attr("y", y(last.v[k] || 0)).attr("dy", "0.32em").attr("class", "label-strong").text(`${byKey[k].short} ${P.chance(last.v[k] || 0)}`);
    });
  }

  // --- first-round share distribution for one candidate at a time
  let histKey = lead.key;
  P.segmented(document.getElementById("hist-controls"), C.filter(c => SLOT[c.key]).slice(0, 6).map(c => [c.key, c.short]), histKey,
    k => { histKey = k; hist(); }, "Candidate");
  function hist() {
    const el = document.getElementById("hist");
    const c = byKey[histKey];
    const W = Math.max(el.clientWidth, 300), H = 230, m = { t: 22, r: 14, b: 30, l: 40 };
    const data = c.hist.map((v, i) => ({ x0: i, x1: i + 1, v }));
    const last = Math.max(55, data.reduce((mx, d) => d.v > 0.05 ? d.x1 : mx, 0) + 2);
    const x = d3.scaleLinear([0, Math.min(100, Math.ceil(last / 5) * 5)], [m.l, W - m.r]);
    const y = d3.scaleLinear([0, d3.max(data, d => d.v) * 1.1], [H - m.b, m.t]);
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", H).attr("role", "img")
      .attr("aria-label", `Distribution of ${c.name}'s first-round vote share`);
    svg.append("g").attr("class", "grid").selectAll("line").data(y.ticks(4)).join("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", d => y(d)).attr("y2", d => y(d));
    svg.append("g").selectAll("text").data(y.ticks(4)).join("text").attr("x", m.l - 6).attr("y", d => y(d)).attr("dy", "0.32em").attr("text-anchor", "end").text(d => d + "%");
    svg.append("g").selectAll("rect").data(data.filter(d => d.x0 < x.domain()[1])).join("rect")
      .attr("x", d => x(d.x0) + 0.5).attr("width", d => Math.max(0, x(d.x1) - x(d.x0) - 1)).attr("y", d => y(d.v)).attr("height", d => y(0) - y(d.v))
      .attr("fill", color(c.key)).attr("opacity", d => d.x0 >= 50 ? 1 : 0.85)
      .on("pointermove", (ev, d) => P.showTip(ev, `${c.short}: ${d.x0}–${d.x1}% of the first-round vote`, [{ label: "Share of simulations", value: d.v.toFixed(1) + "%" }]))
      .on("pointerleave", P.hideTip);
    svg.append("g").attr("transform", `translate(0,${H - m.b})`).selectAll("text").data(x.ticks(W < 500 ? 6 : 12)).join("text")
      .attr("x", d => x(d)).attr("y", 18).attr("text-anchor", "middle").text(d => d + "%");
    svg.append("line").attr("class", "ref").attr("x1", x(50)).attr("x2", x(50)).attr("y1", m.t - 10).attr("y2", H - m.b);
    svg.append("text").attr("x", x(50) + 4).attr("y", m.t - 4).attr("class", "label-strong").text("50%: wins outright");
    svg.append("line").attr("x1", x(c.share.median)).attr("x2", x(c.share.median)).attr("y1", m.t).attr("y2", H - m.b).attr("stroke", P.css("--ink")).attr("stroke-width", 1.5);
    const medRoom = x(50) - x(c.share.median) > 92 || x(c.share.median) > x(50);   // room to the right of the median line, clear of the 50% line?
    svg.append("text").attr("x", x(c.share.median) + (medRoom ? 4 : -4)).attr("y", m.t + 10).attr("text-anchor", medRoom ? "start" : "end").text(`median ${c.share.median}%`);
    const off = 100 - c.p_on_ballot * 100;
    const note = el.parentElement.querySelector(".hist-note") || el.parentElement.appendChild(Object.assign(document.createElement("p"), { className: "note hist-note" }));
    note.textContent = `${c.name} passes 50% outright in ${P.chance(c.p_win_outright)} of simulations` + (off >= 1 ? `, and is off the ballot in ${Math.round(off)}% (not shown).` : ".");
  }
  P.chartFoot(document.getElementById("hist").parentElement.parentElement, { id: "distribution", sources: [SRC_MODEL],
    csv: () => [["candidate", "share_from", "share_to", "pct_of_simulations"]].concat(C.flatMap(c => c.hist.map((v, i) => [c.name, i, i + 1, v]))) });

  // --- runoff matchup matrix among the top five
  function matrix() {
    const keys = C.slice(0, 5).map(c => c.key);
    const pairBy = {};
    F.pairings.forEach(p => { pairBy[p.a + "|" + p.b] = { p: p.p, w: p.p_a_wins }; pairBy[p.b + "|" + p.a] = { p: p.p, w: 100 - p.p_a_wins }; });
    const maxP = d3.max(F.pairings, p => p.p);
    const shade = d3.scaleSequential([0, maxP], d3.interpolateRgb(P.css("--page"), P.css("--s1")));
    const t = document.createElement("table"); t.className = "data matrix";
    const hr = document.createElement("tr"); hr.appendChild(document.createElement("th"));
    keys.forEach(k => { const th = document.createElement("th"); th.textContent = "vs. " + byKey[k].short; hr.appendChild(th); });
    const thead = document.createElement("thead"); thead.appendChild(hr); t.appendChild(thead);
    const tb = document.createElement("tbody");
    keys.forEach(a => {
      const tr = document.createElement("tr");
      const name = document.createElement("td"); const sw = document.createElement("span"); sw.className = "sw"; sw.style.background = color(a); name.append(sw, byKey[a].short); tr.appendChild(name);
      keys.forEach(b => {
        const td = document.createElement("td");
        if (a === b) { td.textContent = "—"; td.style.color = P.css("--axis"); }
        else {
          const v = pairBy[a + "|" + b];
          if (!v) { td.textContent = "rare"; td.style.color = P.css("--ink-2"); }
          else {
            td.style.background = shade(v.p); td.style.color = v.p > maxP * 0.6 ? "#fff" : P.css("--ink");
            const w = document.createElement("b"); w.textContent = Math.round(v.w) + "%";
            const sm = document.createElement("small"); sm.textContent = ` wins · meets ${P.chance(v.p)}`; sm.style.display = "block"; sm.style.fontSize = "11px"; sm.style.opacity = "0.85";
            td.append(w, sm);
          }
        }
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    const note = document.createElement("p"); note.className = "note";
    note.textContent = `No runoff at all: ${P.chance(100 - F.p_runoff)} of simulations. "Rare" means the pair met in fewer than 5 of 10,000 simulations.`;
    document.getElementById("matrix").replaceChildren(t, note);
  }
  P.chartFoot(document.getElementById("matrix").parentElement.parentElement, { id: "runoffs", sources: [SRC_MODEL],
    csv: () => [["candidate_a", "candidate_b", "pct_of_simulations", "pct_a_wins"]].concat(F.pairings.map(p => [byKey[p.a].name, byKey[p.b].name, p.p, p.p_a_wins])) });

  // --- the polls, Silver Bulletin style: every poll, used or not, with why
  function polls() {
    const t = document.createElement("table"); t.className = "data";
    const cols = ["GIANNOULIAS", "JOHNSON", "MENDOZA", "WILSON", "QUIGLEY", "PAPPAS"];
    const used = Object.fromEntries((F.method.polls_used || []).map(p => [p.pollster + p.end, p.weight]));
    t.innerHTML = "<thead><tr><th>Pollster</th><th>Dates</th><th>Sample</th><th>Weight</th>" +
      cols.map(k => `<th>${byKey[k] ? byKey[k].short : k}</th>`).join("") + "<th>Undecided</th><th class='l'>In the average?</th></tr></thead>";
    const tb = document.createElement("tbody");
    POLLS.forEach(p => {
      const tr = document.createElement("tr"); if (!p.used) tr.className = "dim";
      const fmtD = d => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      const w = used[p.pollster + p.end];
      const cells = [p.pollster + (p.partisan === "internal" ? " (campaign)" : ""), `${fmtD(p.start)}–${fmtD(p.end)}`,
        p.n ? `${Math.round(p.n)} ${p.population}` : "—", p.used && w !== undefined ? w.toFixed(2) : "—"]
        .concat(cols.map(k => p.shares[k] === null ? "—" : p.shares[k] + "%"), [p.undecided === null ? "—" : p.undecided + "%", p.used ? "Yes" : "No: " + p.note.split(".")[0] + "."]);
      cells.forEach((v, i) => { const td = document.createElement("td"); td.textContent = v; if (i === cells.length - 1 || i === 0) td.className = "l"; tr.appendChild(td); });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    document.getElementById("polls-table").replaceChildren(P.sortable(t));
  }
  P.chartFoot(document.getElementById("polls-table").parentElement.parentElement, { id: "polls",
    sources: [{ label: "Wikipedia's list of 2027 Chicago mayoral polls", url: "https://en.wikipedia.org/wiki/2027_Chicago_mayoral_election" }],
    csv: () => [["pollster", "start", "end", "n", "population", "used", "giannoulias", "johnson", "mendoza", "wilson", "quigley", "pappas", "undecided"]]
      .concat(POLLS.map(p => [p.pollster, p.start, p.end, p.n, p.population, p.used, p.shares.GIANNOULIAS, p.shares.JOHNSON, p.shares.MENDOZA, p.shares.WILSON, p.shares.QUIGLEY, p.shares.PAPPAS, p.undecided])) });

  // source lines under the other charts
  P.chartFoot(document.getElementById("win").parentElement.parentElement, { id: "chance", sources: [SRC_MODEL],
    csv: () => [["candidate", "p_win", "p_top2"]].concat(C.map(c => [c.name, c.p_win, c.p_top2])) });
  P.chartFoot(document.getElementById("share").parentElement.parentElement, { id: "ranges", sources: [SRC_MODEL, SRC_POLL],
    csv: () => [["candidate", "p10", "median", "p90", "poll_decided"]].concat(C.map(c => [c.name, c.share.p10, c.share.median, c.share.p90, c.inputs.named_in_poll ? c.inputs.poll : ""])) });
  P.chartFoot(document.getElementById("map").parentElement.parentElement, { id: "wards",
    sources: [SRC_MODEL, { label: "2023 results by precinct via NBC Chicago" }, { label: "ward boundaries, City of Chicago data portal", url: "https://data.cityofchicago.org/" }],
    csv: () => [["ward", "bloc", "leader", "p_leader"]].concat(F.wards.map(w => [w.ward, w.bloc, byKey[w.leader].name, w.p_leader])) });
  P.chartFoot(document.getElementById("johnson").parentElement.parentElement, { id: "johnson-sec", sources: [SRC_MODEL] });
  P.chartFoot(document.getElementById("inputs").parentElement.parentElement, { id: "inputs-sec",
    sources: [SRC_POLL, { label: "Illinois State Board of Elections D-2 reports via NBC Chicago and the Chicago Sun-Times" }] });
  P.chartFoot(document.getElementById("timeline").parentElement.parentElement, { id: "over-time", sources: [SRC_MODEL],
    csv: () => [["date"].concat(C.map(c => c.name))].concat(timeline.map(r => [r.date].concat(C.map(c => r.p_win[c.key] ?? "")))) });

  document.getElementById("sources").innerHTML = "Sources: ";
  { const seen = {};                                   // several articles from one outlet: "suntimes.com", "suntimes.com (2)"
    field.sources.forEach((u, i) => { const h = new URL(u).hostname.replace("www.", ""); seen[h] = (seen[h] || 0) + 1;
      const a = document.createElement("a"); a.href = u; a.textContent = seen[h] > 1 ? `${h} (${seen[h]})` : h; document.getElementById("sources").append(i ? ", " : "", a); }); }
  document.getElementById("sources").append(". 2023 ward and precinct results: NBC Chicago election-night data (about 90% of the final count), moved to the new ward map by precinct. Ward boundaries: City of Chicago data portal.");

  // Datawrapper embeds, once the pipeline has created the charts (portfolio/datawrapper.py)
  try {
    const dw = await P.data("datawrapper_charts.json");
    const ids = ["win", "over_time", "ranges"].filter(k => dw[k] && /^[A-Za-z0-9]+$/.test(dw[k].id));
    if (ids.length) {
      const box = document.getElementById("dw-embeds");
      ids.forEach(k => {
        const f = document.createElement("iframe");
        f.title = dw[k].title || "Datawrapper chart"; f.id = "datawrapper-chart-" + dw[k].id;
        f.src = "https://datawrapper.dwcdn.net/" + dw[k].id + "/"; f.loading = "lazy"; f.setAttribute("scrolling", "no");
        f.style.cssText = "width:0;min-width:100%;border:none;height:400px;margin:12px 0";
        box.appendChild(f);
      });
      window.addEventListener("message", e => {
        const h = e.data && e.data["datawrapper-height"];
        if (!h) return;
        for (const id in h) { const f = document.getElementById("datawrapper-chart-" + id); if (f) f.style.height = h[id] + "px"; }
      });
      document.getElementById("datawrapper").hidden = false;
    }
  } catch (e) { /* no charts yet */ }

  johnsonTable(); inputs(); polls();
  P.responsive(() => { shareChart(); map(); timelineChart(); winTable(); hist(); dots(); matrix(); });
})();
