// The gauge replay (author, 2026-11-04: "alr replay it is"): an element card's skill run again under the buffers on, hit
// by hit, so a buff fills her gauge faster, moves her Fallouts and is cut by the enemy as her own damage is. The build
// writes each row as a tape (x_engine.py primal: tape) and does the same run itself (sim with pcs); this is that run,
// and check_gauge_replay.js holds the two together before a page is written. The build inlines it into the X pages.
const GAUGE_REPLAY = (() => {
  const KINDS = ['atk_pct', 'atk_flat', 'aspd', 'atk_final_pct', 'def_down_flat', 'def_down_pct', 'res_down_flat', 'res_down_pct',
                 'def_ignore_flat', 'def_ignore_pct', 'res_ignore_flat', 'res_ignore_pct', 'dmg_taken',
                 'arts_taken', 'arts_dealt', 'arts_up'];   // buff-combo.js KINDS
  const K = Object.fromEntries(KINDS.map((k, i) => [k, i])), ZERO = KINDS.map(() => 0);
  const ln = (c, x) => c[0] + c[1] * x;            // a part written as a line in ATK: [at 0, per ATK]

  // one hit against the enemy {def, res, dr} under a piece's state s, with the operator's own RES cut rd {flat, pct}
  // (x_engine.py state_cut)
  function cutOf(E, rd, s) {
    rd = rd || {};
    const tk = 1 + s[K.dmg_taken];
    const d0 = Math.max(0, (E.def - s[K.def_down_flat]) * (1 - s[K.def_down_pct]));
    const dv = Math.max(0, (d0 - s[K.def_ignore_flat]) * (1 - s[K.def_ignore_pct]));
    const r0 = Math.min(100, Math.max(0, (E.res - ((rd.flat || 0) + s[K.res_down_flat])) * (1 - (rd.pct || 0)) * (1 - s[K.res_down_pct])));
    const rv = Math.max(0, (r0 - s[K.res_ignore_flat]) * (1 - s[K.res_ignore_pct]));
    return (v, ty) => ty === 'ele' ? v : ty === 'true' ? v * tk :
      (ty === 'phys' ? Math.max(v - dv, 0.05 * v) : Math.max(v * (1 - rv / 100), 0.05 * v) * (1 + s[K.arts_taken]) * (1 + s[K.arts_dealt]) * (1 + s[K.arts_up])) * (1 - E.dr) * tk;
  }

  // Fallout start times in [0, dur] (x_engine.py burst_times): the gauge fills from hits [[time, gauge]] and a steady
  // gps (a number, or a rate by time), builds nothing while bursting; `every`: one every `every` seconds
  function burstTimes(dur, lock, G, hits, gps, dt, pre, every) {
    if (every) { const out = []; for (let k = 0; k <= Math.floor(dur / every + 1e-9); k++) out.push(k * every); return out; }
    const h = hits.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const starts = pre ? [0] : [];
    let g = 0, until = pre ? lock : -1, i = 0, t = 0;
    const fn = typeof gps === 'function';
    while (t <= dur + 1e-9) {
      if (t >= until) {
        g += (fn ? gps(t) : gps) * dt;
        while (i < h.length && h[i][0] <= t + 1e-9) { g += h[i][1]; i++; }
        if (g >= G - 1e-9) { starts.push(Math.round(t * 100) / 100); g = 0; until = t + lock; }
      } else while (i < h.length && h[i][0] <= t + 1e-9) i++;
      t += dt;
    }
    return starts;
  }

  // a hit's parts at the ATK `a` it lands with: [[raw, type]], Elemental (the tape's lines in a)
  const partsAt = (P, a) => [P.m.map(([c0, c1, ty]) => [c0 + c1 * a, ty]), P.e[0] + P.e[1] * a];

  // one end of a row under the pieces pcs ([[end second or null, state]], buff-combo.js pieces) against the enemy E:
  // {main, ele, arts, dur, over, starts}, as x_engine.py sim with pcs
  function run(T, E, pcs) {
    pcs = pcs && pcs.length ? pcs : [[null, ZERO]];
    const kat = t => { for (let i = 0; i < pcs.length; i++) if (pcs[i][0] === null || t < pcs[i][0] - 1e-9) return i; return pcs.length - 1; };
    const S = pcs.map(p => p[1]);
    const faK = S.map(s => (T.fa + T.A * s[K.atk_pct] + s[K.atk_flat]) * (1 + s[K.atk_final_pct]));
    const cutK = S.map(s => cutOf(E, T.rd, s));
    const dur = T.dur, iv = T.iv, lock = T.lock;
    let hits = [];
    if (T.attacks) {
      if (S.some(s => s[K.aspd])) {                // ASPD: her attacks come faster in a piece
        let t = T.h0, rem = 1;
        while (hits.length < 10000) {
          const j = kat(t), ivj = iv * T.S0 / (T.S0 + S[j][K.aspd]), e = pcs[j][0];
          if (e === null || t + rem * ivj <= e + 1e-9) { t += rem * ivj; if (t > dur + 1e-9) break; hits.push(t); rem = 1; }
          else { rem -= (e - t) / ivj; t = e; }
        }
      } else { const n = Math.floor((dur - T.h0) / iv + 1e-9); for (let k = 1; k <= n; k++) hits.push(T.h0 + k * iv); }
    }
    // her casts: each one's gauge at its piece's ATK, a share of the Arts that gets through where it is one (Talulah)
    const evs = T.evs.map(([tm, rep, g, thr, P]) => { const j = kat(tm), raw = ln(g, faK[j]);
      return {tm, rep, g: T.mode === 'starts' ? 0 : thr ? cutK[j](raw, 'arts') : raw, P}; });
    for (const ev of evs) if (ev.rep && hits.length) {
      let bi = 0; for (let i = 1; i < hits.length; i++) if (Math.abs(hits[i] - ev.tm) < Math.abs(hits[bi] - ev.tm)) bi = i;
      hits.splice(bi, 1);
    }
    // her gauge a hit and a second, piece by piece
    const gK = j => {
      if (!T.gr) return [ln(T.hg, faK[j]), ln(T.gps, faK[j])];
      const gr = ln(T.gr, faK[j]), a = faK[j] * T.ax[0];
      const sum = P => partsAt(P, a)[0].reduce((x, [v, ty]) => x + cutK[j](v, ty), 0);
      return [hits.length ? gr * sum(T.hit.off) : 0, gr * sum(T.sec.off)];
    };
    const GK = S.map((_, j) => gK(j));
    const hgL = hits.map(h => GK[kat(h)][0]);
    const gpsVar = new Set(GK.map(g => g[1])).size > 1, gpsF = gpsVar ? (t => GK[kat(t)][1]) : GK[0][1];
    const gpsA = (...xs) => gpsVar ? (t => xs.reduce((v, x) => v + x, gpsF(t))) : xs.reduce((v, x) => v + x, gpsF);
    const wall = T.wall, G = T.G;
    // the gauge at no buffers decides whether her own hits fill it (sim's `mine`)
    const g0 = (() => { const c0 = cutOf(E, T.rd, ZERO);
      if (!T.gr) return [ln(T.hg, T.fa), ln(T.gps, T.fa)];
      const gr = ln(T.gr, T.fa), a = T.fa * T.ax[0], sum = P => partsAt(P, a)[0].reduce((x, [v, ty]) => x + c0(v, ty), 0);
      return [hits.length ? gr * sum(T.hit.off) : 0, gr * sum(T.sec.off)]; })();
    let starts, mine, on;
    if (T.mode === 'starts') { starts = T.starts; mine = false; }
    else if (T.mode === 'every') { starts = T.starts; mine = false; }
    else {
      starts = burstTimes(dur, lock, G, [...hits.map((h, i) => [h, hgL[i] + wall]), ...evs.map(e => [e.tm, e.g + (e.rep || T.exact ? wall : 0)])],
                          gpsA(T.Egps, T.wtick), T.exact ? 0.01 : T.dt, T.pre);
      if (T.apf) for (let it = 0; it < (T.hiEnd ? 1 : 4); it++) {   // ATK gained per Fallout (Thumpy): again until they settle
        const up = t => 1 + T.apf[0] * (T.hiEnd ? T.apf[1] : Math.min(T.apf[1], starts.filter(s => s < t).length)) / T.fa;
        const nw = burstTimes(dur, lock, G, [...hits.map((h, i) => [h, (hgL[i] + wall) * up(h)]), ...evs.map(e => [e.tm, e.g * up(e.tm) + (e.rep ? wall : 0)])],
                              gpsA(T.Egps), T.dt, T.pre);
        if (nw.length === starts.length && nw.every((x, i) => x === starts[i])) break;
        starts = nw;
      }
      mine = g0[0] > 0 || g0[1] > 0 || wall > 0 || T.evs.some(([, , g, thr]) => ln(g, T.fa));
    }
    const EL = T.Elock;
    on = t => starts.some(s => s <= t && t < s + EL);
    if (T.mode === 'exact') {                      // big single hits (Talulah): the Fallout starts on the hit that fills it
      let g = 0, until = -1; starts = [];
      const all = [...hits.map((h, i) => [h, hgL[i]]), ...evs.map(e => [e.tm, e.g])].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      for (const [tm, gg] of all) if (tm >= until - 1e-9) { g += gg; if (g >= G - 1e-9) { starts.push(tm); g = 0; until = tm + lock; } }
      on = t => starts.some(s => s + 1e-9 < t && t < s + lock - 1e-9);
    } else if (T.mode === 'exactE') {             // the same with a partner: his steady gauge runs between her hits
      if (gpsVar) return null;
      let g = 0, until = T.pre ? lock : -1, last = 0;
      // the steady rate: hers plus the partner's, which may step down at Estep[0] (Yu S2; x_engine.py: acc_, fill_)
      const rHi = gpsF + T.Egps, tSt = T.Estep ? T.Estep[0] : Infinity, rLo = gpsF + (T.Estep ? T.Estep[1] : T.Egps);
      const acc = (a, b) => b > a ? rHi * Math.max(0, Math.min(b, tSt) - a) + rLo * Math.max(0, b - Math.max(a, tSt)) : 0;
      const fill = (a, need) => { if (a < tSt && rHi > 0 && a + need / rHi <= tSt) return a + need / rHi;
        const left = need - rHi * Math.max(0, tSt - a); return rLo > 0 ? Math.max(a, tSt) + left / rLo : Infinity; };
      starts = T.pre ? [0] : [];
      const all = [...hits.map((h, i) => [h, hgL[i] + wall]), ...evs.map(e => [e.tm, e.g + wall])].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      all.push([dur, 0]);
      for (const [tm, gg] of all) {
        for (;;) { const from = Math.max(last, until), need = G - g, tf = fill(from, need);
          if (tf < tm - 1e-9) { last = tf; starts.push(last); g = 0; until = last + lock; continue; }
          break; }
        if (tm >= until - 1e-9) { g += acc(Math.max(last, until), tm) + gg; if (g >= G - 1e-9) { starts.push(tm); g = 0; until = tm + lock; } }
        last = tm;
      }
      const pre = T.pre;
      on = t => starts.some(s => (s + 1e-9 < t || (pre && s === 0)) && t < s + lock - 1e-9);
    }
    // each hit cut by the enemy at its time: the piece's cuts, Corrosion's DEF taken off for good, Burn's RES -20 in a Fallout
    const rd0 = T.rd || {};
    const cutAt = (v, ty, t) => {
      const dd = T.ddown ? T.ddown * starts.filter(s => s < t).length : 0, rf = T.el === 'Burn' && on(t) ? 20 : 0;
      return cutOf({def: Math.max(0, E.def - dd), res: E.res, dr: E.dr}, {...rd0, flat: (rd0.flat || 0) + rf}, S[kat(t)])(v, ty);
    };
    const stk = T.apf ? (T.hiEnd ? (() => T.apf[0] * T.apf[1]) : (t => T.apf[0] * Math.min(T.apf[1], starts.filter(s => s < t).length))) : (() => 0);
    const tr = T.tr, frag = T.frag;
    let main = 0, arts = 0, ele = 0, eleEv = 0;
    const add = (m, t, b) => { for (const [v, ty] of m) { const x = cutAt(v * (b ? tr : 1), ty, t); main += x; if (ty === 'arts') arts += x; } };
    for (const t of hits) {
      const b = on(t), a = faK[kat(t)] * T.ax[(b || (T.atk_any && starts.length && t >= starts[0])) ? 1 : 0] + stk(t);
      const [m, e] = partsAt(b ? T.hit.on : T.hit.off, a);
      add(m, t, b); ele += e * (b ? tr : 1) * (b ? frag : 1);
    }
    for (let s = 0; s < Math.floor(dur); s++) {
      const t = s + 0.5, b = on(t), [m, e] = partsAt(b ? T.sec.on : T.sec.off, faK[kat(t)] * T.ax[b ? 1 : 0]);
      add(m, t, b); ele += e * (b ? tr : 1) * (b ? frag : 1);
    }
    for (const ev of evs) {
      const b = on(ev.tm), [m, e] = partsAt(b ? ev.P.on : ev.P.off, faK[kat(ev.tm)] * T.ax[b ? 1 : 0] + stk(ev.tm));
      add(m, ev.tm, b); const x = e * (b ? tr : 1) * (b ? frag : 1); ele += x; eleEv += x;
    }
    ele += (T.onb ? starts.reduce((a, s) => a + ln(T.onb, faK[kat(s)]), 0) : 0) + (mine ? starts.length * T.burst * frag : 0);
    return {main, ele, arts, eleEv, dur, over: T.over ? Math.max(dur, ...starts.map(s => s + lock)) : dur, starts};
  }

  return {KINDS, cutOf, burstTimes, run};
})();
if (typeof module !== 'undefined') module.exports = GAUGE_REPLAY;
