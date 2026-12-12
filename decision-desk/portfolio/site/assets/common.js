// Shared by every page: header, theme toggle, data loading, tooltip, formatting, colours.
(function () {
  "use strict";
  const PAGES = [
    ["index.html", "Home"], ["simulator.html", "Chicago simulator"], ["datacenter.html", "Data center power"],
    ["chicago.html", "Chicago forecast"], ["midterm.html", "2026 scorecard"], ["worldcup.html", "World Cup"],
    ["methods.html", "Methods"], ["projects.html", "Projects"],
  ];

  function store(key, value) {
    try { if (value === undefined) return localStorage.getItem(key); localStorage.setItem(key, value); } catch (e) { return null; }
    return null;
  }

  function applyTheme(t) {
    if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
    else document.documentElement.removeAttribute("data-theme");
  }
  applyTheme(store("theme"));

  function currentTheme() {
    const set = document.documentElement.getAttribute("data-theme");
    if (set) return set;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  // Links shown in the footer. LinkedIn is left empty until Anthony adds his profile URL here.
  const LINKS = {
    github: "https://github.com/AnthonyAnchovy",
    code: "https://github.com/AnthonyAnchovy/TDC_Election_Bot/tree/main/decision-desk/portfolio",
    linkedin: "",
  };

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function header() {
    const here = location.pathname.split("/").pop() || "index.html";
    const head = el("header", "site-head");

    const top = el("div", "wrap top");
    const brand = el("a", "brand"); brand.href = "index.html";
    brand.append(el("span", "name", "Anthony Oliveira"), el("span", "tag", "Elections, data and interactive graphics, from Chicago"));
    const date = el("div", "dateline", new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" }));
    top.append(brand, date);

    const bar = el("div", "bar");
    const wrap = el("div", "wrap");
    const nav = el("nav", "nav"); nav.setAttribute("aria-label", "Pages");
    PAGES.forEach(([href, name]) => {
      const a = el("a", "", name); a.href = href;
      if (href === here) a.setAttribute("aria-current", "page");
      nav.appendChild(a);
    });
    const btn = el("button", "theme-toggle"); btn.type = "button";
    const label = () => { btn.textContent = currentTheme() === "dark" ? "Light mode" : "Dark mode"; };
    label();
    btn.addEventListener("click", () => {
      const next = currentTheme() === "dark" ? "light" : "dark";
      applyTheme(next); store("theme", next); label();
      window.dispatchEvent(new Event("themechange"));
    });
    wrap.append(nav, btn);
    bar.appendChild(wrap);
    head.append(top, bar);
    document.body.prepend(head);

    const foot = el("footer", "site-foot");
    const cols = el("div", "wrap cols");
    const c1 = el("div");
    c1.append(el("div", "mark", "Anthony Oliveira"),
      el("p", "", "Forecasts and interactive tools, built with Python and D3 and rebuilt from source data by one command. Every modeling choice is in the decision log."));
    const c2 = el("div"); c2.appendChild(el("h4", "", "On this site"));
    const ul2 = el("ul");
    PAGES.forEach(([href, name]) => { const li = el("li"); const a = el("a", "", name); a.href = href; li.appendChild(a); ul2.appendChild(li); });
    c2.appendChild(ul2);
    const c3 = el("div"); c3.appendChild(el("h4", "", "Elsewhere"));
    const ul3 = el("ul");
    [["GitHub", LINKS.github], ["This site's code", LINKS.code], ["LinkedIn", LINKS.linkedin]].forEach(([t, u]) => {
      if (!u) return;
      const li = el("li"); const a = el("a", "", t); a.href = u; li.appendChild(a); ul3.appendChild(li);
    });
    c3.appendChild(ul3);
    cols.append(c1, c2, c3);
    foot.appendChild(cols);
    document.body.appendChild(foot);
  }

  // --- tooltip: one per page, text set with textContent only
  let tip;
  function tooltip() {
    if (!tip) { tip = document.createElement("div"); tip.className = "tooltip"; tip.setAttribute("role", "status"); document.body.appendChild(tip); }
    return tip;
  }
  function showTip(evt, title, rows, sub) {
    const t = tooltip();
    t.replaceChildren();
    const h = document.createElement("div"); h.className = "t"; h.textContent = title; t.appendChild(h);
    (rows || []).forEach(r => {
      const row = document.createElement("div"); row.className = "row";
      const left = document.createElement("span");
      if (r.color) { const k = document.createElement("span"); k.className = "k"; k.style.background = r.color; left.appendChild(k); }
      left.appendChild(document.createTextNode(r.label));
      const v = document.createElement("b"); v.textContent = r.value;
      row.append(left, v); t.appendChild(row);
    });
    if (sub) { const s = document.createElement("div"); s.className = "sub"; s.textContent = sub; t.appendChild(s); }
    let x, y;
    if (evt && evt.clientX !== undefined && evt.type !== "focus") { x = evt.clientX; y = evt.clientY; }
    else { const b = evt.target.getBoundingClientRect(); x = b.left + b.width / 2; y = b.top; }
    t.classList.add("on");
    const w = t.offsetWidth, hgt = t.offsetHeight;
    let left = x + 14, top = y + 14;
    if (left + w > window.innerWidth - 8) left = x - w - 14;
    if (top + hgt > window.innerHeight - 8) top = y - hgt - 14;
    t.style.left = Math.max(8, left) + "px"; t.style.top = Math.max(8, top) + "px";
  }
  function hideTip() { if (tip) tip.classList.remove("on"); }

  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  const pct = (v, d = 0) => (v === null || v === undefined || isNaN(v)) ? "—" : (v < 1 && v > 0 && d === 0 ? "<1" : v.toFixed(d)) + "%";
  const chance = v => v >= 99.5 ? ">99%" : v > 0 && v < 0.5 ? "<1%" : Math.round(v) + "%";
  const signed = (v, d = 1) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
  const marginTxt = v => v === null || v === undefined ? "—" : (v > 0 ? "D+" : v < 0 ? "R+" : "") + Math.abs(v).toFixed(1);

  async function data(name) {
    const r = await fetch("data/" + name, { cache: "no-cache" });
    if (!r.ok) throw new Error(name + ": " + r.status);
    return name.endsWith(".md") ? r.text() : r.json();
  }

  function fail(el, err) {
    const p = document.createElement("p"); p.className = "callout";
    p.textContent = "This chart could not load its data (" + err.message + "). If you opened the file directly, serve the folder over HTTP instead, e.g. python -m http.server.";
    el.replaceChildren(p);
  }

  // re-render on resize and theme change, debounced
  function responsive(fn) {
    let raf;
    const run = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fn); };
    window.addEventListener("resize", run);
    window.addEventListener("themechange", run);
    if (window.matchMedia) window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", run);
    fn();
  }

  // a "show as a table" block under a chart: rows of plain text
  function tableView(parent, headers, rows, summary) {
    const d = document.createElement("details"); d.className = "tableview";
    const s = document.createElement("summary"); s.textContent = summary || "Show the numbers as a table"; d.appendChild(s);
    const wrap = document.createElement("div"); wrap.className = "table-wrap";
    const t = document.createElement("table"); t.className = "data";
    const tr = document.createElement("tr");
    headers.forEach(h => { const th = document.createElement("th"); th.textContent = h; tr.appendChild(th); });
    const thead = document.createElement("thead"); thead.appendChild(tr); t.appendChild(thead);
    const tb = document.createElement("tbody");
    rows.forEach(r => { const row = document.createElement("tr"); r.forEach(c => { const td = document.createElement("td"); td.textContent = c; row.appendChild(td); }); tb.appendChild(row); });
    t.appendChild(tb); wrap.appendChild(t); d.appendChild(wrap); parent.appendChild(d);
    return d;
  }

  function segmented(parent, options, current, onPick, label) {
    const seg = document.createElement("div"); seg.className = "seg"; seg.setAttribute("role", "group");
    if (label) seg.setAttribute("aria-label", label);
    options.forEach(([key, text]) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = text;
      b.setAttribute("aria-pressed", String(key === current));
      b.addEventListener("click", () => {
        seg.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", "false"));
        b.setAttribute("aria-pressed", "true"); onPick(key);
      });
      seg.appendChild(b);
    });
    parent.appendChild(seg);
    return seg;
  }

  window.P = { header, showTip, hideTip, css, pct, chance, signed, marginTxt, data, fail, responsive, tableView, segmented };
  document.addEventListener("DOMContentLoaded", header);
})();
