// Data center power tool. All inputs come from data/datacenter.json (built by portfolio/datacenter.py from EIA data).
(async function () {
  "use strict";
  const EMBED = document.body.classList.contains("embed");
  const BASE = EMBED ? "../" : "";
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  // Height of the content itself (not documentElement.scrollHeight, which never drops below the iframe's current height).
  const contentHeight = () => { const main = document.querySelector("main"); return main ? Math.ceil(main.getBoundingClientRect().bottom + window.scrollY) : document.documentElement.scrollHeight; };
  let lastH = 0;
  const resize = () => { if (!EMBED || window.parent === window) return; const h = contentHeight(); if (h === lastH) return; lastH = h; window.parent.postMessage({ type: "datacenter-height", height: h }, "*"); };

  let D;
  try {
    const r = await fetch(BASE + "data/datacenter.json", { cache: "no-cache" });
    if (!r.ok) throw new Error("datacenter.json: " + r.status);
    D = await r.json();
  } catch (e) { $("dc-app").replaceChildren(el("p", "callout", "The tool could not load its data (" + e.message + ").")); return; }

  const REG = Object.fromEntries(D.regions.map(r => [r.id, r]));
  const MIN = 10, MAX = 5000;
  const state = { mw: 2000, lf: Math.round(D.context.load_factor_default * 100), region: "util:Entergy Louisiana", pue: D.context.pue_industry };

  // a scenario lives in the address (#mw=300&lf=80&r=util:...), so a link reopens it
  const hashState = () => "mw=" + state.mw + "&lf=" + state.lf + "&r=" + encodeURIComponent(state.region);
  if (!EMBED) {
    const q = new URLSearchParams(location.hash.slice(1));
    const mw = +q.get("mw"), l = +q.get("lf"), r = q.get("r");
    if (mw > 0 && mw <= 10000) state.mw = Math.round(mw);
    if (l >= 40 && l <= 98) state.lf = Math.round(l);
    if (r && REG[r]) state.region = r;
  }

  // --- number formatting
  const fmtInt = v => Math.round(v).toLocaleString("en-US");
  const fmtMW = v => v >= 1000 ? (v / 1000).toLocaleString("en-US", { maximumFractionDigits: v >= 10000 ? 0 : 1 }) + " GW" : fmtInt(v) + " MW";
  const fmtEnergy = mwh => mwh >= 1e6 ? (mwh / 1e6).toFixed(mwh >= 1e7 ? 0 : 1) + " TWh" : fmtInt(mwh / 1000) + " GWh";
  const fmtHomes = n => n >= 1e6 ? (n / 1e6).toFixed(1) + " million" : n >= 1e4 ? fmtInt(Math.round(n / 1000) * 1000) : fmtInt(Math.round(n / 100) * 100);
  const fmtPct = v => v >= 10 ? Math.round(v) + "%" : v >= 1 ? v.toFixed(1) + "%" : v >= 0.1 ? v.toFixed(2) + "%" : "<0.1%";
  const toSlider = mw => Math.round(1000 * Math.log(mw / MIN) / Math.log(MAX / MIN));
  const fromSlider = v => { const mw = MIN * Math.pow(MAX / MIN, v / 1000); return mw >= 1000 ? Math.round(mw / 50) * 50 : mw >= 100 ? Math.round(mw / 10) * 10 : Math.round(mw); };

  // --- controls
  const presets = $("dc-presets");
  D.presets.forEach(p => {
    const b = el("button", "", p.label + " · " + fmtMW(p.mw)); b.type = "button"; b.dataset.id = p.id; b.title = p.note;
    b.addEventListener("click", () => { state.mw = p.mw; state.region = p.region; syncControls(); render(); });
    presets.appendChild(b);
  });
  const sel = $("region");
  [["Utilities", "utility"], ["States", "state"]].forEach(([name, kind]) => {
    const g = document.createElement("optgroup"); g.label = name;
    D.regions.filter(r => r.kind === kind).forEach(r => { const o = el("option", "", r.label); o.value = r.id; g.appendChild(o); });
    sel.appendChild(g);
  });
  sel.addEventListener("change", () => { state.region = sel.value; render(); });

  const mwIn = $("mw"), mwRange = $("mw-range"), itIn = $("it"), lf = $("lf");
  mwIn.addEventListener("input", () => { const v = +mwIn.value; if (v > 0) { state.mw = Math.min(v, 10000); mwRange.value = toSlider(Math.max(MIN, Math.min(state.mw, MAX))); itIn.value = Math.round(state.mw / state.pue); render(); } });
  mwRange.addEventListener("input", () => { state.mw = fromSlider(+mwRange.value); mwIn.value = state.mw; itIn.value = Math.round(state.mw / state.pue); render(); });
  // on leaving the field, show the value actually used: capped at 10 GW, and the last good value if it was emptied or zero
  mwIn.addEventListener("change", () => { const v = +mwIn.value; if (!(v > 0) || v > 10000) mwIn.value = state.mw; });
  itIn.addEventListener("input", () => { const v = +itIn.value; if (v > 0) { state.mw = Math.round(v * state.pue); mwIn.value = state.mw; mwRange.value = toSlider(Math.max(MIN, Math.min(state.mw, MAX))); render(); } });
  lf.addEventListener("input", () => { state.lf = +lf.value; $("lf-out").textContent = state.lf + "%"; render(); });
  const pueSeg = $("pue");
  [[D.context.pue_hyperscale, "PUE 1.1, hyperscale"], [D.context.pue_industry, "PUE " + D.context.pue_industry + ", industry average"]].forEach(([v, t]) => {
    const b = el("button", "", t); b.type = "button"; b.setAttribute("aria-pressed", String(v === state.pue));
    b.addEventListener("click", () => {
      state.pue = v; pueSeg.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      const it = +itIn.value; if (it > 0) { state.mw = Math.round(it * v); mwIn.value = state.mw; mwRange.value = toSlider(Math.max(MIN, Math.min(state.mw, MAX))); render(); }
    });
    pueSeg.appendChild(b);
  });

  function syncControls() {
    mwIn.value = state.mw; mwRange.value = toSlider(Math.max(MIN, Math.min(state.mw, MAX)));
    itIn.value = Math.round(state.mw / state.pue);
    lf.value = state.lf; $("lf-out").textContent = state.lf + "%";
    sel.value = state.region;
    presets.querySelectorAll("button").forEach(b => {
      const p = D.presets.find(x => x.id === b.dataset.id);
      b.setAttribute("aria-pressed", String(p.mw === state.mw && p.region === state.region));
    });
  }

  // --- results
  function render() {
    const R = REG[state.region];
    const avgMW = state.mw * state.lf / 100;
    const mwh = avgMW * 8760;
    const homes = mwh * 1000 / R.state_res_kwh;
    const share = 100 * mwh / (R.twh * 1e6);
    const usDC = 100 * mwh / (D.context.us_datacenter_twh_2023 * 1e6);
    const stateName = (D.regions.find(r => r.id === "state:" + R.state) || {}).label || R.state;
    presets.querySelectorAll("button").forEach(b => {
      const p = D.presets.find(x => x.id === b.dataset.id);
      b.setAttribute("aria-pressed", String(p.mw === state.mw && p.region === state.region));
    });

    const whose = R.kind === "utility" ? `what ${R.label} delivered` : `what ${stateName} used`;
    const shareTxt = share > 100 ? `more than ${whose} in ${D.year} (${fmtPct(share)})` : `${fmtPct(share)} of ${whose} in ${D.year}`;
    $("headline").textContent = `Running at ${state.lf}% of a ${fmtMW(state.mw)} peak, it would use ${fmtEnergy(mwh)} a year: as much electricity as ${fmtHomes(homes)} ${stateName} homes, and ${shareTxt}.`;

    const tiles = $("dc-tiles"); tiles.replaceChildren();
    [[fmtEnergy(mwh), "a year, at an average draw of " + fmtMW(avgMW)],
     [fmtHomes(homes), `${stateName} homes' worth (${fmtInt(R.state_res_kwh)} kWh each a year)`],
     [fmtPct(share), `of ${R.kind === "utility" ? R.label + "'s" : stateName + "'s"} ${D.year} sales (${R.twh.toFixed(1)} TWh)`],
     [fmtPct(usDC), `of what every U.S. data center used in 2023 (${D.context.us_datacenter_twh_2023} TWh)`]]
      .forEach(([v, l]) => { const t = el("div", "tile"); t.append(el("div", "v", v), el("div", "l", l)); tiles.appendChild(t); });

    // share of sales
    if ($("share-h")) $("share-h").textContent = R.kind === "utility" ? `Against ${R.label.replace(/ \(.*\)$/, "")}'s sales` : `Against ${stateName}'s electricity use`;
    $("share-dek").textContent = R.kind === "utility"
      ? `${R.label} delivered ${R.twh.toFixed(1)} TWh to customers in ${D.year}, including any who buy their power from another supplier over its wires. The red is this data center's year.`
      : `${stateName}'s retail electricity sales in ${D.year} were ${R.twh.toFixed(1)} TWh. The red is this data center's year.`;
    const box = $("share"); box.replaceChildren();
    const track = el("div", "track"); const fill = el("i");
    const top = Math.max(R.twh * 1e6, mwh);
    fill.style.width = (100 * mwh / top) + "%";
    track.appendChild(fill);
    if (mwh > R.twh * 1e6) { const mark = el("b"); mark.style.cssText = `position:absolute;top:-4px;bottom:-4px;left:${100 * R.twh * 1e6 / top}%;border-left:2px solid var(--ink)`; track.appendChild(mark); }
    const lab = el("div", "lab");
    const l1 = el("span"); l1.append(el("b", "", fmtEnergy(mwh)), document.createTextNode(" this data center"));
    const l2 = el("span"); l2.append(document.createTextNode((R.kind === "utility" ? R.label : stateName) + " in " + D.year + ": "), el("b", "", R.twh.toFixed(1) + " TWh"));
    lab.append(l1, l2);
    box.append(track, lab);
    if (mwh > R.twh * 1e6) box.appendChild(el("p", "note", "The black line marks the utility's whole year of sales; this data center alone would use more."));

    // supply
    const sup = $("supply"); sup.replaceChildren();
    const need = D.tech.map(t => ({ ...t, mw: avgMW / t.cf }));
    const maxNeed = Math.max(...need.map(t => t.mw));
    need.forEach(t => {
      const row = el("div", "row");
      const name = el("span", "", t.label); name.appendChild(el("small", "", `${Math.round(t.cf * 100)}% capacity factor` + (t.note ? `, ${t.note}` : "")));
      const bar = el("span", "bar"); const f = el("i"); f.style.width = (100 * t.mw / maxNeed) + "%"; bar.appendChild(f);
      const n = el("span", "n", fmtMW(t.mw)); n.appendChild(el("small", "", (t.mw / state.mw).toFixed(1) + "× the peak"));
      row.append(name, bar, n); sup.appendChild(row);
    });

    // energy vs capacity
    const solar = need.find(t => t.id === "solar");
    const cap = $("capacity-note"); cap.replaceChildren();
    cap.appendChild(el("p", "", `The grid has to meet this campus's ${fmtMW(state.mw)} peak in every hour it runs, not just its total for the year. Utilities plan for their highest hour of demand plus a reserve margin, so for a load like this the binding question is firm capacity, not energy.`));
    cap.appendChild(el("p", "", `${fmtMW(solar.mw)} of solar panels would make as much electricity over a year, but nothing at night, and wind's output moves with the weather. Serving a flat load around the clock with them takes storage or firm generation alongside, and grid operators count solar and wind for only part of their nameplate when they plan for the peak, while gas, nuclear and batteries count for most of theirs. That gap between energy and accredited capacity is why the largest AI campuses are being served with new gas plants as well as renewables.`));
    const p3 = el("p");
    const link = (t, u) => { const a = el("a", "", t); a.href = u; return a; };
    p3.append(document.createTextNode("Whether other customers' bills go up depends on rate design: who pays for the new plants and wires, and whether the data center's contract covers them. For Meta's Louisiana campus, Entergy Louisiana's agreement pairs more than 5 GW of new gas generation with up to 2.5 GW of new solar ("),
      link("Tom's Hardware", "https://www.tomshardware.com/tech-industry/data-centers/meta-expands-colossal-hyperion-ai-supercluster-plans-to-5gw-pushes-louisiana-investment-past-usd50-billion-as-ai-race-accelerates-says-it-plans-to-invest-over-usd1-billion-in-local-infrastructure-improvements"),
      document.createTextNode("), and Entergy says Meta pays its full cost of service ("),
      link("Tom's Hardware", "https://www.tomshardware.com/tech-industry/artificial-intelligence/meta-will-fund-seven-new-gas-plants-to-power-its-7gw-louisiana-data-center"),
      document.createTextNode("). Regulators still have to approve most of those plants."));
    cap.appendChild(p3);
    if (!EMBED) history.replaceState(null, "", "#" + hashState());
    resize();
  }

  // sources
  const ul = $("sources");
  if (ul) {
    D.sources.forEach(s => { const li = el("li"); const a = el("a", "", s.label); a.href = s.url; li.appendChild(a); ul.appendChild(li); });
    D.presets.filter(p => p.source).forEach(p => { const li = el("li"); const a = el("a", "", p.label + ": " + p.note); a.href = p.source; li.appendChild(a); ul.appendChild(li); });
  }

  syncControls();
  render();
  if (window.P && P.chartFoot) {
    const src = i => ({ label: D.sources[i].label.split(":")[0], url: D.sources[i].url });
    const link = () => location.href.split("#")[0] + "#" + hashState();
    const after = id => { const f = el("div"); $(id).after(f); return f; };
    P.chartFoot(after("share"), { id: "share", link, sources: [src(0)],
      csv: () => [["region", "kind", "sales_twh_" + D.year]].concat(D.regions.map(r => [r.label, r.kind, r.twh])) });
    P.chartFoot(after("supply"), { id: "supply", link, sources: [src(1)],
      csv: () => [["technology", "capacity_factor", "mw_needed_for_this_data_center"]].concat(D.tech.map(t => [t.label, t.cf, Math.round(state.mw * state.lf / 100 / t.cf)])) });
  }
  window.addEventListener("load", resize);
  if (window.ResizeObserver && document.querySelector("main")) new ResizeObserver(resize).observe(document.querySelector("main"));
  document.addEventListener("toggle", resize, true);
})();
