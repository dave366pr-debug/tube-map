/* Turns camera pixels into cube colours. The six middle squares are the yardstick, because their true colour is
   always known: whatever the room light does to them it also does to the squares around them. */
(function (root) {
  'use strict';
  // typical sticker colours in even light, in the order yellow orange green white red blue
  const TYPICAL = [[238, 208, 40], [240, 120, 32], [30, 155, 80], [232, 232, 232], [185, 30, 42], [25, 80, 175]];
  const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
  const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const toLab = ([r, g, b]) => { // from linear light
    const y = f(.2126 * r + .7152 * g + .0722 * b);
    return [116 * y - 16, 500 * (f((.4124 * r + .3576 * g + .1805 * b) / .9505) - y), 200 * (y - f((.0193 * r + .1192 * g + .9505 * b) / 1.089))];
  };
  const TYPLIN = TYPICAL.map(c => c.map(lin));
  // brightness counts for less than tint, since shadows change brightness
  const gap = (a, b) => Math.hypot((a[0] - b[0]) * .45, a[1] - b[1], a[2] - b[2]);

  /* Average colour of each of the nine squares in a square picture (RGBA pixels). Skips glare and dark gaps;
     the middle square is read round its rim, because some cubes have a logo there. */
  function sample(px, size) {
    const cell = size / 3, out = [];
    for (let i = 0; i < 9; i++) {
      const cx = (i % 3 + .5) * cell, cy = ((i / 3 | 0) + .5) * cell, list = [];
      const reach = i === 4 ? .33 : .25, hole = i === 4 ? .2 : -1, step = Math.max(1, cell / 40);
      for (let dy = -reach; dy <= reach; dy += step / cell) for (let dx = -reach; dx <= reach; dx += step / cell) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < hole) continue;
        const k = (Math.round(cy + dy * cell) * size + Math.round(cx + dx * cell)) * 4;
        list.push([px[k], px[k + 1], px[k + 2], px[k] * 2 + px[k + 1] * 4 + px[k + 2]]);
      }
      list.sort((a, b) => a[3] - b[3]);
      const mid = list.slice(list.length * .3 | 0, Math.ceil(list.length * .7));
      out.push([0, 1, 2].map(c => Math.round(mid.reduce((s, p) => s + p[c], 0) / mid.length)));
    }
    return out;
  }

  /* What each colour looks like in this room. rgb: 54 samples, or null where not scanned yet */
  function references(rgb) {
    const seen = [0, 1, 2, 3, 4, 5].map(i => rgb[i * 9 + 4] && rgb[i * 9 + 4].map(lin));
    const gain = [0, 1, 2].map(c => {
      let top = .15, low = .15; // a gentle pull towards "ordinary light"
      seen.forEach((s, i) => { if (s) { top += s[c] * TYPLIN[i][c]; low += TYPLIN[i][c] ** 2; } });
      return top / low;
    });
    return seen.map((s, i) => toLab(s || TYPLIN[i].map((v, c) => v * gain[c])));
  }
  const nearest = (lab, refs) => {
    const d = refs.map(r => gap(lab, r)), o = [0, 1, 2, 3, 4, 5].sort((a, b) => d[a] - d[b]);
    return { colour: o[0], sure: (d[o[1]] - d[o[0]]) / (d[o[1]] + d[o[0]] + 1e-6) };
  };

  /* Best guess for one side as soon as it is scanned */
  function readSide(rgb, face) {
    const refs = references(rgb), out = [];
    for (let i = 0; i < 9; i++) out.push(i === 4 ? face : nearest(toLab(rgb[face * 9 + i].map(lin)), refs).colour);
    // does the middle square look like a completely different side?
    const others = rgb.slice(); others[face * 9 + 4] = null;
    const mid = nearest(toLab(rgb[face * 9 + 4].map(lin)), references(others));
    const alike = (a, b) => [[1, 4], [0, 3], [0, 1]].some(p => p.includes(a) && p.includes(b));
    return { colours: out, looksLike: mid.colour !== face && mid.sure > .3 && !alike(mid.colour, face) ? mid.colour : null };
  }

  // cheapest one-to-one matching (Hungarian method)
  function match(cost) {
    const n = cost.length, u = Array(n + 1).fill(0), v = Array(n + 1).fill(0), p = Array(n + 1).fill(0), way = Array(n + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0; const min = Array(n + 1).fill(Infinity), used = Array(n + 1).fill(false);
      do {
        used[j0] = true; const i0 = p[j0]; let delta = Infinity, j1 = 0;
        for (let j = 1; j <= n; j++) if (!used[j]) {
          const c = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (c < min[j]) { min[j] = c; way[j] = j0; }
          if (min[j] < delta) { delta = min[j]; j1 = j; }
        }
        for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else min[j] -= delta;
        j0 = j1;
      } while (p[j0]);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const out = []; for (let j = 1; j <= n; j++) out[p[j] - 1] = j - 1;
    return out;
  }

  /* All six sides together: share the squares out so there are nine of each colour, as close as possible to the
     middles. fixed[i]: a colour somebody chose by hand, which always wins. Returns colours and how sure each is. */
  function readAll(rgb, fixed = []) {
    const lab = rgb.map(c => c && toLab(c.map(lin)));
    let refs = references(rgb);
    // A logo can spoil the white middle: if it isn't pale, use the palest square instead
    const tint = c => Math.hypot(c[1], c[2]), pale = lab.filter(Boolean).sort((a, b) => (tint(a) - a[0] * .5) - (tint(b) - b[0] * .5))[0];
    if (tint(refs[3]) > tint(pale) + 30) refs[3] = pale;
    const out = Array(54), left = [9, 9, 9, 9, 9, 9], open = [];
    for (let i = 0; i < 54; i++) {
      const c = i % 9 === 4 ? i / 9 | 0 : fixed[i];
      if (c >= 0) { out[i] = c; left[c]--; } else open.push(i);
    }
    const usable = left.every(n => n >= 0), slots = left.flatMap((n, c) => Array(Math.max(0, n)).fill(c));
    const base = refs;
    for (let round = 0; round < 3; round++) {
      if (usable) match(open.map(i => slots.map(c => gap(lab[i], refs[c]) ** 1.5))).forEach((j, k) => { out[open[k]] = slots[j]; });
      else open.forEach(i => { out[i] = nearest(lab[i], refs).colour; });
      // lean towards what the matched squares really look like
      refs = base.map((r, c) => {
        const mine = open.filter(i => out[i] === c).map(i => lab[i]);
        return mine.length < 3 ? r : r.map((v, k) => (v + 2 * mine.map(m => m[k]).sort((a, b) => a - b)[mine.length >> 1]) / 3);
      });
    }
    const sure = lab.map((l, i) => {
      if (!l || i % 9 === 4 || fixed[i] >= 0) return 1;
      const mine = gap(l, refs[out[i]]), next = Math.min(...refs.map((r, c) => c === out[i] ? Infinity : gap(l, r)));
      return (next - mine) / (next + mine + 1e-6);
    });
    return { colours: out, sure };
  }

  root.Colours = { sample, readSide, readAll, TYPICAL };
  if (typeof module !== 'undefined') module.exports = root.Colours;
})(typeof self !== 'undefined' ? self : globalThis);
