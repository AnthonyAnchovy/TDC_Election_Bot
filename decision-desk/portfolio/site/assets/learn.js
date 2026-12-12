// "How the forecast works" explainer: 100 elections, 10,000 falling elections, and why the ranges are wide.
// Every number comes from the forecast files; the animation runs the real model (sim.js) in the browser.
(async function () {
  "use strict";
  const SLOT = { GIANNOULIAS: "--s1", MENDOZA: "--s2", JOHNSON: "--s3", WILSON: "--s4", PAPPAS: "--s5", QUIGLEY: "--s6", KELLY: "--s7" };
  const color = k => P.css(SLOT[k] || "--other");
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let F, M;
  try { [F, M] = await Promise.all([P.data("chicago_forecast.json"), P.data("chicago_sim.json")]); }
  catch (e) { P.fail(document.querySelector("main"), e); return; }
  const C = F.candidates;
  document.querySelectorAll("[data-n-cand]").forEach(e => { e.textContent = C.length; });

  // --- 100 elections: largest-remainder rounding of the real odds to whole elections out of 100
  const named = C.filter(c => SLOT[c.key]).slice(0, 5);
  const otherP = 100 - named.reduce((s, c) => s + c.p_win, 0);
  const groups = named.map(c => ({ key: c.key, name: c.short, p: c.p_win })).concat([{ key: "OTHER", name: "Everyone else", p: otherP }]);
  groups.forEach(g => { g.n = Math.floor(g.p); g.r = g.p - g.n; });
  let left = 100 - groups.reduce((s, g) => s + g.n, 0);
  groups.slice().sort((a, b) => b.r - a.r).forEach(g => { if (left > 0) { g.n++; left--; } });
  const grid = document.getElementById("grid");
  let k = 0;
  groups.forEach(g => { for (let i = 0; i < g.n; i++) { const sq = document.createElement("i"); sq.style.background = g.key === "OTHER" ? P.css("--other") : color(g.key); sq.style.transitionDelay = (reduce ? 0 : k * 12) + "ms"; grid.appendChild(sq); k++; } });
  const lg = document.getElementById("grid-legend");
  groups.forEach(g => { const s = document.createElement("span"); const i = document.createElement("i"); i.style.background = g.key === "OTHER" ? P.css("--other") : color(g.key); s.append(i, `${g.name} ${g.n}`); lg.appendChild(s); });
  const lead = groups[0];
  document.querySelectorAll("[data-lead-n]").forEach(e => { e.textContent = lead.n; });
  document.getElementById("hundred-text").textContent =
    `If Chicago could hold this election 100 times under today's conditions, ${C[0].name} would win about ${lead.n} of them. ` +
    `${groups[1].name} would win about ${groups[1].n}, and everyone else the rest. That is what "${lead.n} in 100" means.`;
  if ("IntersectionObserver" in window && !reduce) {
    new IntersectionObserver((es, ob) => { if (es.some(e => e.isIntersecting)) { grid.classList.add("on"); ob.disconnect(); } }, { threshold: 0.3 }).observe(grid);
  } else grid.classList.add("on");

  // --- watch 10,000 elections
  const S = SIM.makeSimulator(M), inp = SIM.official(M);
  const keys = M.keys;
  const cols = named.map(c => c.key).concat(["OTHER"]);
  const colOf = winnerIdx => { const k = keys[winnerIdx]; return cols.includes(k) ? k : "OTHER"; };
  const N = 10000;
  const canvas = document.getElementById("canvas"), ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1;
  const state = { n: 0, counts: Object.fromEntries(cols.map(c => [c, 0])), dots: [], playing: false, speed: 1 };
  const SPEEDS = [[1, "1×"], [8, "8×"], [60, "60×"]];
  P.segmented(document.getElementById("speed"), SPEEDS.map(([v, t]) => [v, t]), 1, v => { state.speed = v; }, "Speed");

  function size() {
    dpr = window.devicePixelRatio || 1;
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  const colX = i => (W / cols.length) * (i + 0.5);
  const pileTop = () => 60, pileBottom = () => H - 46;
  const pileH = c => (pileBottom() - pileTop()) * (state.counts[c] / N) / 0.75;

  function draw() {
    if (!W) return;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = P.css("--ink-2"); ctx.font = "12px " + P.css("--sans");
    ctx.textAlign = "center";
    const bw = Math.min(70, W / cols.length * 0.6);
    cols.forEach((c, i) => {
      const x = colX(i), h = pileH(c);
      ctx.fillStyle = P.css("--mid"); ctx.fillRect(x - bw / 2, pileBottom() - 1, bw, 1);
      ctx.fillStyle = c === "OTHER" ? P.css("--other") : color(c);
      ctx.fillRect(x - bw / 2, pileBottom() - h, bw, h);
      const colW = W / cols.length - 4;
      ctx.fillStyle = P.css("--ink");
      const nm = c === "OTHER" ? "Others" : C.find(x => x.key === c).short;
      ctx.fillText(fit(nm, colW, 700, 13), x, pileBottom() + 18);
      ctx.fillStyle = P.css("--ink-2");
      const cnt = state.counts[c], pct = state.n ? `${(100 * cnt / state.n).toFixed(0)}%` : "";
      const full = cnt.toLocaleString() + (pct ? " · " + pct : "");
      ctx.font = "12px " + P.css("--sans");
      ctx.fillText(ctx.measureText(full).width <= colW ? full : fit(pct || cnt.toLocaleString(), colW, 400, 12), x, pileBottom() + 34);
    });
    state.dots.forEach(d => {
      ctx.beginPath(); ctx.arc(d.x, d.y, 4, 0, 2 * Math.PI);
      ctx.fillStyle = d.c === "OTHER" ? P.css("--other") : color(d.c); ctx.fill();
    });
    ctx.fillStyle = P.css("--ink-2"); ctx.textAlign = "left"; ctx.font = "12px " + P.css("--sans");
    wrap("Each dot is one simulated election. It falls into the pile of the eventual winner.", 4, 16, W - 8, 15);
  }
  // shrink a label (down to 10px), then shorten it with an ellipsis, so it fits its column
  function fit(text, maxW, weight, px) {
    for (let f = px; f >= 10; f--) { ctx.font = `${weight} ${f}px ` + P.css("--sans"); if (ctx.measureText(text).width <= maxW) return text; }
    let t = text; while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
    return t + "…";
  }
  function wrap(text, x, y, maxW, lh) {
    let line = "";
    text.split(" ").forEach(w => { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = w; } else line = t; });
    if (line) ctx.fillText(line, x, y);
  }

  function runSims(k) {
    for (let j = 0; j < k && state.n < N; j++) {
      state.n++;
      const r = S.single(inp, state.n);            // seed = election number, as in the simulator
      const c = colOf(r.winner), i = cols.indexOf(c);
      if (!reduce && state.dots.length < 260 && (state.speed === 1 || Math.random() < 6 / state.speed)) {
        state.dots.push({ c, x: W / 2 + (Math.random() - 0.5) * 60, y: 30, tx: colX(i) + (Math.random() - 0.5) * 20, t: 0 });
      } else state.counts[c]++;
    }
  }
  function step() {
    if (state.playing) {
      runSims(state.speed);
      if (state.n >= N && !state.dots.length) finish();
    }
    state.dots.forEach(d => { d.t += 1 / 40; const e = d.t * d.t; d.x += (d.tx - d.x) * 0.12; d.y = 30 + (pileBottom() - pileH(d.c) - 30) * Math.min(1, e); });
    const landed = state.dots.filter(d => d.t >= 1);
    landed.forEach(d => { state.counts[d.c]++; });
    state.dots = state.dots.filter(d => d.t < 1);
    document.getElementById("count").textContent = `Elections run: ${state.n.toLocaleString()} of ${N.toLocaleString()}`;
    draw();
    if (state.playing || state.dots.length) requestAnimationFrame(step);
  }
  function finish() {
    state.playing = false; document.getElementById("play").textContent = "Play";
    const g = state.counts[C[0].key];
    document.getElementById("watch-note").textContent =
      `${C[0].short} won ${g.toLocaleString()} of these ${N.toLocaleString()} elections (${(100 * g / N).toFixed(1)}%). The forecast page says ${P.chance(C[0].p_win)}: ` +
      "it runs the same model in Python with different random draws, so the two land a few tenths apart. That gap is what 10,000 simulations' worth of chance looks like.";
  }
  document.getElementById("play").addEventListener("click", () => {
    if (state.n >= N) return;
    state.playing = !state.playing;
    document.getElementById("play").textContent = state.playing ? "Pause" : "Play";
    if (state.playing && reduce) {                 // no falling dots: fill the piles in chunks
      const chunk = () => { runSims(400); draw(); document.getElementById("count").textContent = `Elections run: ${state.n.toLocaleString()} of ${N.toLocaleString()}`; if (state.n < N && state.playing) setTimeout(chunk, 0); else finish(); };
      chunk();
    } else if (state.playing) requestAnimationFrame(step);
  });
  document.getElementById("reset").addEventListener("click", () => {
    state.playing = false; state.n = 0; state.dots = []; cols.forEach(c => { state.counts[c] = 0; });
    document.getElementById("play").textContent = "Play"; document.getElementById("watch-note").textContent = ""; document.getElementById("count").textContent = ""; draw();
  });
  window.addEventListener("resize", size);
  window.addEventListener("themechange", draw);
  size();

  // --- why the ranges are wide: the calibrated miss for a 35% candidate in the September poll
  const bandEl = document.getElementById("band");
  let bandNoted = false;
  P.responsive(function band() {
    const el = bandEl;
    const cal = M.calibration, days = SIM.daysBetween(M.poll.end, M.election_day), u = M.poll.undecided / 100;
    const sd = Math.sqrt(cal.A * cal.A + cal.B * cal.B * days / 30 + cal.C * cal.C * u);
    const p = 0.35, lo = 1 / (1 + Math.exp(-(Math.log(p / (1 - p)) - 1.2816 * sd))), hi = 1 / (1 + Math.exp(-(Math.log(p / (1 - p)) + 1.2816 * sd)));
    const W = el.clientWidth || 600, x = v => 10 + (W - 20) * v / 0.8;
    el.innerHTML = "";
    const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg");
    s.setAttribute("width", W); s.setAttribute("height", 90); s.setAttribute("role", "img");
    s.setAttribute("aria-label", `A candidate polling 35% could plausibly finish between ${Math.round(lo * 100)}% and ${Math.round(hi * 100)}%`);
    const add = (tag, at, text) => { const e = document.createElementNS(ns, tag); Object.entries(at).forEach(([k, v]) => e.setAttribute(k, v)); if (text) e.textContent = text; s.appendChild(e); return e; };
    add("rect", { x: x(lo), y: 30, width: x(hi) - x(lo), height: 22, fill: P.css("--s1"), opacity: 0.25 });
    add("line", { x1: x(p), x2: x(p), y1: 24, y2: 58, stroke: P.css("--s1"), "stroke-width": 3 });
    add("text", { x: x(p), y: 18, "text-anchor": "middle", "font-weight": 700, fill: P.css("--ink"), "font-size": 13 }, "Polling 35%");
    add("text", { x: x(lo), y: 74, "text-anchor": "middle", fill: P.css("--ink-2"), "font-size": 12 }, Math.round(lo * 100) + "%");
    add("text", { x: x(hi), y: 74, "text-anchor": "middle", fill: P.css("--ink-2"), "font-size": 12 }, Math.round(hi * 100) + "%");
    [0, 0.2, 0.4, 0.6, 0.8].forEach(v => add("text", { x: x(v), y: 88, "text-anchor": v === 0 ? "start" : v === 0.8 ? "end" : "middle", fill: P.css("--ink-2"), "font-size": 11 }, (v * 100) + "%"));
    el.appendChild(s);
    if (bandNoted) return;
    bandNoted = true;
    const note = document.createElement("p"); note.className = "note";
    note.textContent = `The shaded band is where 80% of outcomes fall, using the error rate the model fitted on 41 polls of Chicago's 2019 and 2023 races: a poll ${days} days out with ${Math.round(u * 100)}% undecided.`;
    el.after(note);
  });
})();
