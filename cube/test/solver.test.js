/* node cube/test/solver.test.js [how many cubes] [seed]    solves random cubes
   node cube/test/solver.test.js impossible               tries cubes that can't exist */
const assert = require('assert');
const Cube = require('../cube.js'), Solver = require('../solver.js');
const IMPOSSIBLE = process.argv[2] === 'impossible';
let seed = +process.argv[3] || 20261231;
const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; };

// --- the virtual cube behaves like a cube
const S = Cube.solved();
for (let m = 0; m < 18; m++) assert(Cube.isSolved(Cube.run(S, [m, Cube.inverse(m)])));
{ let c = S, n = 0; do { c = Cube.run(c, [3, 0, 5, 2]); n++; } while (!Cube.isSolved(c)); assert.equal(n, 6); }  // well-known: order 6
{ let c = S, n = 0; do { c = Cube.run(c, [3, 0]); n++; } while (!Cube.isSolved(c)); assert.equal(n, 105); }      // well-known: order 105

// --- the words match what the turn really does
const DIR = { left: [-1, 0, 0], right: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
for (let m = 0; m < 18; m++) {
  const w = Cube.words(m), f = m / 3 | 0, q = m % 3 === 1 ? m - 1 : m;
  const [, where, , dir] = w.how.match(/(front|top) (row|edge) moves (\w+)$/);
  const n = Cube.FACE[f].n, face = where === 'front' ? 2 : 0;
  const from = Cube.SPOT.findIndex(s => s.face === face && Cube.dot(s.p, n) === 1 && Cube.SPOT.filter(t => t.face === face && Cube.dot(t.p, n) === 1).every(t => Math.abs(Cube.dot(t.p, Cube.cross(n, s.n))) >= Math.abs(Cube.dot(s.p, Cube.cross(n, s.n)))));
  const to = Cube.TURN[q].indexOf(from);
  assert.deepEqual(Cube.FACE[Cube.SPOT[to].face].n, DIR[dir], w.side + ': ' + w.how);
}
console.log('Virtual cube and wording: OK (all 18 turns)');

// --- random cubes, every possible arrangement equally likely
function randomCube() {
  const parity = p => p.reduce((k, v, i) => k ^ p.slice(0, i).filter(u => u > v).length & 1, 0);
  for (;;) {
    const cp = shuffle([...Array(8).keys()]), ep = shuffle([...Array(12).keys()]);
    if (parity(cp) !== parity(ep)) continue;
    const co = cp.map(() => rnd() * 3 | 0), eo = ep.map(() => rnd() * 2 | 0);
    co[7] = (30 - co.slice(0, 7).reduce((a, b) => a + b)) % 3; eo[11] = eo.slice(0, 11).reduce((a, b) => a ^ b);
    return build(cp, co, ep, eo);
  }
}
function build(cp, co, ep, eo) {
  const c = S.slice();
  Cube.CORNERS.forEach((q, i) => q.forEach((_, k) => { c[q[(k + co[i]) % 3]] = Cube.CORNERS[cp[i]][k] / 9 | 0; }));
  Cube.EDGES.forEach((q, i) => q.forEach((_, k) => { c[q[(k + eo[i]) % 2]] = Cube.EDGES[ep[i]][k] / 9 | 0; }));
  return c;
}
if (!IMPOSSIBLE) {
const N = +process.argv[2] || 2000;
let t = Date.now(); Solver.init(); console.log('Getting ready: ' + (Date.now() - t) + ' ms');
const len = {}, times = []; let solved = 0;
for (let i = 0; i < N; i++) {
  const c = i % 2 ? randomCube() : Cube.run(S, Cube.scramble(25, rnd));
  assert.equal(Cube.trouble(c), '');
  t = Date.now(); const s = Solver.solve(c, { minMs: 0 }); times.push(Date.now() - t);
  assert(Cube.isSolved(s.reduce(Cube.turn, c)), 'NOT SOLVED: ' + c.join('')); solved++;
  len[s.length] = (len[s.length] || 0) + 1;
}
times.sort((a, b) => a - b);
console.log(`Random cubes solved: ${solved} of ${N}`);
console.log('Moves needed:', JSON.stringify(len));
console.log(`Time: typical ${times[N >> 1]} ms, 99% under ${times[N * .99 | 0]} ms, slowest ${times[N - 1]} ms`);

// --- gentle scrambles get short answers; special cubes
assert.deepEqual(Solver.solve(S), []);
for (let i = 0; i < 100; i++) { const k = 1 + i % 7, c = Cube.run(S, Cube.scramble(k, rnd)); assert(Solver.solve(c, { minMs: 300 }).length <= k); }
const flipAll = build([...Array(8).keys()], Array(8).fill(0), [...Array(12).keys()], Array(12).fill(1));
const sf = Solver.solve(flipAll); assert(Cube.isSolved(Cube.run(flipAll, sf)));
console.log('Short scrambles: never longer than the scramble (100 of 100). Hardest known pattern: ' + sf.length + ' moves');
}

// --- impossible cubes must all be refused, with a named side
if (IMPOSSIBLE) {
const tally = {}; const helpful = {};
const refuse = (name, c, truth) => {
  const d = Cube.diagnose(c);
  if (Cube.trouble(c) === '') return false;
  assert(!d.ok && d.title && d.sides.length && /side/.test(d.text), name + ' ' + JSON.stringify(d));
  assert(!d.fix || Cube.trouble(d.fix) === ''); assert.throws(() => Solver.solve(c));
  tally[name] = (tally[name] || 0) + 1;
  if (truth && truth.some(f => d.sides.includes(f))) helpful[name] = (helpful[name] || 0) + 1;
  return true;
};
const must = (...a) => assert(refuse(...a), a[0] + ' was accepted');
for (let i = 0; i < 1000; i++) {
  const c = randomCube(), x = Cube.pieces(c);
  let y = { ...x, co: x.co.slice() }; y.co[rnd() * 8 | 0] += 1 + (rnd() * 2 | 0); y.co = y.co.map(v => v % 3); must('one corner twisted', build(y.cp, y.co, y.ep, y.eo));
  y = { ...x, eo: x.eo.slice() }; y.eo[rnd() * 12 | 0] ^= 1; must('one edge flipped', build(y.cp, y.co, y.ep, y.eo));
  y = { ...x, ep: x.ep.slice() };[y.ep[0], y.ep[5]] = [y.ep[5], y.ep[0]]; must('two edges swapped', build(y.cp, y.co, y.ep, y.eo));
  y = { ...x, cp: x.cp.slice() };[y.cp[2], y.cp[7]] = [y.cp[7], y.cp[2]]; must('two corners swapped', build(y.cp, y.co, y.ep, y.eo));
  let j; do j = rnd() * 54 | 0; while (j % 9 === 4);
  let w = c.slice(); w[j] = (w[j] + 1 + (rnd() * 5 | 0)) % 6; must('one square wrong', w, [j / 9 | 0]);
  let k; do k = rnd() * 54 | 0; while (k % 9 === 4 || c[k] === c[j]);
  w = c.slice();[w[j], w[k]] = [w[k], w[j]]; refuse('two squares mixed up', w, [j / 9 | 0, k / 9 | 0]);
  const f = rnd() * 6 | 0; w = c.slice(); for (let a = 0; a < 9; a++) w[f * 9 + a] = c[f * 9 + [6, 3, 0, 7, 4, 1, 8, 5, 2][a]];
  refuse('side held wrong way', w, [f]);
}
must('blank square', [-1].concat(S.slice(1))); must('all one colour', S.map(() => 0));
console.log('Impossible cubes refused:'); for (const k in tally) console.log(`  ${k}: ${tally[k]}` + (helpful[k] ? `, right side named ${helpful[k]}` : ''));
}
