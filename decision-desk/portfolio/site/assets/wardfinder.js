// "Find your ward": type a neighborhood or ward number, use your location, or click the map, and get a
// plain-language card for that ward. Shared by the forecast page and the simulator.
// P.wardFinder(host, { wards, places, geo, name, short, color, extra }) -> { select(ward) }
//   wards   forecast ward rows (chicago_forecast.json .wards)
//   places  chicago_places.json
//   geo     chicago_wards.geojson (lon/lat), for "use my location"
//   name(k), short(k), color(k)  candidate key -> full name, short name, CSS color
//   extra(ward) optional: returns a DOM node or null, added at the end of the card (the simulator's own result)
(function () {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const list = arr => arr.length < 3 ? arr.join(" and ") : arr.slice(0, -1).join(", ") + " and " + arr[arr.length - 1];
  const round100 = n => (Math.round(n / 100) * 100).toLocaleString("en-US");

  // Everyday neighborhood names that aren't official community areas -> the community area they sit in
  const ALIASES = {
    "Wicker Park": "West Town", "Ukrainian Village": "West Town", "Noble Square": "West Town", "East Village": "West Town",
    "Bucktown": "Logan Square", "Wrigleyville": "Lake View", "Boystown": "Lake View", "Northalsted": "Lake View",
    "Roscoe Village": "North Center", "Andersonville": "Edgewater", "Ravenswood": "Lincoln Square",
    "Pilsen": "Lower West Side", "Little Village": "South Lawndale", "Chinatown": "Armour Square",
    "Bronzeville": "Douglas", "Back of the Yards": "New City", "Canaryville": "New City",
    "Streeterville": "Near North Side", "River North": "Near North Side", "Gold Coast": "Near North Side",
    "Old Town": "Near North Side", "West Loop": "Near West Side", "Fulton Market": "Near West Side",
    "Little Italy": "Near West Side", "University Village": "Near West Side", "South Loop": "Near South Side",
    "Printer's Row": "Loop", "Sauganash": "Forest Glen", "Galewood": "Austin",
    "Marquette Park": "Chicago Lawn", "Jackson Park Highlands": "South Shore",
    "Ravenswood Manor": "Albany Park", "Mayfair": "Albany Park",   };

  // planar point-in-polygon on lon/lat rings; fine at city scale
  function inRing(pt, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function wardAt(geo, lon, lat) {
    for (const f of geo.features) if (f.geometry.coordinates.some(poly => inRing([lon, lat], poly[0]))) return f.properties.ward;
    return null;
  }

  function wardFinder(host, o) {
    const byWard = Object.fromEntries(o.wards.map(w => [w.ward, w]));
    const byArea = Object.fromEntries(o.places.areas.map(a => [a.name.toLowerCase(), a]));
    const id = "wf-" + Math.random().toString(36).slice(2, 7);

    const form = el("form", "wf-form"); form.setAttribute("role", "search");
    const lab = el("label", "wf-label", "Your neighborhood or ward"); lab.htmlFor = id + "-in";
    const input = el("input"); input.id = id + "-in"; input.type = "text"; input.autocomplete = "off";
    input.placeholder = "e.g. Logan Square, Wicker Park, or 44"; input.setAttribute("list", id + "-dl");
    const dl = el("datalist"); dl.id = id + "-dl";
    o.places.areas.forEach(a => dl.appendChild(new Option(a.name)));
    Object.keys(ALIASES).filter(n => !byArea[n.toLowerCase()]).forEach(n => dl.appendChild(new Option(n)));
    const alias = Object.fromEntries(Object.entries(ALIASES).map(([k, v]) => [k.toLowerCase(), [k, v]]));
    for (let w = 1; w <= 50; w++) dl.appendChild(new Option("Ward " + w));
    const go = el("button", "wf-btn primary", "Show me"); go.type = "submit";
    const loc = el("button", "wf-btn", "Use my location"); loc.type = "button";
    const row = el("div", "wf-row"); row.append(input, go, loc);
    const hint = el("p", "wf-hint meta", "Or click a ward on the map. Your location, if you share it, is used only in your browser and never sent anywhere.");
    form.append(lab, row, dl, hint);
    const splits = el("div", "wf-splits"); splits.setAttribute("aria-live", "polite");
    const card = el("div", "wf-card"); card.setAttribute("aria-live", "polite"); card.hidden = true;
    host.append(form, splits, card);

    function resolve(text) {
      const t = text.trim().toLowerCase().replace(/^the\s+/, "");
      if (!t) return;
      const m = t.match(/^(?:ward\s*)?(\d{1,2})(?:st|nd|rd|th)?(?:\s*ward)?$/);
      if (m && byWard[+m[1]]) { splits.replaceChildren(); select(+m[1]); return; }
      if (!byArea[t] && alias[t]) { showArea(byArea[alias[t][1].toLowerCase()], alias[t][0]); return; }
      let a = byArea[t] || o.places.areas.find(x => x.name.toLowerCase().startsWith(t))
        || o.places.areas.find(x => x.name.toLowerCase().includes(t));
      if (!a && t === "lakeview") a = byArea["lake view"];
      if (!a && t === "ohare") a = byArea["o'hare"];
      if (!a) { splits.replaceChildren(el("p", "wf-miss", `No Chicago neighborhood or ward matches “${text.trim()}”. Try one of the 77 community areas (Uptown, Austin, Bridgeport), a familiar name like Pilsen or Wicker Park, or a number from 1 to 50.`)); card.hidden = true; return; }
      showArea(a);
    }

    function showArea(a, via) {
      splits.replaceChildren();
      const lead = via ? `${via} is part of ${a.name}, which` : a.name;
      if (a.wards.length > 1) {
        const p = el("p", "wf-split-note");
        p.append(`${lead} is split among ${a.wards.length} wards. Pick yours (share of the neighborhood's land): `);
        a.wards.forEach(([w, s], i) => {
          const b = el("button", "wf-chip", `Ward ${w} · ${s}%`); b.type = "button";
          b.addEventListener("click", () => { mark(b); select(w); });
          p.append(b, " ");
        });
        splits.appendChild(p);
        mark(p.querySelector(".wf-chip"));
      } else if (via) splits.appendChild(el("p", "wf-split-note", `${via} is part of ${a.name}, all in Ward ${a.wards[0][0]}.`));
      select(a.wards[0][0]);
    }
    function mark(b) { splits.querySelectorAll(".wf-chip").forEach(x => x.setAttribute("aria-pressed", x === b ? "true" : "false")); }

    function select(ward, fromMap) {
      const w = byWard[ward]; if (!w) return;
      if (fromMap) { splits.replaceChildren(); input.value = "Ward " + ward; }
      card.hidden = false; card.replaceChildren();
      const areas = (o.places.wards[String(ward)] || []);
      const h = el("h3", "wf-title", `Ward ${ward}`);
      const sub = el("p", "wf-sub meta", areas.length ? (areas[0][1] >= 80 ? `Almost all in ${areas[0][0]}` :
        `Covers parts of ${list(areas.slice(0, 4).map(x => x[0]))}`) : "");
      card.append(h, sub);

      // who leads, as 100 simulated elections
      const probs = Object.entries(w.lead_probs).sort((x, y) => y[1] - x[1]);
      const [k1, p1] = probs[0];
      const big = el("p", "wf-big");
      const nm = el("strong", "", o.name(k1)); nm.style.color = o.color(k1);
      big.append(nm, ` finishes first here in about ${Math.round(p1)} of every 100 simulated elections.`);
      card.appendChild(big);
      const bar = el("div", "wf-bar"); bar.setAttribute("role", "img");
      let rest = 100;
      const label = [];
      probs.forEach(([k, p]) => { const s = el("span"); s.style.width = p + "%"; s.style.background = o.color(k); s.title = `${o.short(k)} ${Math.round(p)}%`; bar.appendChild(s); rest -= p; label.push(`${o.short(k)} ${Math.round(p)}`); });
      if (rest > 0.5) { const s = el("span"); s.style.width = rest + "%"; s.style.background = P.css("--other"); s.title = `Someone else ${Math.round(rest)}%`; bar.appendChild(s); label.push(`someone else ${Math.round(rest)}`); }
      bar.setAttribute("aria-label", "Out of 100 simulated elections, who finishes first in this ward: " + label.join(", "));
      const key = el("p", "wf-key meta", "Out of 100: " + label.join(" · "));
      card.append(bar, key);

      const shares = Object.entries(w.median_share).slice(0, 3).map(([k, v]) => `${o.short(k)} ${v}%`);
      const dl = el("dl", "wf-facts");
      const fact = (t, d) => { dl.append(el("dt", "", t), el("dd", "", d)); };
      fact("A typical result", `${list(shares)} of the first-round vote. In a field this big, a third of the vote can win a ward.`);
      fact("In 2023", `Brandon Johnson won ${w.johnson_runoff_2023}% here in the runoff against Paul Vallas, ${w.johnson_runoff_2023 >= 50 ? "a Johnson ward" : "a Vallas ward"}. About ${round100(w.turnout_2023)} votes were counted here on election night.`);
      fact("Its bloc", `${w.bloc}: wards that voted alike in 2023. The model expects them to move together, so a surprise here usually means a surprise across the bloc.`);
      card.appendChild(dl);
      if (o.extra) { const x = o.extra(ward); if (x) card.appendChild(x); }
      card.appendChild(el("p", "wf-note meta", "Wards are the new map the 2027 election uses. Neighborhoods are the city's 77 official community areas, matched to wards by land area, not by people. Source: City of Chicago data portal."));
      if (o.onSelect) o.onSelect(ward);
    }

    form.addEventListener("submit", ev => { ev.preventDefault(); resolve(input.value); });
    input.addEventListener("change", () => { if (input.value && dl.querySelector(`option[value="${CSS.escape(input.value)}"]`)) resolve(input.value); });
    if (!("geolocation" in navigator) || !o.geo) loc.hidden = true;
    loc.addEventListener("click", () => {
      loc.disabled = true; loc.textContent = "Finding you…";
      navigator.geolocation.getCurrentPosition(pos => {
        loc.disabled = false; loc.textContent = "Use my location";
        const w = wardAt(o.geo, pos.coords.longitude, pos.coords.latitude);
        if (w) { select(w, true); }
        else { splits.replaceChildren(el("p", "wf-miss", "That location doesn't look like it's inside Chicago. Type a neighborhood or ward instead.")); card.hidden = true; }
      }, () => {
        loc.disabled = false; loc.textContent = "Use my location";
        splits.replaceChildren(el("p", "wf-miss", "Your browser didn't share a location. Type a neighborhood or ward instead."));
      }, { timeout: 10000, maximumAge: 600000 });
    });
    return { select };
  }
  window.P = window.P || {};
  window.P.wardFinder = wardFinder;
})();
