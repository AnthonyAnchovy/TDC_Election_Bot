// Chicago 2027 mayoral forecast page.
(async function () {
  "use strict";
  // colour follows the candidate, never the rank: seven fixed slots, everyone else grey
  const SLOT = { GIANNOULIAS: "--s1", MENDOZA: "--s2", JOHNSON: "--s3", WILSON: "--s4", PAPPAS: "--s5", QUIGLEY: "--s6", KELLY: "--s7" };
  const color = k => P.css(SLOT[k] || "--other");
  let F, field, geo, timeline;
  try {
    [F, field, geo, timeline] = await Promise.all([P.data("chicago_forecast.json"), P.data("chicago_field.json"),
      P.data("chicago_wards.geojson"), P.data("chicago_timeline.json")]);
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
  document.getElementById("meta").textContent = `Forecast as of ${fmtDate(F.as_of)} · ${F.n_sims.toLocaleString()} simulations · field as of ${fmtDate(F.field_as_of)}`;
  const st = document.getElementById("status");
  if (F.certified) st.remove();
  else {
    const pending = field.candidates.filter(c => c.objection === "pending").map(c => c.short);
    st.innerHTML = "<strong>The ballot isn't final.</strong> ";
    st.append(`The Board of Election Commissioners certifies it on ${fmtDate(field.certification_date)}. Objections are pending against ${pending.length} candidates, ` +
      `including Mayor Johnson, whose petition signatures were challenged. The model drops candidates from simulations at stated odds rather than guessing who survives.`);
  }

  // --- tiles
  const tiles = document.getElementById("tiles");
  const johnson = byKey.JOHNSON;
  [[P.chance(F.p_runoff), "chance of an April 6 runoff"],
   [P.chance(lead.p_win), `${lead.short} wins`],
   [`${F.leader_share_median}%`, "typical first-place share in February"],
   [johnson ? Math.round(johnson.p_on_ballot * 100) + "%" : "—", "chance Johnson is on the ballot (assumption)"]]
    .forEach(([v, l]) => { const t = document.createElement("div"); t.className = "tile"; t.innerHTML = '<div class="v"></div><div class="l"></div>'; t.querySelector(".v").textContent = v; t.querySelector(".l").textContent = l; tiles.appendChild(t); });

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
    t.appendChild(tb); el.replaceChildren(t);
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
    const W = el.clientWidth, rowH = 26, m = { t: 20, r: 24, b: 28, l: Math.min(150, W * 0.36) };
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
  let mapMode = "lead";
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
      .on("pointerleave blur", ev => { P.hideTip(); d3.select(ev.currentTarget).attr("stroke", P.css("--surface")).attr("stroke-width", 1); });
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
    t.appendChild(tb); document.getElementById("johnson").replaceChildren(t);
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
    document.getElementById("inputs").replaceChildren(t, note);
  }

  // --- timeline
  function timelineChart() {
    const el = document.getElementById("timeline");
    if (timeline.length < 2) {
      legend("time-legend", []);
      el.innerHTML = '<p class="note">The model reruns every day. This chart fills in as the race moves; the first run was on ' + fmtDate(timeline[0].date) + ".</p>";
      return;
    }
    const keys = C.filter(c => SLOT[c.key]).slice(0, 4).map(c => c.key);
    legend("time-legend", keys.map(k => ["line", color(k), byKey[k].short]));
    const W = el.clientWidth, H = 260, m = { t: 16, r: 90, b: 28, l: 36 };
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

  document.getElementById("sources").innerHTML = "Sources: ";
  field.sources.forEach((u, i) => { const a = document.createElement("a"); a.href = u; a.textContent = new URL(u).hostname.replace("www.", ""); document.getElementById("sources").append(i ? ", " : "", a); });
  document.getElementById("sources").append(". 2023 ward and precinct results: NBC Chicago election-night data (about 90% of the final count), moved to the new ward map by precinct. Ward boundaries: City of Chicago data portal.");

  winTable(); pairs(); johnsonTable(); inputs();
  P.responsive(() => { shareChart(); map(); timelineChart(); winTable(); });
})();
