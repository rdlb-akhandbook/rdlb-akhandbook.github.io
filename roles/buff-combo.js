// Buffers combined (author, 2026-11-03: "i alr want a buff bubble, like nuker's but with toska s3 also multiple selection",
// "Any combination", then "approved" for baking each card's hits and working combinations out on the page). The build
// writes every card's hits beside its panel table (build_x_card.py hit_model) and works one buffer out itself (buffed);
// this works out any set of buffers, against the panel's enemy, by the same rules. The build inlines it into the X pages
// and runs it again (check_buff_combo.js) against its own figures before a page is written.
const BUFF_COMBO = (() => {
  const lvKey = v => String(Math.round(v * 1000) / 1000);   // an ASPD level, as build_x_card.py lvkey writes it

  // every kind of buff a buffer can give, in build_x_card.py BUFF_KINDS's order (author, 2026-11-04: general buff types;
  // ArkDPS's zones). A piece's state is a value a kind, in this order; each kind is applied once, here: ATK%, ATK after it
  // and final ATK% (run, atkOf), ASPD (run: the hit model's rows), the DEF / RES cuts and ignores and damage taken (mit)
  const KINDS = ['atk_pct', 'atk_flat', 'aspd', 'atk_final_pct', 'def_down_flat', 'def_down_pct', 'res_down_flat', 'res_down_pct',
                 'def_ignore_flat', 'def_ignore_pct', 'res_ignore_flat', 'res_ignore_pct', 'dmg_taken',
                 'arts_taken', 'arts_dealt', 'arts_up'];
  const K = Object.fromEntries(KINDS.map((k, i) => [k, i])), ZERO = KINDS.map(() => 0);
  // two operators' values of one kind together (build_x_card.py BUFF_STACK, kind_add; PRTS: % cuts multiply what is left,
  // damage taken and final ATK% multiply; the rest add)
  // Fragile, Arts Fragility and Arts dealt up: the strongest of each kind only (the game's terms; author, 2026-11-06: "as amp")
  const STACK = {def_down_pct: 'left', res_down_pct: 'left', dmg_taken: 'max', arts_taken: 'max', arts_dealt: 'max', arts_up: 'max', atk_final_pct: 'times'};
  const kindAdd = (k, a, x) => !a ? x : !x ? a : STACK[k] === 'left' ? 1 - (1 - a) * (1 - x) : STACK[k] === 'times' ? (1 + a) * (1 + x) - 1 : STACK[k] === 'max' ? Math.max(a, x) : a + x;
  // final ATK under a state: ((ATK + flat) x (1 + ATK%) + ATK after) x (1 + final ATK%), from the card's own final ATK FA
  // and A, the final ATK per ATK% added
  const atkOf = (FA, A, s) => (FA + A * s[K.atk_pct] + s[K.atk_flat]) * (1 + s[K.atk_final_pct]);

  // one hit of raw damage `per`, type t, kind k (hit / boost / flat), against the enemy E {def, res, dr}: dmg_calc's mit,
  // with P the operator's own DEF / RES effects {pv, prob, fl} and s the buffers' state: their cuts, ignores and damage
  // taken added to the operator's own (their % ignore on every hit, the operator's at its chance)
  function mit(per, t, k, E, P, s = ZERO) {
    if (t === 'ele') return per;
    const tk = 1 + s[K.dmg_taken];
    if (t === 'true') return per * tk;
    const pv = P.pv || {}, g = key => pv[key] || 0, fl = P.fl, bdp = s[K.def_ignore_pct];
    // flat first, then percent; the buffers' % cut multiplies what the operator's own leaves
    const d0 = Math.max(0, (E.def - (g('def_down_flat') + s[K.def_down_flat])) * (1 - g('def_down_pct')) * (1 - s[K.def_down_pct]));
    const r0 = Math.min(100, Math.max(0, (E.res - (g('res_down_flat') + s[K.res_down_flat])) * (1 - g('res_down_pct')) * (1 - s[K.res_down_pct])));
    const cases = P.prob ? [[P.prob[1], g('def_pct') + bdp], [1 - P.prob[1], bdp]] : [[1, g('def_pct') + bdp]];
    const dc = cases.map(([w, pct]) => [w, Math.max(0, (d0 - (g('def_flat') + s[K.def_ignore_flat])) * (1 - pct))]);
    const resEff = Math.max(0, (r0 - (g('res_flat') + s[K.res_ignore_flat])) * (1 - (g('res_pct') + s[K.res_ignore_pct])));
    const phys = () => dc.reduce((a, [w, dv]) => a + w * Math.max(per - dv, fl * per), 0);
    const arts = () => Math.max(per * (1 - resEff / 100), fl * per);
    if (t === 'ptrue' && k === 'hit') return phys() * tk;
    // Weakness damage turns into the type DEF and RES let more of through, and is then worked out as that type, so the Arts
    // amps count when it lands as Arts; they are not in the choice itself (PRTS 术语释义, ba.weaknessatk: "转换为更高一方的
    // 伤害类型，再继续后续伤害计算"). A tie keeps the skill's own type, Arts for both skills that have it
    if (k === 'hit' && t === 'weak') t = phys() > arts() + 1e-9 ? 'phys' : 'arts';
    const v = k === 'hit' && t === 'phys' ? phys() : k === 'hit' ? arts() : per;
    return v * (1 - E.dr) * tk * (t === 'arts' ? (1 + s[K.arts_taken]) * (1 + s[K.arts_dealt]) * (1 + s[K.arts_up]) : 1);   // Arts amps: Arts hits only
  }

  // one end of a stage in one state s (a value a kind, KINDS): each figure is its row's constant plus every hit, cut by
  // the enemy, times how much the figure moves with it (null: an ASPD not worked out). L: the ASPD levels the build worked
  // out; G.lv: the row at each (one number: the same row at all). A hit [raw, per ATK%, per ATK, type, kind, its part
  // that grows with final ATK (only where it is not per ATK x FA: ATK ramping per attack, damage not from ATK)]: final
  // ATK% multiplies that part with the ATK% and ATK added
  function run(G, L, s, E) {
    const at = L.indexOf(lvKey(s[K.aspd])), ix = at < 0 ? undefined : Array.isArray(G.lv) ? G.lv[at] : G.lv;
    if (ix === undefined) return null;
    const fin = s[K.atk_final_pct], sp = s[K.atk_pct], sf = s[K.atk_flat];
    const row = G.rows[ix], m = G.c.map(([per, a, b, t, k, x = b * G.FA]) =>
      mit(per + a * sp + b * sf + fin * (x + a * sp + b * sf), t, k, E, G.P, s));   // the old order kept: the same figures
    const f = key => row[key] ? row[key].slice(1).reduce((acc, c, j) => acc + c * m[j], row[key][0]) : null;
    const o = {T: f('T'), S: f('S'), H: f('H'), O: f('O'), D: f('D'), p: f('p'), span: row.span, pf: row.pf || null,
               ivl: G.iv[1] ? G.iv[0] * G.iv[1] / (G.iv[1] + s[K.aspd]) : G.iv[0], fa: atkOf(G.FA, G.A, s)};
    o.dph = o.H;                                     // the stage's DPH: the normal hit ~ the strongest once-hit (dph_span_once)
    if (o.H !== null) for (const key in row) if (/^o\d+$/.test(key) && row[key]) o.dph = Math.max(o.dph, f(key));
    return o;
  }

  // a buffer's parts with its casts repeated every `every` seconds up to `upTo` (build_x_card.py cast_parts; author,
  // 2026-11-04: "multiple casts if skill duration allows including toska"): between casts its rest part, or nothing.
  // at: the first cast's second (build_x_card.py buff_start; author, 2026-11-04: "don't waste the buff"), the rest before it
  function castParts(pt, every, upTo, at = 0) {
    const timed = pt.filter(p => p[0] !== null), rest = pt.find(p => p[0] === null), tail = rest ? rest.slice(1) : [{}, []];
    const lead = at > 1e-9 ? [[at, ...tail]] : [];
    if (!every) return lead.length ? [...lead, ...pt.map(p => p[0] === null ? p : [p[0] + at, ...p.slice(1)])] : pt;
    const out = [];
    for (let c = 0; c === 0 || at + c * every < upTo; c++) {   // the first cast always (an instant skill reaches 0s)
      const t0 = at + c * every;
      let cut = false;
      for (const p of timed) {
        if (t0 + p[0] >= t0 + every - 1e-9) { out.push([t0 + every, ...p.slice(1)]); cut = true; break; }
        out.push([t0 + p[0], ...p.slice(1)]);
      }
      if (!cut) out.push([t0 + every, ...tail]);
    }
    return [...lead, ...out, [null, ...tail]];
  }

  // the share of a skill's work done by second x, on its profile [[second, share]] (build_x_card.py pf_at)
  function pfAt(pf, x) {
    if (x <= pf[0][0]) return pf[0][1];
    for (let i = 1; i < pf.length; i++) {
      const [t0, w0] = pf[i - 1], [t1, w1] = pf[i];
      if (x <= t1) return t1 <= t0 ? w0 : w0 + (w1 - w0) * (x - t0) / (t1 - t0);
    }
    return pf[pf.length - 1][1];
  }

  // the longest any of the card's runs takes (its rows): how far the casts are laid out (build_x_card.py hm_upto)
  const upTo = hm => Math.max(0, ...Object.keys(hm).filter(k => k !== 'L').flatMap(k => hm[k].flatMap(G => G.rows.map(r => r.span || 0))));

  // the skill's pieces under several buffers (build_x_card.py merge_parts): each buffer's parts [end second or null,
  // {kind: value}, ...] -> [[end or null, state (a value a kind, KINDS)], ...], each buffer in its part for that time
  function pieces(sel) {
    const ends = [...new Set(sel.flatMap(ps => ps.filter(p => p[0] !== null).map(p => p[0])))].sort((a, b) => a - b);
    const out = [];
    let prev = 0;
    for (const e of [...ends, null]) {
      const s = KINDS.map(() => 0);
      for (const ps of sel) {
        const p = ps.find(p => p[0] === null || p[0] > prev + 1e-9);
        if (p) KINDS.forEach((k, i) => { s[i] = kindAdd(k, s[i], p[1][k] || 0); });
      }
      out.push([e, s]);
      if (e !== null) prev = e;
    }
    return out;
  }

  // one end of a stage under the pieces (build_x_card.py buffed_multi): each piece takes the share of the skill's work
  // done in its own time at its own rate (ammo skills: by ammo), once-hits land in the first. A row's span is the
  // time its hits take (a set-interval skill with no time of its own: its hits x interval)
  function compose(G, L, pcs, E) {
    const R = [];
    for (const [end, s] of pcs) {
      const r = run(G, L, s, E);
      if (!r) return null;
      R.push([end, r]);
    }
    const b = R[0][1], seen = [];                    // seen: the pieces the skill reached (figures() picks DPH among them)
    if (b.T === null) return null;
    if (G.waves) {                                   // Viy: each release keeps its launch ATK; the DoT is flat
      const W = G.waves.reduce((a, [, w]) => a + w, 0), dp = b.D * (b.span || 0), segs = [], last = Math.max(...G.waves.map(([t]) => t));
      let tot = dp, prev = 0;
      for (const [k, [end, r]] of R.entries()) {
        const top = end === null ? Infinity : end;
        const f = G.waves.filter(([t]) => t >= prev && t < top).reduce((a, [, w]) => a + w, 0) / W;
        tot += f * (r.T - dp);
        segs.push({f, t: Math.max(0, Math.min(top, b.span || 0) - Math.min(prev, b.span || 0)), r, d: f * (r.T - dp)});
        seen.push(k);
        prev = top;
        if (prev > last && prev >= (b.span || 0)) break;   // every release and the skill's time passed
      }
      return {T: tot, S: b.span ? tot / b.span : null, dph: b.dph, b, R, seen, segs, dot: dp};
    }
    const segs = [];
    let tot = b.O, rem = 1, prev = 0, tsum = 0, dn = 0;
    for (const [k, [end, r]] of R.entries()) {
      const pf = r.span ? r.pf : null;               // uneven in time (Qiubai S3's ramp): its share by its profile, its seconds
      let f, t;
      if (pf) { const top = end === null ? r.span : Math.min(end, r.span);
        f = Math.min(rem, Math.max(0, pfAt(pf, top) - pfAt(pf, Math.min(prev, r.span)))); t = Math.max(0, top - Math.min(prev, r.span)); }
      else { f = r.span ? Math.min(rem, (end === null ? Infinity : end - prev) / r.span) : rem; t = f * (r.span || 0); }
      tot += f * (r.T - r.O);
      segs.push({f, t, r, d: f * (r.T - r.O)});
      seen.push(k);
      tsum += t; dn += t * (r.S || 0); rem -= f;
      if (end !== null) prev = end;
      if (rem <= 1e-12 || (pf && prev >= r.span - 1e-9)) break;
    }
    return {T: tot, S: b.S === null ? null : b.pf && tsum ? tot / tsum : tsum ? dn / tsum : b.S, dph: b.dph, b, R, seen, segs, once: b.O};
  }

  // module stage n of a card (its hits hm) under the buffers in `sel` (each {pt: its parts, every: its recast}), against
  // E: {DPH, DPS, TOTAL DMG} as {lo, hi}, with the pieces and both ends for the popup; null when the card has no hits
  function figures(hm, n, sel, E) {
    const H = hm && hm[String(n)];
    if (!H || !H[0] || !H[1]) return null;
    const u = upTo(hm), pcs = pieces(sel.map(b => castParts(b.pt, b.every, u, b.at || 0))), ends = H.map(G => compose(G, hm.L, pcs, E));
    if (ends.some(x => !x)) return null;
    // DPH, ATK and the stat row: the strongest piece reached, the earliest of the highest by the high end (build_x_card.py
    // buffed_multi's kd): the first while every buff starts with the skill, a later one where a buff is placed later
    const seen = [...new Set([...ends[0].seen, ...ends[1].seen])].sort((a, b) => a - b), dh = k => ends[1].R[k][1].dph;
    let kd = null;
    const fa = k => ends[1].R[k][1].fa;              // no DPH (Talulah S3): the highest ATK
    for (const k of seen) if (kd === null || (dh(k) !== null && (dh(kd) === null || dh(k) > dh(kd) + 1e-9))
      || (dh(k) === null && dh(kd) === null && fa(k) > fa(kd) + 1e-9)) kd = k;
    kd = kd || 0;
    for (const x of ends) { x.pk = x.R[kd][1]; x.dph = x.pk.dph; }
    // Overload from half the skill (Horn; dmg_calc's "halves"): the first half at the low end's DPS, the second at the
    // high end's, the same TOTAL at both ends
    if (H[0].hv && ends[0].S !== null && ends[1].S !== null && ends[0].b.span) {
      const t = (ends[0].S + ends[1].S) * ends[0].b.span / 2 + (ends[0].once || 0);
      ends[0].T = ends[1].T = t;
    }
    const fig = k => ends[0][k] === null || ends[1][k] === null ? null : {lo: ends[0][k], hi: ends[1][k]};
    return {DPH: fig('dph'), DPS: fig('S'), 'TOTAL DMG': fig('T'), pcs, ends, kd};
  }

  // does a part (a cast, or its rest part) give anything
  const gives = p => !!p && Object.values(p[1]).some(v => v);

  return {KINDS, K, kindAdd, lvKey, atkOf, mit, run, castParts, pfAt, upTo, pieces, compose, figures, gives};
})();
if (typeof module !== 'undefined') module.exports = BUFF_COMBO;
