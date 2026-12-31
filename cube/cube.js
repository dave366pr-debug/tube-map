/* The virtual cube: 54 squares, how turns move them, plain-English wording, and the "is this cube possible?" check.
   Squares are numbered face by face: U(yellow) R(orange) F(green) D(white) L(red) B(blue), nine each, read like a page
   while the side is held the way the scanning screen asks. A cube is an array of 54 numbers 0-5 (which colour).
   A turn is face*3 + (0 quarter clockwise, 1 half, 2 quarter anticlockwise). */
(function (root) {
  'use strict';
  const COLOURS = ['yellow', 'orange', 'green', 'white', 'red', 'blue'];
  const SIDES = ['Top', 'Right', 'Front', 'Bottom', 'Left', 'Back'];
  const FACE = [ // outward direction, direction "right" and "down" when looking at the side
    { n: [0, 1, 0], r: [1, 0, 0], d: [0, 0, 1] },
    { n: [1, 0, 0], r: [0, 0, -1], d: [0, -1, 0] },
    { n: [0, 0, 1], r: [1, 0, 0], d: [0, -1, 0] },
    { n: [0, -1, 0], r: [1, 0, 0], d: [0, 0, -1] },
    { n: [-1, 0, 0], r: [0, 0, 1], d: [0, -1, 0] },
    { n: [0, 0, -1], r: [-1, 0, 0], d: [0, -1, 0] }
  ];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

  const SPOT = [];
  FACE.forEach((f, face) => {
    for (let i = 0; i < 9; i++) {
      const c = i % 3 - 1, r = (i / 3 | 0) - 1;
      SPOT.push({ n: f.n, face, p: [0, 1, 2].map(k => f.n[k] + c * f.r[k] + r * f.d[k]) });
    }
  });
  const find = (p, n) => SPOT.findIndex(s => same(s.p, p) && same(s.n, n));
  const spin = (v, n) => { // a quarter turn clockwise, seen from outside along n
    const k = dot(v, n), c = cross(n, v);
    return [0, 1, 2].map(i => n[i] * k - c[i] + 0);
  };

  // TURN[m][i] = which square lands on square i
  const TURN = [];
  FACE.forEach(f => {
    const q = SPOT.map((_, i) => i);
    SPOT.forEach((s, i) => { if (dot(s.p, f.n) === 1) q[find(spin(s.p, f.n), spin(s.n, f.n))] = i; });
    const h = q.map(i => q[i]);
    TURN.push(q, h, q.map(i => h[i]));
  });

  const solved = () => SPOT.map(s => s.face);
  const turn = (c, m) => TURN[m].map(i => c[i]);
  const run = (c, moves) => moves.reduce(turn, c);
  const inverse = m => m - m % 3 + 2 - m % 3;
  const isSolved = c => c.every((v, i) => v === c[(i / 9 | 0) * 9 + 4]);

  function scramble(n, rnd = Math.random) {
    const out = [];
    while (out.length < n) {
      const f = rnd() * 6 | 0, a = out.length ? out[out.length - 1] / 3 | 0 : -1, b = out.length > 1 ? out[out.length - 2] / 3 | 0 : -1;
      if (f === a || (f === b && f % 3 === a % 3)) continue;
      out.push(f * 3 + (rnd() * 3 | 0));
    }
    return out;
  }

  // Which row or edge to watch, and where it goes for a clockwise turn, then an anticlockwise one
  const WORDS = [
    ['front row', 'left', 'right'], ['front edge', 'up', 'down'], ['top row', 'right', 'left'],
    ['front row', 'right', 'left'], ['front edge', 'down', 'up'], ['top row', 'left', 'right']
  ];
  function words(m) {
    const f = m / 3 | 0, w = WORDS[f], side = SIDES[f] + ' side';
    if (m % 3 === 1) return { side, how: 'half turn (two quarter turns), ' + w[0] + ' moves ' + w[1] };
    return { side, how: 'quarter turn, ' + w[0] + ' moves ' + (m % 3 ? w[2] : w[1]) };
  }

  /* ---------- pieces ---------- */
  const at = (face, i) => face * 9 + i - 1;
  const U = 0, R = 1, F = 2, D = 3, L = 4, B = 5;
  const CORNERS = [
    [at(U, 9), at(R, 1), at(F, 3)], [at(U, 7), at(F, 1), at(L, 3)], [at(U, 1), at(L, 1), at(B, 3)], [at(U, 3), at(B, 1), at(R, 3)],
    [at(D, 3), at(F, 9), at(R, 7)], [at(D, 1), at(L, 9), at(F, 7)], [at(D, 7), at(B, 9), at(L, 7)], [at(D, 9), at(R, 9), at(B, 7)]];
  const EDGES = [
    [at(U, 6), at(R, 2)], [at(U, 8), at(F, 2)], [at(U, 4), at(L, 2)], [at(U, 2), at(B, 2)],
    [at(D, 6), at(R, 8)], [at(D, 2), at(F, 8)], [at(D, 4), at(L, 8)], [at(D, 8), at(B, 8)],
    [at(F, 6), at(R, 4)], [at(F, 4), at(L, 6)], [at(B, 6), at(L, 4)], [at(B, 4), at(R, 6)]];
  const faceOf = i => i / 9 | 0;
  const CKEY = new Map(), EKEY = new Map();
  CORNERS.forEach((q, i) => { for (let o = 0; o < 3; o++) CKEY.set([0, 1, 2].map(k => faceOf(q[(k + 3 - o) % 3])).join(), [i, o]); });
  EDGES.forEach((q, i) => { for (let o = 0; o < 2; o++) EKEY.set([0, 1].map(k => faceOf(q[(k + o) % 2])).join(), [i, o]); });

  function pieces(c) {
    const x = { cp: [], co: [], ep: [], eo: [], bad: [] };
    const read = (spots, keys, P, O) => {
      const first = new Map();
      spots.forEach((q, i) => {
        const hit = keys.get(q.map(s => c[s]).join());
        if (!hit) { x.bad.push({ spots: q, why: 'unreal' }); P[i] = -1; O[i] = 0; return; }
        P[i] = hit[0]; O[i] = hit[1];
        if (first.has(hit[0])) x.bad.push({ spots: q, twin: first.get(hit[0]), why: 'twin' });
        else first.set(hit[0], q);
      });
    };
    read(CORNERS, CKEY, x.cp, x.co);
    read(EDGES, EKEY, x.ep, x.eo);
    return x;
  }
  const odd = p => { let k = 0; for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) if (p[j] > p[i]) k ^= 1; return k; };
  const sum = a => a.reduce((x, y) => x + y, 0);

  function counts(c) { const n = [0, 0, 0, 0, 0, 0]; c.forEach(v => { if (v >= 0) n[v]++; }); return n; }
  // '' when the cube is possible, otherwise the kind of trouble
  function trouble(c) {
    if (c.length !== 54 || c.some(v => !(v >= 0 && v < 6))) return 'empty';
    if (counts(c).some(n => n !== 9)) return 'count';
    for (let f = 0; f < 6; f++) if (c[f * 9 + 4] !== f) return 'centre';
    const x = pieces(c);
    if (x.bad.length) return 'piece';
    if (sum(x.co) % 3) return 'corner';
    if (sum(x.eo) % 2) return 'edge';
    if (odd(x.cp) !== odd(x.ep)) return 'swap';
    return '';
  }

  /* ---------- explaining what is wrong ---------- */
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const uniq = a => [...new Set(a)];
  const sidesText = f => f.length > 1 ? list(f.map(x => COLOURS[x])) + ' sides' : COLOURS[f[0]] + ' side';
  const HOLD_TOP = [5, 0, 0, 2, 0, 0]; // which centre is on top while each side is scanned
  const rotFace = (c, f, k) => {
    const o = c.slice();
    for (let i = 0; i < 9; i++) { let r = i / 3 | 0, q = i % 3; for (let j = 0; j < k; j++) [r, q] = [2 - q, r]; o[f * 9 + i] = c[f * 9 + r * 3 + q]; }
    return o;
  };

  // sure[i] (optional): how certain the camera was of each square, higher is better
  function diagnose(c, sure) {
    const kind = trouble(c);
    if (!kind) return { ok: true };
    const out = { ok: false, kind, sides: [], squares: [], fix: null, title: '', text: '' };
    const n = counts(c);
    const leastSure = fs => {
      if (!sure) return fs;
      const w = f => Math.min(...sure.slice(f * 9, f * 9 + 9).filter((_, i) => i !== 4));
      return fs.slice().sort((a, b) => w(a) - w(b));
    };
    const use = squares => { out.squares = uniq(squares); out.sides = uniq(out.squares.map(faceOf)); };

    if (kind === 'empty') {
      out.sides = [0, 1, 2, 3, 4, 5].filter(f => c.slice(f * 9, f * 9 + 9).some(v => !(v >= 0)));
      out.title = 'Some squares are empty';
      out.text = 'Please finish the ' + sidesText(out.sides) + '.';
      return out;
    }
    if (kind === 'centre') {
      out.sides = [0, 1, 2, 3, 4, 5].filter(f => c[f * 9 + 4] !== f);
      out.title = 'A middle square is wrong';
      out.text = 'Please recheck the ' + sidesText(out.sides) + '.';
      return out;
    }
    const x = pieces(c), badSpots = x.bad.flatMap(b => b.twin ? b.spots.concat(b.twin) : b.spots);

    if (kind === 'count') {
      const over = [], under = [];
      n.forEach((v, i) => { if (v > 9) over.push(i); if (v < 9) under.push(i); });
      out.title = 'The colours don’t add up';
      out.text = 'There should be 9 squares of every colour. I found ' + list(over.map(i => n[i] + ' ' + COLOURS[i]).concat(under.map(i => 'only ' + n[i] + ' ' + COLOURS[i]))) + '. ';
      const hits = [];
      if (over.length === 1 && under.length === 1 && n[over[0]] === 10) {
        c.forEach((v, i) => {
          if (v !== over[0] || i % 9 === 4) return;
          const t = c.slice(); t[i] = under[0];
          if (!trouble(t)) hits.push([i, t]);
        });
      }
      if (hits.length) {
        use(hits.map(h => h[0]));
        if (hits.length === 1) out.fix = hits[0][1];
        out.text += 'Please recheck the ' + sidesText(out.sides) + (hits.length === 1 ? '. The flashing square should probably be ' + COLOURS[under[0]] + '.' : ', especially the flashing squares.');
      } else {
        const bad = badSpots.filter(s => over.includes(c[s]) && s % 9 !== 4);
        const tally = [0, 1, 2, 3, 4, 5].map(f => [f, bad.filter(s => faceOf(s) === f).length]).filter(t => t[1]).sort((a, b) => b[1] - a[1]);
        const pick = (tally.length ? tally.map(t => t[0]) : leastSure(uniq(c.flatMap((v, i) => over.includes(v) && i % 9 !== 4 ? [faceOf(i)] : [])))).slice(0, 2);
        out.sides = pick; out.squares = bad.filter(s => pick.includes(faceOf(s)));
        out.text += 'Please recheck the ' + sidesText(pick) + ' first.';
      }
      return out;
    }

    // Colours add up. Was one side held the wrong way round?
    if (kind !== 'empty') {
      const hits = [];
      for (let f = 0; f < 6; f++) for (let k = 1; k < 4; k++) {
        const t = rotFace(c, f, k);
        if (t.some((v, i) => v !== c[i]) && !trouble(t)) hits.push([f, t]);
      }
      const fs = uniq(hits.map(h => h[0]));
      if (fs.length && fs.length <= 2) {
        out.sides = fs;
        if (hits.length === 1) out.fix = hits[0][1];
        out.title = 'A side looks turned round';
        out.text = 'Please recheck the ' + sidesText(fs) + '. ' + (fs.length === 1
          ? 'It looks as if it was held the wrong way up. Keep the ' + COLOURS[HOLD_TOP[fs[0]]] + ' middle square on top.'
          : 'One of them looks as if it was held the wrong way up.');
        return out;
      }
    }
    if (kind === 'piece') {
      const hits = [];
      for (let i = 0; i < 54; i++) for (let j = 0; j < i; j++) {
        if (c[i] === c[j] || i % 9 === 4 || j % 9 === 4 || !(badSpots.includes(i) || badSpots.includes(j))) continue;
        const t = c.slice(); t[i] = c[j]; t[j] = c[i];
        if (!trouble(t)) hits.push([i, j, t]);
      }
      const fs = uniq(hits.flatMap(h => [faceOf(h[0]), faceOf(h[1])]));
      if (hits.length && fs.length <= 3) {
        use(hits.flatMap(h => [h[0], h[1]]));
        if (hits.length === 1) {
          const [i, j, t] = hits[0];
          out.fix = t;
          out.title = 'Two squares look mixed up';
          out.text = 'Please recheck the ' + sidesText(out.sides) + '. The flashing ' + COLOURS[c[i]] + ' and ' + COLOURS[c[j]] + ' squares are probably the wrong way round.';
        } else {
          out.title = 'Some squares look mixed up';
          out.text = 'Please recheck the ' + sidesText(out.sides) + ', especially the flashing squares.';
        }
        return out;
      }
      const b = x.bad.find(v => v.why === 'unreal') || x.bad[0], name = b.spots.length === 3 ? 'corner' : 'edge';
      use(b.twin ? b.spots.concat(b.twin) : b.spots);
      out.title = b.twin ? 'The same piece shows up twice' : 'That piece can’t exist';
      out.text = b.twin
        ? 'Two ' + name + ' pieces are both ' + list(b.spots.map(s => COLOURS[c[s]])) + ', but a cube only has one. Please recheck the ' + sidesText(out.sides) + '.'
        : 'Where the ' + sidesText(out.sides) + ' meet, I see ' + list(b.spots.map(s => COLOURS[c[s]])) + ' on one ' + name + ' piece. No cube has that piece. Please recheck the ' + sidesText(out.sides) + '.';
      return out;
    }
    // Every piece is real, but this arrangement can't be reached by turning. The colours alone can't say which side.
    const order = leastSure([2, 1, 5, 4, 0, 3]);
    out.sides = sure ? order.slice(0, 2) : [order[0]];
    out.title = { corner: 'One corner looks twisted', edge: 'One edge looks flipped', swap: 'Two pieces look swapped' }[kind];
    out.text = 'No amount of turning can make this cube. Please recheck the ' + sidesText(out.sides) + ' first, then the others. ' +
      'If every square matches your real cube, ' + { corner: 'a corner has been twisted by accident. Ask a grown-up to twist one corner round, then scan again.', edge: 'an edge piece was put in backwards. A grown-up will need to pop it out and flip it.', swap: 'the cube was taken apart and put back wrongly. A grown-up will need to rebuild it.' }[kind];
    return out;
  }

  root.Cube = { COLOURS, SIDES, FACE, SPOT, TURN, CORNERS, EDGES, HOLD_TOP, solved, turn, run, inverse, isSolved, scramble, words, pieces, trouble, diagnose, counts, find, dot, cross };
  if (typeof module !== 'undefined') module.exports = root.Cube;
})(typeof self !== 'undefined' ? self : globalThis);
