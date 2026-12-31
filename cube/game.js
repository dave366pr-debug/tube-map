/* The on-screen cube to play with when there is no real one. Swipe a row to turn it. The helper works out a route
   from wherever the cube is, shows it one step at a time, and can do one step or all of them. */
'use strict';
const gameView = new View($('gamecube'), { swipe: m => swiped(m) });
let plan = null, hinting = false, helper = null, line = [], moving = false, thinking = false;
const G = () => mem.game;

$('toy').addEventListener('click', openGame);
LEVELS.forEach(l => {
  const b = document.createElement('button'), s = document.createElement('small'); b.className = 'big'; s.textContent = l.n + ' moves'; b.append(l.name, s);
  b.addEventListener('click', () => {
    let c; do c = Cube.run(Cube.solved(), Cube.scramble(l.n)); while (Cube.isSolved(c));
    mem.game = { cube: c, done: [], helped: 0, hints: 0 }; save(); openGame();
  });
  $('glevels').append(b);
});
function openGame() {
  stopHelping(); plan = null; line = []; go('game');
  const on = !!G(); $('gpick').hidden = on; $('gplay').hidden = !on; $('gnew').style.visibility = on ? '' : 'hidden';
  if (!on) return;
  gameView.settle(false); $('gback').textContent = 'See the back';
  gameView.show(G().cube); tell('Your turn', 'Swipe a row on the cube to turn it. Drag beside the cube to look round.');
}
$('gnew').addEventListener('click', () => { mem.game = null; save(); openGame(); });

function tell(title, text, face = -1) {
  $('gwhich').textContent = title; $('ghow').textContent = text;
  if (face < 0) $('gchip').removeAttribute('style'); else $('gchip').style.background = PAINT[face];
  const n = G() ? G().done.length : 0;
  $('gcount').textContent = n + (n === 1 ? ' turn' : ' turns');
  $('gundo').disabled = !n;
}
function stopHelping() { helper = null; hinting = false; $('gall').textContent = 'Finish it for me'; }

/* ---------- turning ---------- */
function swiped(m) {
  if (!G() || thinking) return;
  if (helper) stopHelping(); // touching the cube takes over from the helper
  if (m === null) { tell('Middles stay put', 'Swipe one of the outside rows instead.'); return; }
  if (line.length < 3) line.push(m);
  if (!moving) work();
}
async function work() {
  const g = G();
  moving = true;
  while (line.length && g === G() && screen === 'game') await make(line.shift(), 230);
  moving = false;
}
// one turn, by the player or the helper; false if the game was left meanwhile
async function make(m, ms, undo = false) {
  const g = G();
  g.cube = Cube.turn(g.cube, m); // remembered straight away, so closing the app never loses a turn
  if (undo) g.done.pop(); else g.done.push(m);
  if (plan) follow(m);
  if (Cube.isSolved(g.cube)) mem.game = null;
  save();
  await gameView.turn(m, ms);
  if (screen !== 'game' || (G() && G() !== g)) return false;
  gameView.show(g.cube);
  if (!G()) { finish(g); return false; }
  if (hinting && plan) showHint(); else { hinting = false; tell('Your turn', 'Swipe a row to turn it. Stuck? Ask for a hint.'); }
  return true;
}
function follow(m) { // keep the route up to date, or drop it if the player went another way
  if ((plan[0] / 3 | 0) !== (m / 3 | 0)) { plan = null; hinting = false; return; }
  const left = (plan[0] % 3 - m % 3 + 4) % 4;
  if (left) plan[0] = (m / 3 | 0) * 3 + left - 1; else { plan.shift(); hinting = false; }
}
function finish(g) {
  stopHelping(); line = [];
  const n = g.done.length, turns = n + (n === 1 ? ' turn' : ' turns');
  if (g.helped >= n) win('All done!', 'I did that one. Your go next?', true, openGame);
  else win('You did it!', 'Solved in ' + turns + (g.helped || g.hints ? ', with a little help.' : ', all by yourself!'), true, openGame);
}
$('gundo').addEventListener('click', async () => {
  if (moving || thinking || !G() || !G().done.length) return;
  stopHelping(); moving = true;
  await make(Cube.inverse(G().done[G().done.length - 1]), 230, true); moving = false;
});
$('gback').addEventListener('click', () => {
  const back = gameView.rest[1] > 0; gameView.settle(back); $('gback').textContent = back ? 'See the front' : 'See the back';
  if (back && hinting) { hinting = false; gameView.show(G().cube); tell('Round the back', 'Tap “Give me a hint” to come back to the front.'); }
});

/* ---------- helping ---------- */
function front() { if (gameView.rest[1] < 0) gameView.settle(false); $('gback').textContent = 'See the back'; }
function showHint() {
  const m = plan[0], w = Cube.words(m), n = plan.length;
  gameView.show(G().cube, m); tell(w.side + ':', w.how + '. ' + (n === 1 ? 'Last one!' : n + ' moves to go.'), m / 3 | 0);
}
async function route() { // work out the rest of the way, tested on the virtual cube like every other answer
  if (plan && plan.length && Cube.isSolved(Cube.run(G().cube, plan))) return true;
  const g = G(), from = g.cube; thinking = true; tell('Thinking…', '');
  let p = null; try { p = await solveInBackground(from); } catch {}
  thinking = false;
  if (g !== G() || screen !== 'game') return false;
  if (!p || !Cube.isSolved(Cube.run(from, p))) { tell('Sorry', 'I couldn’t work that out. Please try again.'); return false; }
  plan = p; return true;
}
$('ghint').addEventListener('click', async () => {
  if (moving || thinking) return;
  stopHelping(); front();
  if (await route()) { hinting = true; G().hints++; save(); showHint(); }
});
async function help(all) {
  if (moving || thinking) return;
  const me = helper = {}; front(); // set to null when the player takes over
  if (all) $('gall').textContent = 'Stop';
  if (await route()) do {
    hinting = true; showHint(); await pause(all ? 450 : 700);
    if (me !== helper || screen !== 'game' || !G()) return;
    G().helped++; moving = true; const on = await make(plan[0], all ? 420 : 600); moving = false;
    if (!on) return;
    if (line.length) { work(); return; }
  } while (all && me === helper && plan && plan.length);
  if (me === helper) { stopHelping(); if (G()) { gameView.show(G().cube); if (plan) tell('Your turn', 'Swipe a row to turn it, or tap again for another.'); } }
}
$('gstep').addEventListener('click', () => help(false));
$('gall').addEventListener('click', () => {
  if (helper) { stopHelping(); if (G() && !moving) gameView.show(G().cube); tell('Your turn', 'I’ve stopped. Carry on from here.'); return; }
  help(true);
});
