/* node cube/test/colours.test.js     pretend rooms: how often are all 54 squares read correctly? */
const Cube = require('../cube.js'), Colours = require('../colours.js');
let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const wob = a => 1 + (rnd() * 2 - 1) * a, enc = v => Math.round(255 * Math.min(1, Math.max(0, v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)));
const lin = v => ((v / 255 + .055) / 1.055) ** 2.4;
const ROOMS = { // red green blue strength of the light; side-to-side shadow; square-to-square unevenness; camera re-tinting between shots
  'daylight': [[1, 1, 1], .25, .08, .04], 'warm bulb': [[1.25, .95, .55], .25, .08, .05], 'very warm lamp': [[1.4, .85, .35], .3, .1, .05],
  'cool office light': [[.85, 1, 1.2], .25, .08, .05], 'dim room': [[.35, .3, .22], .35, .12, .06], 'uneven, tinting drifts': [[1.15, .95, .7], .4, .15, .12]
};
for (const [name, [light, shade, uneven, drift]] of Object.entries(ROOMS)) {
  let whole = 0, wrong = 0, first = 0, warned = 0; const N = 300;
  for (let t = 0; t < N; t++) {
    const cube = Cube.run(Cube.solved(), Cube.scramble(25, rnd));
    const stickers = Colours.TYPICAL.map(c => c.map(v => lin(v) * wob(.2) + .008)); // every brand of cube differs
    const rgb = [], soFar = Array(54).fill(null);
    for (let f = 0; f < 6; f++) {
      const b = 1 - rnd() * shade, tint = [wob(drift), wob(drift), wob(drift)], gx = (rnd() - .5) * uneven, gy = (rnd() - .5) * uneven;
      for (let i = 0; i < 9; i++) rgb[f * 9 + i] = [0, 1, 2].map(k => enc(stickers[cube[f * 9 + i]][k] * light[k] * tint[k] * b * (1 + gx * (i % 3 - 1) + gy * ((i / 3 | 0) - 1)) * wob(.04) + .006));
    }
    for (const f of [2, 1, 5, 4, 0, 3]) { for (let i = 0; i < 9; i++) soFar[f * 9 + i] = rgb[f * 9 + i]; const r = Colours.readSide(soFar, f); first += r.colours.filter((c, i) => c !== cube[f * 9 + i]).length; if (r.looksLike !== null) warned++; }
    const bad = Colours.readAll(rgb).colours.filter((c, i) => c !== cube[i]).length;
    wrong += bad; if (!bad) whole++;
  }
  console.log(`${name}: whole cube right ${(100 * whole / N).toFixed(1)}%, squares right ${(100 - 100 * wrong / N / 48).toFixed(2)}%, first guess right ${(100 - 100 * first / N / 48).toFixed(1)}%, false "wrong side" hints ${(100 * warned / N / 6).toFixed(1)}%`);
}
