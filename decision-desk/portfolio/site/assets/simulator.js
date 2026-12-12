// Chicago simulator page: pull one simulated election, or rerun the forecast with a hypothetical poll.
// The model itself is in sim.js; this file is only the interface. Works on the site page and in the embed.
(async function () {
  "use strict";
  const EMBED = document.body.classList.contains("embed");
  const BASE = EMBED ? "../" : "";
  const $ = id => document.getElementById(id);
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const SLOT = { GIANNOULIAS: "--s1", MENDOZA: "--s2", JOHNSON: "--s3", WILSON: "--s4", PAPPAS: "--s5", QUIGLEY: "--s6", KELLY: "--s7" };
  const color = k => css(SLOT[k] || "--other");
  const MAJORS = ["GIANNOULIAS", "JOHNSON", "MENDOZA", "WILSON", "QUIGLEY", "PAPPAS"];
  const chance = v => v >= 99.5 ? ">99%" : v > 0 && v < 0.5 ? "<1%" : Math.round(v) + "%";
  const one = v => (v * 100).toFixed(1) + "%";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  // Height of the content itself (not documentElement.scrollHeight, which never drops below the iframe's current height).
  const contentHeight = () => { const main = document.querySelector("main"); return main ? Math.ceil(main.getBoundingClientRect().bottom + window.scrollY) : document.documentElement.scrollHeight; };
  let lastH = 0;
  const resize = () => { if (!EMBED || window.parent === window) return; const h = contentHeight(); if (h === lastH) return; lastH = h; window.parent.postMessage({ type: "chicago-sim-height", height: h }, "*"); };

  let M, F, geo, PLACES = null;
  try {
    const get = async n => { const r = await fetch(BASE + "data/" + n, { cache: "no-cache" }); if (!r.ok) throw new Error(n + ": " + r.status); return r.json(); };
    [M, F, geo, PLACES] = await Promise.all([get("chicago_sim.json"), get("chicago_forecast.json"), get("chicago_wards.geojson"),
      $("finder") && window.P && window.P.wardFinder ? get("chicago_places.json").catch(() => null) : null]);
  } catch (e) {
    $("sim-app").replaceChildren(el("p", "callout", "The simulator could not load its data (" + e.message + ")."));
    return;
  }
  const K = M.keys, C = K.length, idx = Object.fromEntries(K.map((k, i) => [k, i]));
  const short = i => M.shorts[i];
  const S = SIM.makeSimulator(M);
  const official = SIM.official(M);
  const fBy = Object.fromEntries(F.candidates.map(c => [c.key, c]));

  // ------------------------------------------------------------------ scenario inputs
  const HELD = Object.keys(M.poll.shares).filter(k => !MAJORS.includes(k));
  const heldTotal = HELD.reduce((s, k) => s + M.poll.shares[k], 0);
  const sept = Object.fromEntries(MAJORS.map(k => [k, M.poll.shares[k] || 0]));
  const PRESETS = [
    ["September poll", sept],
    ["Giannoulias pulls away", { GIANNOULIAS: 38, JOHNSON: 12, MENDOZA: 10, WILSON: 6, QUIGLEY: 3, PAPPAS: 3 }],
    ["Johnson's 2023 voters come home", { GIANNOULIAS: 26, JOHNSON: 22, MENDOZA: 9, WILSON: 5, QUIGLEY: 3, PAPPAS: 3 }],
    ["Mendoza consolidates Latino voters", { GIANNOULIAS: 26, JOHNSON: 13, MENDOZA: 18, WILSON: 6, QUIGLEY: 3, PAPPAS: 3 }],
    ["A three-way race", { GIANNOULIAS: 24, JOHNSON: 18, MENDOZA: 17, WILSON: 6, QUIGLEY: 3, PAPPAS: 3 }],
  ];
  const state = { vals: { ...sept, UNDECIDED: M.poll.undecided }, johnson: "odds", drawFrom: "forecast" };

  const presets = $("presets");
  PRESETS.forEach(([name, v], n) => {
    const b = el("button", "", name); b.type = "button"; b.setAttribute("aria-pressed", String(n === 0));
    b.addEventListener("click", () => {
      const sum = MAJORS.reduce((s, k) => s + v[k], 0);
      state.vals = { ...v, UNDECIDED: Math.max(0, Math.round((100 - heldTotal - sum) * 2) / 2) };
      presets.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      syncSliders(); changed();
    });
    presets.appendChild(b);
  });

  const sliders = $("sliders"), outputs = {};
  [...MAJORS, "UNDECIDED"].forEach(k => {
    const row = el("div", "sl");
    const id = "sl-" + k.toLowerCase();
    const lab = el("label"); lab.htmlFor = id;
    if (k !== "UNDECIDED") { const sw = el("i"); sw.style.background = color(k); lab.appendChild(sw); }
    lab.appendChild(document.createTextNode(k === "UNDECIDED" ? "Undecided" : short(idx[k])));
    const inp = el("input"); inp.type = "range"; inp.id = id; inp.min = 0; inp.max = 60; inp.step = 0.5; inp.value = state.vals[k];
    const out = el("output"); out.htmlFor = id; outputs[k] = [inp, out];
    inp.addEventListener("input", () => {
      state.vals[k] = +inp.value; out.textContent = (+inp.value).toFixed(1) + "%";
      presets.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", "false"));
      changed();
    });
    row.append(lab, inp, out); sliders.appendChild(row);
  });
  function syncSliders() { Object.entries(outputs).forEach(([k, [inp, out]]) => { inp.value = state.vals[k]; out.textContent = (+state.vals[k]).toFixed(1) + "%"; }); }
  syncSliders();

  const jIdx = idx.JOHNSON;
  const jSeg = $("johnson");
  [["odds", "Model's odds (" + Math.round(M.p_on[jIdx] * 100) + "%)"], ["on", "On the ballot"], ["off", "Off the ballot"]].forEach(([v, t]) => {
    const b = el("button", "", t); b.type = "button"; b.setAttribute("aria-pressed", String(v === state.johnson));
    b.addEventListener("click", () => { state.johnson = v; jSeg.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); changed(); });
    jSeg.appendChild(b);
  });

  function scenario() {
    const total = MAJORS.reduce((s, k) => s + state.vals[k], 0) + state.vals.UNDECIDED + heldTotal;
    const f = 100 / total;
    const shares = {};
    MAJORS.forEach(k => { shares[k] = state.vals[k] * f; });
    HELD.forEach(k => { shares[k] = M.poll.shares[k] * f; });
    const c = SIM.combine(M, { shares, other: 0, undecided: state.vals.UNDECIDED * f }, today());
    const p_on = M.p_on.slice();
    if (state.johnson === "on") p_on[jIdx] = 1; else if (state.johnson === "off") p_on[jIdx] = 0;
    return { center: c.center, sd: c.sd, undecided: c.undecided, p_on, days: c.days, total };
  }
  function weightOfPoll(days) {
    const cal = M.calibration, sp = Math.sqrt(cal.A * cal.A + cal.B * cal.B * days / 30);
    const pp = 1 / (sp * sp), p0 = 1 / (M.prior_sd * M.prior_sd);
    return pp / (pp + p0);
  }
  function changed() {
    const t = MAJORS.reduce((s, k) => s + state.vals[k], 0) + state.vals.UNDECIDED + heldTotal;
    const tot = $("total");
    tot.textContent = `Everyone else, held at September levels: ${heldTotal.toFixed(1)}%. Total: ${t.toFixed(1)}%` +
      (Math.abs(t - 100) > 0.25 ? ", rescaled to 100%." : ".");
    tot.classList.toggle("warn", Math.abs(t - 100) > 0.25);
    $("draw-from").querySelector('[data-v="scenario"]').disabled = false;
    $("draw-from").querySelector('[data-v="scenario"]').removeAttribute("title");
  }
  changed();
  $("draw-from").querySelector('[data-v="scenario"]').disabled = true;

  // ------------------------------------------------------------------ one election
  $("draw-from").querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
    if (b.disabled) return;
    state.drawFrom = b.dataset.v;
    $("draw-from").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  }));

  // flat projection, as on the forecast page: shrink longitude by cos(latitude) and draw in plane coordinates
  // (spherical projections treat these rings' winding as "everything but the ward")
  const COS = Math.cos(41.84 * Math.PI / 180);
  const flat = JSON.parse(JSON.stringify(geo));
  flat.features.forEach(f => f.geometry.coordinates.forEach(poly => poly.forEach(ring => ring.forEach(p => { p[0] *= COS; }))));
  const pathGen = d3.geoPath(d3.geoIdentity().reflectY(true).fitSize([480, 600], flat));
  const wardIndex = Object.fromEntries(M.wards.map((w, j) => [w, j]));

  function pairOdds(a, b) {
    const ka = K[a], kb = K[b];
    const p = F.pairings.find(x => (x.a === ka && x.b === kb) || (x.a === kb && x.b === ka));
    return p ? p.p : null;
  }

  let last = null, finder = null, picked = null;
  function draw(seed, inp, fromScenario) {
    const r = S.single(inp, seed);
    const order = [...Array(C).keys()].filter(i => r.alive[i]).sort((x, y) => r.city[y] - r.city[x]);
    const box = $("result"); box.replaceChildren();
    const A = r.first, B = r.second;
    let head;
    if (r.outright) head = `${short(A)} wins outright with ${one(r.city[A])} of the vote`;
    else {
      const w = r.winner, l = w === A ? B : A;
      const ws = w === A ? r.runoffA : 1 - r.runoffA;
      head = `${short(A)} and ${short(B)} go to a runoff, and ${short(w)} wins it, ${(ws * 100).toFixed(1)} to ${((1 - ws) * 100).toFixed(1)}`;
    }
    box.appendChild(el("p", "sim-head", head));
    const bits = [];
    if (!r.outright) {
      bits.push(`First round: ${short(A)} ${one(r.city[A])}, ${short(B)} ${one(r.city[B])}.`);
      const po = fromScenario ? null : pairOdds(A, B);
      if (!fromScenario) bits.push(po === null ? "This pairing isn't among the forecast's ten most common runoffs." : `This pairing happens in ${chance(po)} of the forecast's simulations.`);
    } else bits.push(`The last outright first-round win was Rahm Emanuel's in 2011. In the forecast, someone does it ${chance(100 - F.p_runoff)} of the time.`);
    const gone = [...Array(C).keys()].filter(i => !r.alive[i] && M.p_on[i] < 1 && (MAJORS.includes(K[i]) || M.p_on[i] < 0.9));
    if (gone.length) bits.push(`Off the ballot in this simulation: ${gone.map(short).join(", ")}.`);
    box.appendChild(el("p", "sim-sub", bits.join(" ")));

    const grid = el("div", "sim-grid");
    const left = el("div");
    left.appendChild(el("h3", "", "First round, Feb. 23"));
    const sh = el("div", "shares");
    const top = order.slice(0, 7), restShare = order.slice(7).reduce((s, i) => s + r.city[i], 0);
    const scale = 70;
    const row = (name, v, col, out) => {
      const rw = el("div", "row" + (out ? " out" : ""));
      const bar = el("span", "bar"); const fill = el("i"); fill.style.width = Math.min(100, v * 100 / scale * 100) + "%"; fill.style.background = col;
      const mark = el("b"); mark.style.left = (50 / scale * 100) + "%"; mark.title = "50%";
      bar.append(fill, mark);
      rw.append(el("span", "", name), bar, el("span", "n", one(v))); sh.appendChild(rw);
    };
    top.forEach(i => row(short(i), r.city[i], color(K[i])));
    if (restShare > 0) row(`${order.length - 7} others`, restShare, css("--other"), true);
    left.appendChild(sh);
    left.appendChild(el("p", "note", "The dashed line is 50%. Passing it wins outright."));
    if (!r.outright) {
      const ro = el("div", "runoff");
      ro.appendChild(el("h3", "", "Runoff, April 6"));
      const duel = el("div", "duel");
      const a = el("span", "", `${short(A)} ${(r.runoffA * 100).toFixed(1)}%`); a.style.width = (r.runoffA * 100) + "%"; a.style.background = color(K[A]);
      const b = el("span", "", `${((1 - r.runoffA) * 100).toFixed(1)}% ${short(B)}`); b.style.width = ((1 - r.runoffA) * 100) + "%"; b.style.background = color(K[B]);
      duel.append(a, b); ro.appendChild(duel);
      ro.appendChild(el("p", "note", "Other candidates' voters split between the two by how close they are on a progressive-to-conservative scale and by each finalist's strength in their part of the city. About one in eight of their voters skips the runoff."));
      left.appendChild(ro);
    }
    const right = el("div", "sim-map");
    right.appendChild(el("h3", "", "Who leads each ward"));
    const svg = d3.create("svg").attr("viewBox", "0 0 480 600").attr("role", "img").attr("aria-label", "Map of Chicago's 50 wards colored by the first-round leader");
    svg.selectAll("path").data(flat.features).join("path")
      .attr("d", pathGen)
      .attr("fill", d => { const j = wardIndex[d.properties.ward]; return j === undefined ? css("--mid") : color(K[r.wardLeader[j]]); })
      .attr("tabindex", 0)
      .attr("stroke", d => d.properties.ward === picked ? css("--ink") : null).attr("stroke-width", d => d.properties.ward === picked ? 3 : null)
      .style("cursor", finder ? "pointer" : null)
      .on("click", (ev, d) => { if (finder) { finder.select(d.properties.ward, true); $("finder").scrollIntoView({ behavior: "smooth", block: "center" }); } })
      .on("keydown", (ev, d) => { if (finder && ev.key === "Enter") { ev.preventDefault(); finder.select(d.properties.ward, true); } })
      .on("pointermove focus", (ev, d) => {
        if (!window.P || !P.showTip) return;
        const j = wardIndex[d.properties.ward]; if (j === undefined) return;
        const ws = r.wardShares[j].map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]).slice(0, 3);
        const f = F.wards.find(w => w.ward === d.properties.ward);
        P.showTip(ev, `Ward ${d.properties.ward}`, ws.map(([v, i]) => ({ label: short(i), value: one(v), color: color(K[i]) })),
          f ? `${f.bloc}. Click for this ward's card.` : "");
      })
      .on("pointerleave blur", () => { if (window.P && P.hideTip) P.hideTip(); })
      .attr("aria-label", d => {
        const j = wardIndex[d.properties.ward]; if (j === undefined) return "Ward " + d.properties.ward;
        const ws = r.wardShares[j].map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]).slice(0, 3);
        return `Ward ${d.properties.ward}: ` + ws.map(([v, i]) => `${short(i)} ${one(v)}`).join(", ");
      });
    if (!window.P || !P.showTip) svg.selectAll("path").append("title").text(function () { return this.parentNode.getAttribute("aria-label"); });
    right.appendChild(svg.node());
    const counts = {};
    r.wardLeader.forEach(i => { counts[i] = (counts[i] || 0) + 1; });
    const key = el("div", "map-key");
    Object.entries(counts).sort((x, y) => y[1] - x[1]).forEach(([i, n]) => {
      const s = el("span"); const sw = el("i"); sw.style.background = color(K[i]); s.appendChild(sw);
      s.appendChild(document.createTextNode(`${short(+i)} leads ${n} ward${n > 1 ? "s" : ""}`)); key.appendChild(s);
    });
    right.appendChild(key);
    grid.append(left, right);
    box.appendChild(grid);
    $("sim-id").textContent = fromScenario ? `Simulation ${seed.toLocaleString()} of your scenario` : `Simulation ${seed.toLocaleString()}`;
    last = { r, seed, fromScenario };
    if (finder && picked) finder.select(picked);
    resize();
  }

  if (PLACES && $("finder")) {
    finder = P.wardFinder($("finder"), {
      wards: F.wards, places: PLACES, geo, name: k => fBy[k] ? fBy[k].name : M.names[idx[k]], short: k => M.shorts[idx[k]], color,
      onSelect: w => { picked = w; d3.selectAll(".sim-map path").attr("stroke", d => d.properties.ward === w ? css("--ink") : null).attr("stroke-width", d => d.properties.ward === w ? 3 : null); resize(); },
      extra: w => {
        if (!last || wardIndex[w] === undefined) return el("p", "wf-mine", "Run an election above to see who leads this ward in one simulated race.");
        const j = wardIndex[w], ws = last.r.wardShares[j].map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]);
        const p = el("p", "wf-mine");
        const b = el("strong", "", M.names[ws[0][1]]); b.style.color = color(K[ws[0][1]]);
        p.append(`In simulation ${last.seed.toLocaleString()}${last.fromScenario ? " of your scenario" : ""}, `, b,
          ` led here with ${one(ws[0][0])}, ahead of ${short(ws[1][1])} (${one(ws[1][0])}) and ${short(ws[2][1])} (${one(ws[2][0])}).`);
        return p;
      } });
  }

  if (window.P && P.chartFoot && !EMBED) {
    const f = el("div"); $("result").after(f);
    P.chartFoot(f, { id: "result", link: () => location.href, sources: [{ label: "Anthony Oliveira's Chicago mayoral model", url: "chicago.html" },
      { label: "ward boundaries, City of Chicago data portal", url: "https://data.cityofchicago.org/" }] });
  }

  function newSeed() {
    try { return 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 999999); } catch (e) { return 1 + Math.floor(Math.random() * 999999); }
  }
  $("pull").addEventListener("click", () => {
    const seed = newSeed();
    if (state.drawFrom === "scenario") draw(seed, scenario(), true);
    else {
      draw(seed, official, false);
      if (!EMBED) try { history.replaceState(null, "", "#sim-" + seed); } catch (e) { /* not essential */ }
    }
  });
  const m = /^#sim-(\d{1,7})$/.exec(location.hash);
  if (m) draw(+m[1], official, false);

  // ------------------------------------------------------------------ 10,000 elections
  let worker = null;
  function runMany(inp, n, seed) {
    return new Promise((resolve, reject) => {
      const bar = $("progress"), fill = bar.querySelector("i");
      bar.hidden = false; fill.style.width = "0";
      try {
        if (!worker) worker = new Worker(BASE + "assets/sim-worker.js");
        worker.onmessage = e => {
          if (e.data.progress !== undefined) fill.style.width = (e.data.progress * 100) + "%";
          if (e.data.result) { bar.hidden = true; resolve(e.data.result); }
        };
        worker.onerror = err => { worker = null; bar.hidden = true; reject(err); };
        worker.postMessage({ M, inp, n, seed });
      } catch (e) {               // no workers (a local file, an old browser): run here in one go
        setTimeout(() => { try { const r = S.many(inp, n, seed); bar.hidden = true; resolve(r); } catch (err) { reject(err); } }, 30);
      }
    });
  }

  $("run").addEventListener("click", async () => {
    const btn = $("run"); btn.disabled = true; $("run-note").textContent = "Running…";
    const inp = scenario();
    try {
      const r = await runMany(inp, 10000, 20270223);
      renderScenario(r, inp);
      $("run-note").textContent = "";
    } catch (e) {
      $("run-note").textContent = "Something went wrong running the simulations.";
    } finally { btn.disabled = false; resize(); }
  });

  function renderScenario(r, inp) {
    const out = $("scn-out"); out.replaceChildren();
    const order = [...Array(C).keys()].sort((a, b) => r.p_win[b] - r.p_win[a]);
    const lead = order[0];
    out.appendChild(el("p", "scn-head",
      `${short(lead)} wins ${chance(r.p_win[lead])} of the time in your scenario (forecast: ${chance(fBy[K[lead]].p_win)}). A runoff happens in ${chance(r.p_runoff)} (forecast: ${chance(F.p_runoff)}).`));
    const w = weightOfPoll(inp.days), w0 = fBy[K[lead]].inputs.poll_weight;
    out.appendChild(el("p", "chart-dek", `A poll released today, ${inp.days} days before the election, gets ${Math.round(w * 100)}% of the weight in each named candidate's starting point. The September poll gets ${Math.round(w0 * 100)}%. The rest comes from the fundamentals.`));
    const wrap = el("div", "table-wrap");
    const t = el("table", "data cmp");
    const thead = el("thead"); const hr = el("tr");
    ["Candidate", "Wins, your scenario", "Wins, forecast", "Change", "Makes the runoff or wins"].forEach(h => hr.appendChild(el("th", "", h)));
    thead.appendChild(hr); t.appendChild(thead);
    const tb = el("tbody");
    order.slice(0, 8).forEach(i => {
      const tr = el("tr");
      const name = el("td"); const sw = el("span", "sw"); sw.style.background = color(K[i]); name.append(sw, document.createTextNode(M.names[i]));
      const d = r.p_win[i] - fBy[K[i]].p_win;
      const dr = Math.round(d);
      const dc = el("td", dr === 0 ? "" : dr > 0 ? "up" : "down", dr === 0 ? "0" : (dr > 0 ? "+" : "−") + Math.abs(dr));
      tr.append(name, el("td", "", chance(r.p_win[i])), el("td", "", chance(fBy[K[i]].p_win)), dc, el("td", "", chance(r.p_top2[i])));
      tb.appendChild(tr);
    });
    t.appendChild(tb); wrap.appendChild(t); out.appendChild(wrap);
    if (r.pairs.length) {
      const p = el("p", "note");
      p.textContent = "Most likely runoffs in your scenario: " + r.pairs.slice(0, 3).map(x =>
        `${short(x.a)} vs. ${short(x.b)} (${chance(x.p)} of simulations; ${short(x.p_a_wins >= 50 ? x.a : x.b)} wins ${chance(Math.max(x.p_a_wins, 100 - x.p_a_wins))} of those)`).join("; ") + ".";
      out.appendChild(p);
    }
  }

  window.addEventListener("load", resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(document.querySelector("main") || document.body);
})();
