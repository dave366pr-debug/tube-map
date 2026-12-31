/* Kociemba's two-phase method. Phase one brings the cube into the set reachable with only half turns of the four
   sides; phase two finishes it. It keeps looking for shorter answers until it has a short one or time runs out. */
(function (root) {
  'use strict';
  const Cube = typeof require === 'function' ? require('./cube.js') : root.Cube;
  const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
  const P2 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // turns allowed in phase two
  let T = null;

  const invert = a => {
    const o = { cp: [], co: [], ep: [], eo: [] };
    a.cp.forEach((p, i) => { o.cp[p] = i; o.co[p] = (3 - a.co[i]) % 3; });
    a.ep.forEach((p, i) => { o.ep[p] = i; o.eo[p] = a.eo[i]; });
    return o;
  };
  const rank = (p, n) => {
    let r = 0;
    for (let i = 0; i < n; i++) { let k = 0; for (let j = i + 1; j < n; j++) if (p[j] < p[i]) k++; r += k * FACT[n - 1 - i]; }
    return r;
  };
  const unrank = (r, n) => {
    const left = Array.from({ length: n }, (_, i) => i), p = [];
    for (let i = n - 1; i >= 0; i--) { p.push(left.splice(r / FACT[i] | 0, 1)[0]); r %= FACT[i]; }
    return p;
  };
  const twistOf = co => { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + co[i]; return t; };
  const flipOf = eo => { let t = 0; for (let i = 0; i < 11; i++) t = t * 2 + eo[i]; return t; };

  function init() {
    if (T) return;
    const solved = Cube.solved();
    const M = Array.from({ length: 18 }, (_, m) => { const x = Cube.pieces(Cube.turn(solved, m)); for (const k of ['cp', 'co', 'ep', 'eo']) x[k] = Uint8Array.from(x[k]); return x; });

    const combos = [], comboAt = new Int16Array(4096).fill(-1);
    for (let m = 4095; m > 0; m--) { let k = 0; for (let b = m; b; b &= b - 1) k++; if (k === 4) { comboAt[m] = combos.length; combos.push(m); } }
    // the solved arrangement (places 8-11) has the highest mask, so it is number 0
    const sliceOf = ep => {
      let m = 0; const p = [];
      for (let i = 0; i < 12; i++) if (ep[i] >= 8) { m |= 1 << i; p.push(ep[i] - 8); }
      return comboAt[m] * 24 + rank(p, 4);
    };

    const twist = new Uint16Array(2187 * 18), flip = new Uint16Array(2048 * 18), slice = new Uint16Array(11880 * 18);
    const corner = new Uint16Array(40320 * 18), edge = new Uint16Array(40320 * 10);
    const tmp = new Uint8Array(12);
    for (let t = 0; t < 2187; t++) {
      const co = []; let s = 0, x = t;
      for (let i = 6; i >= 0; i--) { co[i] = x % 3; s += co[i]; x = x / 3 | 0; }
      co[7] = (30 - s) % 3;
      for (let m = 0; m < 18; m++) { for (let i = 0; i < 8; i++) tmp[i] = (co[M[m].cp[i]] + M[m].co[i]) % 3; twist[t * 18 + m] = twistOf(tmp); }
    }
    for (let t = 0; t < 2048; t++) {
      const eo = []; let s = 0;
      for (let i = 10, x = t; i >= 0; i--) { eo[i] = x & 1; s ^= x & 1; x >>= 1; }
      eo[11] = s;
      for (let m = 0; m < 18; m++) { for (let i = 0; i < 12; i++) tmp[i] = eo[M[m].ep[i]] ^ M[m].eo[i]; flip[t * 18 + m] = flipOf(tmp); }
    }
    for (let t = 0; t < 11880; t++) {
      const mask = combos[t / 24 | 0], p = unrank(t % 24, 4), ep = [];
      for (let i = 0, k = 0; i < 12; i++) ep[i] = mask >> i & 1 ? 8 + p[k++] : 0;
      for (let m = 0; m < 18; m++) { for (let i = 0; i < 12; i++) tmp[i] = ep[M[m].ep[i]]; slice[t * 18 + m] = sliceOf(tmp); }
    }
    for (let t = 0; t < 40320; t++) {
      const p = Uint8Array.from(unrank(t, 8));
      for (let m = 0; m < 18; m++) { for (let i = 0; i < 8; i++) tmp[i] = p[M[m].cp[i]]; corner[t * 18 + m] = rank(tmp, 8); }
      for (let k = 0; k < 10; k++) { for (let i = 0; i < 8; i++) tmp[i] = p[M[P2[k]].ep[i]]; edge[t * 10 + k] = rank(tmp, 8); }
    }
    const slice2 = new Uint8Array(240);
    for (let s = 0; s < 24; s++) for (let k = 0; k < 10; k++) slice2[s * 10 + k] = slice[s * 18 + P2[k]];

    // fewest turns to put two features right, for every combination: a lower bound that prunes the search
    const bound = (na, nb, moves, A, B) => { // A and B are turn tables with `moves` entries a row
      const d = new Uint8Array(na * nb).fill(255), q = new Int32Array(na * nb);
      let end = 1; d[0] = 0;
      for (let i = 0; i < end; i++) {
        const x = (q[i] / nb | 0) * moves, y = q[i] % nb * moves, v = d[q[i]] + 1;
        for (let m = 0; m < moves; m++) { const z = A[x + m] * nb + B[y + m]; if (d[z] === 255) { d[z] = v; q[end++] = z; } }
      }
      return d;
    };
    const corner2 = new Uint16Array(40320 * 10);
    for (let t = 0; t < 40320; t++) for (let k = 0; k < 10; k++) corner2[t * 10 + k] = corner[t * 18 + P2[k]];
    const one = new Uint16Array(495 * 18);
    for (let s = 0; s < 495; s++) for (let m = 0; m < 18; m++) one[s * 18 + m] = slice[s * 24 * 18 + m] / 24 | 0;
    T = {
      M, twist, flip, slice, corner, edge, slice2, one, sliceOf,
      ts: bound(2187, 495, 18, twist, one), fs: bound(2048, 495, 18, flip, one), tf: bound(2187, 2048, 18, twist, flip),
      cs: bound(40320, 24, 10, corner2, slice2), es: bound(40320, 24, 10, edge, slice2)
    };
  }

  // Look at the same cube from three directions (rolled about the front-top-right corner), and backwards: six chances
  const roll = v => [v[2], v[0], v[1]];
  const ROLLFACE = Cube.FACE.map(f => Cube.FACE.findIndex(g => g.n.join() === roll(f.n).join()));
  const ROLL = Cube.SPOT.map(s => Cube.find(roll(s.p), roll(s.n)));
  const rolled = c => { const o = []; c.forEach((v, i) => { o[ROLL[i]] = ROLLFACE[v]; }); return o; };

  function solve(cube, opt = {}) {
    if (Cube.trouble(cube)) throw new Error('impossible cube');
    if (Cube.isSolved(cube)) return [];
    init();
    const target = opt.target || 20, minMs = opt.minMs == null ? 300 : opt.minMs, maxMs = opt.maxMs || 3000;
    const { M, twist, flip, slice, corner, edge, slice2, one, ts, fs, tf, cs, es } = T;
    const t0 = Date.now(), ways = [];
    for (let r = 0, c = cube; r < 3; r++, c = rolled(c)) {
      const x = Cube.pieces(c);
      for (const back of [false, true]) {
        const y = back ? invert(x) : x, ss = T.sliceOf(y.ep);
        ways.push({ r, back, x: y, ss, c: rank(y.cp, 8), t: twistOf(y.co), f: flipOf(y.eo), s: ss / 24 | 0 });
      }
    }
    let best = null, bestLen = 32, stop = false, ticks = 0, way = null;
    const path = new Int32Array(40);

    const late = () => {
      const ms = Date.now() - t0;
      return best && ((bestLen <= target && ms >= minMs) || ms >= maxMs);
    };
    const keep = len => {
      let a = Array.from(path.subarray(0, len));
      if (way.back) a = a.reverse().map(Cube.inverse);
      for (let k = way.r; k > 0; k--) a = a.map(m => ROLLFACE.indexOf(m / 3 | 0) * 3 + m % 3);
      best = a; bestLen = len;
    };
    const two = (left, c, e, s, last, d) => {
      if (!left) { if (c || e || s) return false; keep(d); return true; }
      for (let k = 0; k < 10; k++) {
        const m = P2[k], f = m / 3 | 0;
        if (f === last || f + 3 === last) continue;
        const c2 = corner[c * 18 + m], s2 = slice2[s * 10 + k];
        if (cs[c2 * 24 + s2] >= left) continue;
        const e2 = edge[e * 10 + k];
        if (es[e2 * 24 + s2] >= left) continue;
        path[d] = m;
        if (two(left - 1, c2, e2, s2, f, d + 1)) return true;
      }
      return false;
    };
    const joint = d => { // phase one done after d turns
      let c = way.c, ss = way.ss;
      for (let i = 0; i < d; i++) { c = corner[c * 18 + path[i]]; ss = slice[ss * 18 + path[i]]; }
      const most = Math.min(10, bestLen - 1 - d), low = cs[c * 24 + ss];
      if (low > most) return;
      let ep = way.x.ep;
      for (let i = 0; i < d; i++) { const q = M[path[i]].ep, o = new Array(12); for (let j = 0; j < 12; j++) o[j] = ep[q[j]]; ep = o; }
      const e = rank(ep, 8), last = d ? path[d - 1] / 3 | 0 : -1;
      for (let n = Math.max(low, es[e * 24 + ss]); n <= most; n++) if (two(n, c, e, ss, last, d)) return;
    };
    const phase1 = (left, t, f, s, last, d) => {
      if (!left) { joint(d); return; }
      if ((++ticks & 1023) === 0 && late()) stop = true;
      for (let m = 0; m < 18 && !stop; m++) {
        const face = m / 3 | 0;
        if (face === last || face + 3 === last) { m += 2; continue; }
        if (left === 1 && (face % 3 === 0 || m % 3 === 1)) continue; // would already have been in phase two
        const s2 = one[s * 18 + m], t2 = twist[t * 18 + m];
        if (ts[t2 * 495 + s2] >= left) continue;
        const f2 = flip[f * 18 + m];
        if (fs[f2 * 495 + s2] >= left || tf[t2 * 2048 + f2] >= left) continue;
        path[d] = m;
        phase1(left - 1, t2, f2, s2, face, d + 1);
      }
    };
    for (let n = 0; n < bestLen && n <= 20 && !stop; n++) {
      for (way of ways) {
        if (Math.max(ts[way.t * 495 + way.s], fs[way.f * 495 + way.s], tf[way.t * 2048 + way.f]) > n) continue;
        phase1(n, way.t, way.f, way.s, -1, 0);
        if (late()) stop = true;
        if (stop) break;
      }
    }
    // Never hand back an answer that hasn't been tried on the virtual cube
    if (!best || !Cube.isSolved(Cube.run(cube, best))) throw new Error('solution failed its test');
    return best;
  }

  root.Solver = { init, solve };
  if (typeof module !== 'undefined') module.exports = root.Solver;
})(typeof self !== 'undefined' ? self : globalThis);
