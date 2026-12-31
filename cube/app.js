/* The screens. Everything stays on this phone: photos are read, turned into colours and forgotten. */
'use strict';
const $ = id => document.getElementById(id);
const ORDER = [2, 1, 5, 4, 0, 3]; // green, orange, blue, red, yellow, white
const INK = ['#15111f', '#15111f', '#fff', '#15111f', '#fff', '#fff'];
const cap = s => s[0].toUpperCase() + s.slice(1);
const LEVELS = [{ id: 'easy', name: 'A little', n: 4 }, { id: 'mid', name: 'Quite a lot', n: 9 }, { id: 'full', name: 'Completely', n: 20 }];

/* ---------- memory (on this phone only) ---------- */
const KEY = 'untwist-v1';
const blank = () => ({ cube: Cube.solved().map((c, i) => i % 9 === 4 ? c : -1), rgb: Array(54).fill(null), fixed: Array(54).fill(-1), done: [] });
let mem = { scan: blank(), play: null, best: {}, game: null };
try { mem = { ...mem, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch {} };

/* ---------- moving between screens ---------- */
let screen = 'home', wake = null;
function go(name) {
  screen = name;
  document.querySelectorAll('section').forEach(s => { s.hidden = s.id !== name; });
  document.body.classList.toggle('bold', name === 'home' || name === 'win');
  if (name !== 'side') stopCamera();
  if (name !== 'win') confettiStop();
  if (name === 'home') home();
  awake();
  scrollTo(0, 0);
}
async function awake() { // keep the screen on while following moves or racing
  const want = (screen === 'play' || screen === 'timer' || screen === 'game') && !document.hidden;
  try {
    if (want && !wake && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
    else if (!want && wake) { await wake.release(); }
  } catch {}
}
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { if (clock.on) clockStop(); go(b.dataset.go); }));

/* ---------- home ---------- */
const homeView = new View($('homecube'), { drag: true });
const still = matchMedia('(prefers-reduced-motion: reduce)');
let idle = 0;
async function home() {
  const p = mem.play;
  $('toy').textContent = mem.game ? 'Carry on playing' : 'Play without a cube';
  $('carry').hidden = !p;
  $('carry').textContent = p && p.kind === 'scramble' ? 'Carry on scrambling' : 'Carry on solving';
  $('solve').classList.toggle('go', !p);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  $('install').hidden = standalone || !/iPhone|iPad/.test(navigator.userAgent) || self !== top;
  const me = ++idle, ms = Cube.scramble(6), wait = t => new Promise(r => setTimeout(r, t));
  homeView.show(Cube.run(Cube.solved(), ms));
  if (still.matches) return;
  for (;;) for (const m of [...ms.slice().reverse().map(Cube.inverse), null, ...ms]) {
    await wait(m === null ? 1600 : 420);
    if (me !== idle || screen !== 'home') return;
    while (document.hidden) await wait(500);
    if (m !== null) await homeView.turn(m, 520);
  }
}
$('solve').addEventListener('click', () => { mem.scan = blank(); save(); openSide(0, 'camera'); });
$('fillin').addEventListener('click', () => { mem.scan = blank(); save(); openSide(0, 'hand'); });
$('race').addEventListener('click', () => openRace());
$('carry').addEventListener('click', () => openPlay(mem.play));

/* ---------- camera ---------- */
let stream = null, asking = 0, cameraBroken = '';
function stopCamera() { asking++; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('video').srcObject = null; }
async function startCamera() {
  const v = $('video');
  if (stream && stream.active) { v.play().catch(() => {}); return true; }
  const me = ++asking;
  try {
    if (!navigator.mediaDevices) throw new Error('none');
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } });
    if (me !== asking) { s.getTracks().forEach(t => t.stop()); return false; }
    stream = s; v.srcObject = s; cameraBroken = '';
    s.getVideoTracks()[0].addEventListener('ended', () => { if (stream === s) { stream = null; if (mode === 'camera' && screen === 'side') setMode('camera'); } });
    await v.play().catch(() => {});
    return true;
  } catch (e) {
    if (me !== asking) return false;
    cameraBroken = e && e.name === 'NotAllowedError' ? 'The camera isn’t allowed at the moment. You can use a photo or pick the colours by hand.' : 'I can’t reach the camera here. You can use a photo or pick the colours by hand.';
    return false;
  }
}
document.addEventListener('visibilitychange', () => {
  awake();
  if (screen !== 'side') return;
  if (document.hidden) stopCamera(); else if (mode === 'camera') setMode('camera');
});

/* ---------- one side ---------- */
const holdView = new View($('holdcube'), { zoom: 1.12 });
let step = 0, mode = 'camera', sel = 0, byHand = false;
const faceNow = () => ORDER[step];
const HOW = ['', 'Turn the whole cube to the next side. ', 'Turn the whole cube once more. ', 'And once more. ', 'Go back to green at the front, then tip the top towards you. ', 'Go back to green at the front, then tip the bottom towards you. '];

function openSide(i, how, only = false) {
  step = i; if (how === 'hand') byHand = true; else if (how === 'camera') byHand = false;
  const f = faceNow(), n = Cube.COLOURS[f], top = Cube.HOLD_TOP[f];
  go('side');
  $('sidename').textContent = cap(n) + ' side';
  $('sidecount').textContent = (i + 1) + ' of 6';
  paintHold();
  $('holdcube').setAttribute('aria-label', n + ' in front, ' + Cube.COLOURS[top] + ' on top');
  $('holdtext').innerHTML = (only ? '' : HOW[i]) + `Hold it with <b>${n}</b> facing you and <b>${Cube.COLOURS[top]}</b> on top.`;
  setMode(how);
}
/* the little cube, held as asked, filled with everything known so far */
function paintHold() {
  const f = faceNow(), F = Cube.FACE[f].n, T = Cube.FACE[Cube.HOLD_TOP[f]].n, X = Cube.cross(T, F);
  const real = v => [0, 1, 2].map(i => X[i] * v[0] + T[i] * v[1] + F[i] * v[2] + 0);
  holdView.show(Cube.SPOT.map(s => mem.scan.cube[Cube.find(real(s.p), real(s.n))]));
}
async function setMode(m) {
  mode = m;
  const edit = m === 'edit' || m === 'hand';
  $('act-camera').hidden = m !== 'camera'; $('act-photo').hidden = m !== 'photo'; $('act-edit').hidden = !edit;
  $('video').hidden = m !== 'camera'; $('photo').hidden = m !== 'photo';
  $('grid').hidden = edit; $('tiles').hidden = $('palette').hidden = !edit;
  $('stagemsg').hidden = true;
  if (edit) {
    const f = faceNow(), holes = [...Array(9).keys()].filter(i => mem.scan.cube[f * 9 + i] < 0);
    sel = holes.length ? holes[0] : 0;
    paintSide();
    return;
  }
  if (m === 'photo') { $('sidehint').textContent = 'Drag and pinch the photo until the grid fits the squares.'; return; }
  $('sidehint').textContent = 'Fill the grid with the side. Good light helps.';
  $('snap').disabled = true;
  const ok = await startCamera();
  if (mode !== 'camera' || screen !== 'side') return;
  $('snap').disabled = !ok;
  if (!ok && cameraBroken) { $('stagemsg').textContent = cameraBroken; $('stagemsg').hidden = false; $('sidehint').textContent = ''; }
}

/* a square picture of just the grid area, 360 dots across */
const shot = document.createElement('canvas'); shot.width = shot.height = 360;
const GRID = .8; // the grid fills this much of the stage
function readPixels(src, x, y, s) {
  const g = shot.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, 360, 360);
  g.drawImage(src, x, y, s, s, 0, 0, 360, 360);
  const rgb = Colours.sample(g.getImageData(0, 0, 360, 360).data, 360);
  g.clearRect(0, 0, 360, 360); // the picture is gone from here on
  const f = faceNow(), S = mem.scan;
  for (let i = 0; i < 9; i++) { S.rgb[f * 9 + i] = rgb[i]; S.fixed[f * 9 + i] = -1; }
  const r = Colours.readSide(S.rgb, f);
  r.colours.forEach((c, i) => { S.cube[f * 9 + i] = c; });
  byHand = false; save();
  setMode('edit');
  if (r.looksLike !== null) $('sidehint').textContent = `Is this the ${Cube.COLOURS[f]} side? The middle looks ${Cube.COLOURS[r.looksLike]} to me.`;
}
$('snap').addEventListener('click', () => {
  const v = $('video'), w = v.videoWidth, h = v.videoHeight;
  if (!w) return;
  const s = Math.min(w, h) * GRID;
  readPixels(v, (w - s) / 2, (h - s) / 2, s);
});

/* photo from the phone, lined up by hand */
let pic = null, at = { x: 0, y: 0, k: 1, min: 1 };
$('usephoto').addEventListener('click', () => $('file').click());
$('otherphoto').addEventListener('click', () => $('file').click());
$('tocamera').addEventListener('click', () => { pic = null; setMode('camera'); });
$('file').addEventListener('change', () => {
  const file = $('file').files[0]; $('file').value = '';
  if (!file) return;
  const url = URL.createObjectURL(file), im = new Image();
  im.onload = () => {
    URL.revokeObjectURL(url);
    const big = Math.max(im.naturalWidth, im.naturalHeight), k = Math.min(1, 1600 / big);
    pic = document.createElement('canvas'); pic.width = Math.round(im.naturalWidth * k); pic.height = Math.round(im.naturalHeight * k);
    pic.getContext('2d').drawImage(im, 0, 0, pic.width, pic.height);
    at.min = 1 / Math.min(pic.width, pic.height); at.k = at.min; at.x = pic.width / 2; at.y = pic.height / 2; // x,y: photo point in the middle; k: stage widths per photo dot
    $('zoom').value = 0; setMode('photo'); drawPhoto();
  };
  im.onerror = () => { URL.revokeObjectURL(url); $('sidehint').textContent = 'I couldn’t open that picture. Please try another one.'; };
  im.src = url;
});
function drawPhoto() {
  const c = $('photo'); c.width = c.height = 900;
  at.k = Math.max(at.min * .6, Math.min(at.min * 8, at.k));
  at.x = Math.max(0, Math.min(pic.width, at.x)); at.y = Math.max(0, Math.min(pic.height, at.y));
  const s = at.k * 900; c.getContext('2d').drawImage(pic, 450 - at.x * s, 450 - at.y * s, pic.width * s, pic.height * s);
}
$('zoom').addEventListener('input', () => { at.k = at.min * 8 ** ($('zoom').value / 100); drawPhoto(); });
{
  const p = $('photo'), touch = new Map();
  const spread = () => { const [a, b] = [...touch.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  p.addEventListener('pointerdown', e => { try { p.setPointerCapture(e.pointerId); } catch {} touch.set(e.pointerId, [e.clientX, e.clientY]); });
  p.addEventListener('pointermove', e => {
    const was = touch.get(e.pointerId); if (!was || !pic) return;
    const wide = p.clientWidth * at.k, before = touch.size === 2 ? spread() : 0;
    touch.set(e.pointerId, [e.clientX, e.clientY]);
    at.x -= (e.clientX - was[0]) / wide / touch.size; at.y -= (e.clientY - was[1]) / wide / touch.size;
    if (before) { at.k *= spread() / before; $('zoom').value = 100 * Math.log(Math.max(1, at.k / at.min)) / Math.log(8); }
    drawPhoto();
  });
  for (const n of ['pointerup', 'pointercancel']) p.addEventListener(n, e => touch.delete(e.pointerId));
}
$('photook').addEventListener('click', () => { const s = GRID / at.k, p = pic; readPixels(p, at.x - s / 2, at.y - s / 2, s); pic = null; });

/* colours of one side, tap to change */
Cube.COLOURS.forEach((n, c) => {
  const b = document.createElement('button'); b.textContent = cap(n); b.style.background = PAINT[c]; b.style.color = INK[c];
  b.addEventListener('click', () => {
    const f = faceNow(), S = mem.scan;
    S.cube[f * 9 + sel] = c; S.fixed[f * 9 + sel] = c; flagged = [];
    const hole = [...Array(9).keys()].find(i => S.cube[f * 9 + i] < 0);
    if (hole !== undefined) sel = hole;
    save(); paintSide();
  });
  $('palette').append(b);
});
for (let i = 0; i < 9; i++) {
  const b = document.createElement('button');
  b.addEventListener('click', () => { sel = i; paintSide(); });
  $('tiles').append(b);
}
let flagged = [];
function paintSide() {
  const f = faceNow(), S = mem.scan, holes = S.cube.slice(f * 9, f * 9 + 9).filter(c => c < 0).length;
  if (sel === 4) sel = 0;
  paintHold();
  [...$('tiles').children].forEach((b, i) => {
    const c = S.cube[f * 9 + i];
    b.style.background = c < 0 ? '' : PAINT[c];
    b.className = (i === sel ? 'on' : '') + (flagged.includes(f * 9 + i) ? ' flash' : '');
    b.disabled = i === 4;
    b.setAttribute('aria-label', `Square ${i + 1}: ${c < 0 ? 'empty' : Cube.COLOURS[c]}`);
  });
  $('sidehint').textContent = holes ? 'Tap a colour for the square with the white ring.' : 'Do these match? Tap any wrong square, then tap its real colour.';
  $('sideok').disabled = holes > 0;
  $('again').textContent = byHand ? 'Use the camera' : 'Scan this side again';
  $('toall').hidden = !S.done.length;
}
$('byhand').addEventListener('click', () => { stopCamera(); byHand = true; setMode('hand'); });
$('again').addEventListener('click', () => { byHand = false; setMode('camera'); });
$('toall').addEventListener('click', () => openAll());
$('sideok').addEventListener('click', () => {
  const S = mem.scan, f = faceNow(); flagged = [];
  if (!S.done.includes(f)) S.done.push(f);
  const next = ORDER.findIndex(x => !S.done.includes(x));
  if (next < 0) finishScan();
  save();
  if (next < 0) openAll(); else openSide(next, byHand ? 'hand' : 'camera');
});

/* With all six middles known, read everything again. What the person approved stays unless it can't be right. */
function finishScan() {
  const S = mem.scan;
  if (S.rgb.every(Boolean)) {
    const r = Colours.readAll(S.rgb, S.fixed); S.sure = r.sure;
    if (Cube.trouble(S.cube) && (!Cube.trouble(r.colours) || Cube.trouble(S.cube) === 'count')) S.cube = r.colours;
  } else S.sure = null;
}

/* ---------- all six sides ---------- */
function openAll(d) {
  const S = mem.scan, net = $('net'); go('all'); net.textContent = '';
  $('trouble').hidden = !d; $('allhint').hidden = !!d; flagged = d ? d.squares : [];
  if (d) {
    $('ttitle').textContent = d.title; $('ttext').textContent = d.text; $('tfix').hidden = !d.fix;
    $('tfix').onclick = () => { S.cube = d.fix; S.fixed = d.fix.map((c, i) => i % 9 === 4 ? -1 : c); save(); openAll(); $('allhint').textContent = 'Fixed. Do these match your cube now?'; };
  } else $('allhint').textContent = 'Do these match your cube? Tap a side to change it.';
  ORDER.forEach((f, i) => {
    const b = document.createElement('button'), m = document.createElement('div'); m.className = 'mini';
    for (let k = 0; k < 9; k++) { const t = document.createElement('i'), c = S.cube[f * 9 + k]; if (c >= 0) t.style.background = PAINT[c]; if (flagged.includes(f * 9 + k)) t.className = 'flash'; m.append(t); }
    if (d && d.sides.includes(f)) b.className = 'look';
    b.append(m, cap(Cube.COLOURS[f]) + (d && d.sides.includes(f) ? ': recheck' : ' side'));
    b.addEventListener('click', () => { byHand = !S.rgb[f * 9]; openSide(i, 'edit', true); });
    net.append(b);
  });
}
$('restart').addEventListener('click', () => { mem.scan = blank(); save(); openSide(0, 'camera'); });
$('work').addEventListener('click', async () => {
  const cube = mem.scan.cube.slice(), d = Cube.diagnose(cube, mem.scan.sure);
  if (!d.ok) { openAll(d); return; }
  if (Cube.isSolved(cube)) { win('It’s already solved!', 'Nothing to do. Well done!'); return; }
  $('busy').hidden = false; busyView.show(cube);
  const t0 = Date.now();
  let moves = null;
  try { moves = await solveInBackground(cube); } catch {}
  // second, separate test on the virtual cube before anything is shown
  const good = moves && Cube.isSolved(Cube.run(cube, moves));
  await new Promise(r => setTimeout(r, Math.max(0, 700 - (Date.now() - t0))));
  $('busy').hidden = true;
  if (screen !== 'all') return;
  if (!good) { openAll({ title: 'Something went wrong', text: 'I couldn’t find an answer that passed my test. Please check every side and try again.', sides: [], squares: [], fix: null }); return; }
  openPlay({ kind: 'solve', cube, moves, i: -1 });
});
const busyView = new View($('busycube'));

/* ---------- solver, in the background ---------- */
let worker = null, jobs = new Map(), jobId = 0;
function startWorker() {
  worker = new Worker('worker.js');
  worker.onmessage = ({ data }) => { const j = jobs.get(data.id); if (!j) return; jobs.delete(data.id); clearTimeout(j.t); data.error ? j.no(new Error(data.error)) : j.yes(data.moves); };
  worker.onerror = () => { jobs.forEach(j => { clearTimeout(j.t); j.no(new Error('worker')); }); jobs.clear(); worker.terminate(); worker = null; };
  worker.postMessage({ id: 0 });
}
function solveInBackground(cube) {
  if (!worker) startWorker();
  return new Promise((yes, no) => {
    const id = ++jobId, t = setTimeout(() => { jobs.delete(id); worker.terminate(); worker = null; no(new Error('slow')); }, 40000);
    jobs.set(id, { yes, no, t }); worker.postMessage({ id, cube });
  });
}

/* ---------- following the moves ---------- */
const playView = new View($('playcube'), { drag: true });
let P = null, states = [], turning = 0;
function openPlay(p) {
  P = p; states = [p.cube]; p.moves.forEach(m => states.push(Cube.turn(states[states.length - 1], m)));
  mem.play = p; go('play');
  $('playname').textContent = p.kind === 'solve' ? 'Solving' : 'Scrambling';
  $('lost').textContent = p.kind === 'solve' ? 'I’m lost' : 'Skip';
  playStep();
}
const pause = ms => new Promise(r => setTimeout(r, ms));
async function playStep() {
  const me = ++turning, n = P.moves.length, i = P.i;
  save();
  $('bar').style.width = 100 * (i + 1) / n + '%';
  $('prev').disabled = i < 0; $('replay').disabled = i < 0; $('next').disabled = false;
  if (i < 0) {
    $('counter').textContent = n + (n === 1 ? ' move' : ' moves');
    $('chip').removeAttribute('style'); $('which').textContent = 'Get ready';
    $('how').textContent = (P.kind === 'solve' ? '' : 'Start with a solved cube. ') + 'Hold it with yellow on top, green facing you and orange on the right. Keep it that way!';
    $('next').textContent = 'Start'; playView.show(states[0]);
    return;
  }
  const m = P.moves[i], w = Cube.words(m);
  $('counter').textContent = `Move ${i + 1} of ${n}`;
  $('chip').style.background = PAINT[m / 3 | 0];
  $('which').textContent = w.side + ':'; $('how').textContent = w.how;
  $('next').textContent = i === n - 1 ? 'Finish' : 'Next';
  $('next').disabled = true; // wait for the turn, so a quick double tap can't skip a move
  playView.show(states[i], m);
  await pause(750);
  if (me !== turning) return;
  if (!await playView.turn(m)) return;
  if (me === turning) $('next').disabled = false;
}
$('next').addEventListener('click', () => {
  if (P.i < P.moves.length - 1) { P.i++; playStep(); return; }
  turning++; mem.play = null; save();
  if (P.kind === 'solve') win('Solved!', 'You did it in ' + P.moves.length + (P.moves.length === 1 ? ' move.' : ' moves.')); else openClock(P.level);
});
$('prev').addEventListener('click', () => { if (P.i >= 0) { P.i--; playStep(); } });
$('replay').addEventListener('click', () => playStep());
function lost() { turning++; mem.play = null; mem.scan = blank(); save(); openSide(0, 'camera'); $('sidehint').textContent = 'No problem! Show me the cube as it is now.'; }
$('lost').addEventListener('click', () => { if (P.kind === 'solve') lost(); else { turning++; mem.play = null; save(); openClock(P.level); } });

/* ---------- scramble and race ---------- */
const clock = { on: false, from: 0, spent: 0, level: 'full', timer: 0 };
const nice = ms => { const t = Math.floor(ms / 100) / 10, m = Math.floor(t / 60), s = (t - m * 60).toFixed(1); return m ? m + ':' + s.padStart(4, '0') : s; };
const levelName = id => (LEVELS.find(l => l.id === id) || { name: 'My own scramble' }).name;
LEVELS.forEach(l => {
  const b = document.createElement('button'); b.className = 'big'; b.append(l.name); const s = document.createElement('small'); s.textContent = l.n + ' moves'; b.append(s);
  b.addEventListener('click', () => {
    let ms; do ms = Cube.scramble(l.n); while (Cube.isSolved(Cube.run(Cube.solved(), ms)));
    openPlay({ kind: 'scramble', cube: Cube.solved(), moves: ms, i: -1, level: l.id });
  });
  $('levels').append(b);
});
function openRace() { go('timer'); $('pick').hidden = false; $('clock').hidden = true; bestTimes(['easy', 'mid', 'full', 'own']); }
$('justtime').addEventListener('click', () => openClock('own'));
function openClock(level) {
  Object.assign(clock, { on: false, spent: 0, level });
  go('timer'); $('pick').hidden = true; $('clock').hidden = false; $('done').hidden = true; $('face').disabled = false; $('stuck').hidden = false;
  $('digits').textContent = '0.0'; $('facehint').textContent = 'Tap to start'; bestTimes([level]);
}
const spent = () => clock.spent + (clock.on ? Date.now() - clock.from : 0);
function clockGo() {
  clock.on = true; clock.from = Date.now(); $('face').classList.add('run'); $('facehint').textContent = 'Tap when it’s solved'; $('done').hidden = true; $('stuck').hidden = false;
  clearInterval(clock.timer); clock.timer = setInterval(() => { $('digits').textContent = nice(spent()); }, 100);
}
function clockStop() { clock.spent = spent(); clock.on = false; clearInterval(clock.timer); $('digits').textContent = nice(clock.spent); $('face').classList.remove('run'); }
$('face').addEventListener('click', () => {
  if (!clock.on) { clockGo(); return; }
  if (spent() < 500) return; // a double tap on start
  clockStop(); $('facehint').textContent = 'Is every side one colour?'; $('done').hidden = false; $('stuck').hidden = true; $('face').disabled = true;
});
$('resume').addEventListener('click', () => { $('face').disabled = false; clockGo(); });
$('dropit').addEventListener('click', openRace);
$('stuck').addEventListener('click', () => { clockStop(); lost(); });
$('saveit').addEventListener('click', () => {
  const list = mem.best[clock.level] ||= [], record = !list.length || clock.spent < list[0].ms;
  list.push({ ms: clock.spent, on: Date.now() }); list.sort((a, b) => a.ms - b.ms); list.length = Math.min(5, list.length); save();
  win(record ? 'New best time!' : 'Solved!', 'Your time: ' + nice(clock.spent) + (clock.spent < 60000 ? ' seconds' : ''), true);
});
function bestTimes(ids) {
  const box = $('best'); box.textContent = '';
  const shown = ids.filter(id => (mem.best[id] || []).length);
  shown.forEach(id => {
    const h = document.createElement('h3'), ol = document.createElement('ol'); h.textContent = 'Best times: ' + levelName(id).toLowerCase();
    mem.best[id].slice(0, ids.length > 1 ? 1 : 5).forEach((t, i) => {
      const li = document.createElement('li');
      [i + 1 + '.', nice(t.ms), new Date(t.on).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })].forEach(x => { const s = document.createElement('span'); s.textContent = x; li.append(s); });
      ol.append(li);
    });
    box.append(h, ol);
  });
  if (shown.length && ids.length > 1) {
    const b = document.createElement('button'); b.className = 'clear'; b.textContent = 'Clear best times';
    b.addEventListener('click', () => { if (b.dataset.sure) { mem.best = {}; save(); openRace(); } else { b.dataset.sure = 1; b.textContent = 'Tap again to clear them all'; } });
    box.append(b);
  }
}

/* ---------- celebration ---------- */
const winView = new View($('wincube'), { drag: true });
let party = 0;
let winSecond = () => lost();
function win(title, text, race = false, again = null) {
  go('win'); winSecond = again || (() => lost()); $('winlost').textContent = again ? 'Play again' : 'My cube isn’t solved'; $('wintitle').textContent = title; $('wintext').textContent = text; $('winlost').hidden = !again && (race || !/^Solved/.test(title));
  winView.show(Cube.solved()); confetti();
}
function confettiStop() { party++; const c = $('confetti'); c.width = c.width; }
function confetti() {
  if (still.matches) return;
  const me = ++party, c = $('confetti'), g = c.getContext('2d'), r = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
  c.width = w * r; c.height = h * r;
  const bits = Array.from({ length: 130 }, (_, i) => ({ x: w / 2 + (Math.random() - .5) * 60, y: h * .45, vx: (Math.random() - .5) * 620, vy: -Math.random() * 760 - 120, a: Math.random() * 6, s: 7 + Math.random() * 8, c: PAINT[i % 6] }));
  const t0 = performance.now(); let last = t0;
  const go = t => {
    if (me !== party) return;
    const d = Math.min(.05, Math.max(0, (t - last) / 1000)); last = t;
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    bits.forEach(b => { b.vy += 620 * d; b.vx *= 1 - .7 * d; b.x += b.vx * d; b.y += b.vy * d; b.a += 5 * d; g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 2, b.s, b.s * (.4 + .6 * Math.abs(Math.sin(b.a)))); g.restore(); });
    const yaw = -34 * Math.PI / 180, k = Math.min(1, (t - t0) / 2600); winView.yaw = yaw + Math.PI * 4 * (1 - (1 - k) ** 3); if (k < 1) winView.draw(); else if (!winView.at) { winView.at = 1; winView.yaw = yaw; winView.draw(); }
    if (t - t0 < 5000) requestAnimationFrame(go); else g.clearRect(0, 0, w, h);
  };
  winView.at = 0; requestAnimationFrame(go);
}
$('winhome').addEventListener('click', () => go('home'));
$('winlost').addEventListener('click', () => winSecond());

/* ---------- start ---------- */
go('home');
startWorker();
if ('serviceWorker' in navigator && self === top) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
