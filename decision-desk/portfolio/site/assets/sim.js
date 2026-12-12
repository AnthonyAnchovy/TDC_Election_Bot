// Chicago 2027 mayoral simulator: the forecast's Monte Carlo (steps 3-8 of portfolio/chicago_model.py), in the
// browser. Every input comes from data/chicago_sim.json, which portfolio/chicago_sim.py builds with the same
// functions the Python model uses. Works in a page, a Web Worker and Node (the test runs it there).
(function (root) {
  "use strict";

  // --- random numbers: a seeded generator, so a simulation can be pulled again by its number
  function rng(seed) {
    let a = seed >>> 0;
    const u = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let spare = null;
    const normal = () => {
      if (spare !== null) { const s = spare; spare = null; return s; }
      let x, y, r;
      do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0);
      const m = Math.sqrt(-2 * Math.log(r) / r);
      spare = y * m; return x * m;
    };
    const gamma = shape => {                       // Marsaglia and Tsang; boosted for shape < 1
      if (shape < 1) return gamma(shape + 1) * Math.pow(u(), 1 / shape);
      const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
      for (;;) {
        let x, v;
        do { x = normal(); v = 1 + c * x; } while (v <= 0);
        v = v * v * v;
        const uu = u();
        if (uu < 1 - 0.0331 * x * x * x * x) return d * v;
        if (Math.log(uu) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
      }
    };
    return { u, normal, gamma };
  }

  function softmaxInPlace(v) {
    let m = -Infinity;
    for (let i = 0; i < v.length; i++) if (v[i] > m) m = v[i];
    let s = 0;
    for (let i = 0; i < v.length; i++) { v[i] = Math.exp(v[i] - m); s += v[i]; }
    for (let i = 0; i < v.length; i++) v[i] /= s;
    return v;
  }

  function daysBetween(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }

  // --- step 3: a poll (shares of all respondents, in %) blended with the fundamentals prior, as chicago_model does
  // for a single poll. Candidates the poll names get the poll's weight; the rest are left to the prior.
  function combine(M, poll, pollEnd) {
    const C = M.keys.length, prior = M.prior;
    const v = new Array(C).fill(0), named = new Array(C).fill(false);
    M.keys.forEach((k, i) => { if (poll.shares[k] !== undefined && poll.shares[k] !== null) { v[i] = +poll.shares[k]; named[i] = true; } });
    const rest = []; for (let i = 0; i < C; i++) if (!named[i]) rest.push(i);
    if (rest.length) {
      const pu = rest.reduce((s, i) => s + prior[i], 0);
      if (poll.other > 0) rest.forEach(i => { v[i] = poll.other * prior[i] / pu; });
      else { const tot = v.reduce((s, x) => s + x, 0); rest.forEach(i => { v[i] = tot * pu / (1 - pu) * prior[i] / pu; }); }
    }
    for (let i = 0; i < C; i++) v[i] = Math.max(v[i], 0.05);
    const tot = v.reduce((s, x) => s + x, 0);
    const days = Math.max(daysBetween(pollEnd, M.election_day), 0);
    const cal = M.calibration;
    const sdPoll = Math.sqrt(cal.A * cal.A + cal.B * cal.B * days / 30);
    const center = new Array(C), sd = new Array(C);
    for (let i = 0; i < C; i++) {
      const sp = named[i] ? sdPoll : sdPoll * 10;
      const pp = 1 / (sp * sp), p0 = 1 / (M.prior_sd * M.prior_sd);
      center[i] = (Math.log(v[i] / tot) * pp + Math.log(prior[i]) * p0) / (pp + p0);
      sd[i] = Math.sqrt(1 / (pp + p0));
    }
    softmaxInPlace(center);
    return { center, sd, undecided: poll.undecided / 100, days };
  }

  // --- steps 4-8 for one simulated election. Returns everything the page can show about it.
  function makeSimulator(M) {
    const C = M.keys.length, W = M.wards.length, F = M.loadings[0].length;
    const tsum = M.turnout.reduce((s, x) => s + x, 0);
    const tw = M.turnout.map(t => t / tsum);
    const Tw = M.bloc.map(b => M.transfer[b]);            // [w][c][x]
    const s = Array.from({ length: C }, () => new Float64Array(W));
    const sAll = Array.from({ length: C }, () => new Float64Array(W));
    const eta = Array.from({ length: C }, () => new Float64Array(W));
    const theta = new Float64Array(C), city = new Float64Array(C), col = new Float64Array(C);

    function prepare(inp) {
      const cal = M.calibration, u = inp.undecided;
      let kappa = 1;
      if (u && cal.C > 0) { const pb = 0.15; kappa = Math.max(1, u * u / (cal.C * cal.C * u * pb * (1 - pb)) - 1); }
      const alpha = M.prior.map((p0, i) => Math.max(kappa * (M.undecided_prior_mix * p0 + (1 - M.undecided_prior_mix) * inp.center[i]), 1e-3));
      const has = M.loadings.map(r => r.some(x => x !== 0));
      const fsd = inp.sd.map((x, i) => has[i] ? x * Math.sqrt(M.factor_share) : 0);
      const isd = inp.sd.map((x, i) => has[i] ? x * Math.sqrt(1 - M.factor_share) : x);
      return { alpha, fsd, isd, kappa };
    }

    function one(inp, prep, R, detail) {
      // 4. undecided voters: a Dirichlet split leaning half on the prior
      const q = prep.alpha.map(a => R.gamma(a));
      const qs = q.reduce((a, b) => a + b, 0);
      const p = new Float64Array(C);
      for (let i = 0; i < C; i++) p[i] = (1 - inp.undecided) * inp.center[i] + inp.undecided * q[i] / qs;
      // 5. correlated error: five shared factors plus each candidate's own
      const f = []; for (let j = 0; j < F; j++) f.push(R.normal());
      for (let i = 0; i < C; i++) {
        let sh = 0; for (let j = 0; j < F; j++) sh += M.loadings[i][j] * f[j];
        p[i] = Math.log(Math.max(p[i], 1e-9)) + sh * prep.fsd[i] + R.normal() * prep.isd[i];
      }
      softmaxInPlace(p);
      // 6. ballot access
      const alive = inp.p_on.map(x => R.u() < x);
      // 7. wards: spread each citywide share over the wards so they add back up
      for (let i = 0; i < C; i++) {
        theta[i] = Math.log(Math.max(p[i], 1e-9));
        for (let w = 0; w < W; w++) eta[i][w] = M.lean[i][w] + R.normal() * M.ward_sd;
      }
      for (let it = 0; it <= 25; it++) {
        city.fill(0);
        for (let w = 0; w < W; w++) {
          for (let i = 0; i < C; i++) col[i] = theta[i] + eta[i][w];
          softmaxInPlace(col);
          for (let i = 0; i < C; i++) { sAll[i][w] = col[i]; city[i] += col[i] * tw[w]; }
        }
        if (it < 25) for (let i = 0; i < C; i++) theta[i] += Math.log(Math.max(p[i], 1e-9) / Math.max(city[i], 1e-12));
      }
      // voters of candidates off the ballot move to the others, ward by ward
      for (let i = 0; i < C; i++) for (let w = 0; w < W; w++) s[i][w] = alive[i] ? sAll[i][w] : 0;
      for (let c = 0; c < C; c++) {
        if (alive[c]) continue;
        for (let w = 0; w < W; w++) {
          const T = Tw[w][c]; let tot = 0;
          for (let x = 0; x < C; x++) if (alive[x]) tot += T[x];
          if (tot <= 0) continue;
          for (let x = 0; x < C; x++) if (alive[x]) s[x][w] += sAll[c][w] * T[x] / tot;
        }
      }
      city.fill(0);
      for (let i = 0; i < C; i++) for (let w = 0; w < W; w++) city[i] += s[i][w] * tw[w];
      // first round
      let a = 0, b = 1;
      if (city[b] > city[a]) { a = 1; b = 0; }
      for (let i = 2; i < C; i++) { if (city[i] > city[a]) { b = a; a = i; } else if (city[i] > city[b]) b = i; }
      const outright = city[a] > 0.5;
      // 8. runoff: everyone else's voters split by closeness and bloc appeal; some skip it
      let num = 0, den = 0;
      const wardA = detail ? new Array(W) : null;
      for (let w = 0; w < W; w++) {
        let vA = s[a][w], vB = s[b][w];
        for (let c = 0; c < C; c++) {
          if (c === a || c === b) continue;
          const rest = s[c][w] * (1 - M.exhaust);
          const tA = Tw[w][c][a], tB = Tw[w][c][b];
          const fr = tA / Math.max(tA + tB, 1e-12);
          vA += rest * fr; vB += rest * (1 - fr);
        }
        num += vA * tw[w]; den += (vA + vB) * tw[w];
        if (detail) wardA[w] = vA / (vA + vB);
      }
      let rA = num / den;
      rA = 1 / (1 + Math.exp(-(Math.log(rA / (1 - rA)) + R.normal() * M.runoff_sd)));
      const winner = outright || rA > 0.5 ? a : b;
      const res = { first: a, second: b, outright, runoffA: rA, winner, alive };
      if (detail) {
        res.city = Array.from(city);
        res.wardLeader = []; res.wardShares = [];
        for (let w = 0; w < W; w++) {
          let best = 0; for (let i = 1; i < C; i++) if (s[i][w] > s[best][w]) best = i;
          res.wardLeader.push(best);
          res.wardShares.push(Array.from({ length: C }, (_, i) => s[i][w]));
        }
        res.wardRunoffA = wardA;
      }
      return res;
    }

    // n simulations, summarized: chance of winning, finishing first, making the top two; runoff odds; pairings
    function many(inp, n, seed, progress) {
      const R = rng(seed), prep = prepare(inp);
      const win = new Float64Array(C), firstN = new Float64Array(C), top2 = new Float64Array(C);
      const pairs = new Map();
      let runoffs = 0;
      for (let k = 0; k < n; k++) {
        const r = one(inp, prep, R, false);
        win[r.winner]++; firstN[r.first]++; top2[r.first]++; top2[r.second]++;
        if (!r.outright) {
          runoffs++;
          const key = r.first < r.second ? r.first + "-" + r.second : r.second + "-" + r.first;
          const d = pairs.get(key) || [0, 0];
          d[0]++; if (r.winner === Math.min(r.first, r.second)) d[1]++;
          pairs.set(key, d);
        }
        if (progress && (k + 1) % 500 === 0) progress((k + 1) / n);
      }
      const pct = x => 100 * x / n;
      return {
        n, p_runoff: pct(runoffs),
        p_win: Array.from(win, pct), p_first: Array.from(firstN, pct), p_top2: Array.from(top2, pct),
        pairs: Array.from(pairs, ([key, d]) => { const [i, j] = key.split("-").map(Number); return { a: i, b: j, p: pct(d[0]), p_a_wins: 100 * d[1] / d[0] }; })
          .sort((x, y) => y.p - x.p).slice(0, 6),
      };
    }

    // simulation number k of a run with this seed, in full detail (same draws as many() would make for it)
    function single(inp, seed) {
      const R = rng(seed), prep = prepare(inp);
      return one(inp, prep, R, true);
    }

    return { many, single, prepare };
  }

  function official(M) { return { center: M.official.center, sd: M.official.sd, undecided: M.official.undecided, p_on: M.p_on }; }

  const API = { rng, combine, makeSimulator, official, daysBetween };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.SIM = API;
})(typeof self !== "undefined" ? self : this);
