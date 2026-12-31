/* node cube/test/app.test.js <scan|photo|hand|race|game|shots>     drives the real app in a phone-sized browser. Needs Playwright. */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const Cube = require('../cube.js'), Colours = require('../colours.js');
const root = path.join(__dirname, '..', '..'), part = process.argv[2], pics = process.argv[3];
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/json' };
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPE[f.split('.').pop()] || 'text/plain' }); r.end(d); });
});
const ORDER = [2, 1, 5, 4, 0, 3];
const WARM = [1.12, .97, .72];
const tint = Colours.TYPICAL.map(c => c.map((v, k) => Math.min(255, Math.round(v * WARM[k]))));
(async () => {
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/cube/`, browser = await chromium.launch();
  const open = async (opt = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: pics ? 2 : 1, ...opt }), p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errors.push(m.text()); });
    p.hosts = new Set(); p.on('request', r => { if (/^http/.test(r.url())) p.hosts.add(r.method() + ' ' + new URL(r.url()).host); });
    return p;
  };
  const pic = async (p, n) => { if (pics) await p.screenshot({ path: `${pics}/${n}.png` }); };
  const colours = p => p.evaluate(() => mem.scan.cube);
  const done = p => { assert.deepEqual(p.errors, []); assert(p.hosts.size === 1 && [...p.hosts][0].startsWith('GET localhost'), [...p.hosts].join()); };
  const fakeCamera = ({ cube, tint }) => { // a camera that sees whichever side the app is asking for, with a logo on the white middle
    navigator.mediaDevices.getUserMedia = async () => {
      const c = document.createElement('canvas'); c.width = 1280; c.height = 960; const g = c.getContext('2d');
      const names = ['yellow', 'orange', 'green', 'white', 'red', 'blue'];
      setInterval(() => {
        const f = names.indexOf((document.getElementById('sidename').textContent || 'green side').split(' ')[0].toLowerCase());
        g.fillStyle = '#6b5a48'; g.fillRect(0, 0, 1280, 960); g.fillStyle = '#111'; g.fillRect(256, 96, 768, 768);
        for (let i = 0; i < 9; i++) { g.fillStyle = `rgb(${tint[cube[f * 9 + i]]})`; g.fillRect(256 + i % 3 * 256 + 14, 96 + (i / 3 | 0) * 256 + 14, 228, 228); }
        if (f === 3) { g.fillStyle = '#1546b0'; g.fillRect(600, 440, 80, 80); }
      }, 40);
      return c.captureStream(25);
    };
  };
  const follow = async (p, cube) => { // press Next all the way, checking the cube on screen at each step
    let c = cube, n = 0;
    await p.click('#next');
    for (;;) {
      await p.waitForFunction(() => !document.getElementById('next').disabled);
      const s = await p.evaluate(() => ({ m: P.moves[P.i], shown: playView.cube, t: which.textContent + ' ' + how.textContent, last: next.textContent === 'Finish', n: P.moves.length, c: counter.textContent }));
      c = Cube.turn(c, s.m); n++; assert.deepEqual(s.shown, c); assert.equal(s.c, `Move ${n} of ${s.n}`);
      const w = Cube.words(s.m); assert.equal(s.t, w.side + ': ' + w.how);
      if (n === 2) { await p.click('#replay'); await p.waitForTimeout(100); await p.waitForFunction(() => !document.getElementById('next').disabled); assert.deepEqual(await p.evaluate(() => playView.cube), c);
        await p.click('#prev'); await p.waitForTimeout(100); assert.equal(await p.textContent('#counter'), `Move 1 of ${s.n}`); await p.waitForFunction(() => !document.getElementById('next').disabled); await p.click('#next'); await p.waitForTimeout(100); await p.waitForFunction(() => !document.getElementById('next').disabled); }
      if (s.last) break; await p.click('#next');
    }
    assert(Cube.isSolved(c)); await p.click('#next'); await p.waitForSelector('#win:not([hidden])'); return n;
  };

  if (part === 'scan') {
    const cube = Cube.run(Cube.solved(), Cube.scramble(25)), p = await open();
    await p.addInitScript(fakeCamera, { cube, tint }); await p.goto(url); await p.click('#solve');
    for (const f of ORDER) {
      await p.waitForFunction(() => !document.getElementById('snap').disabled && document.getElementById('video').videoWidth); await p.waitForTimeout(150);
      if (f === 2) await pic(p, 'scan'); if (f === 0) await pic(p, 'scan-yellow');
      await p.click('#snap'); await p.waitForSelector('#act-edit:not([hidden])'); if (f === 1) await pic(p, 'side'); await p.click('#sideok');
    }
    assert.deepEqual(await colours(p), cube); await pic(p, 'all');
    await p.click('#work'); await p.waitForSelector('#play:not([hidden])'); await pic(p, 'ready');
    // closing and reopening the app carries on
    await p.click('#next'); await p.waitForTimeout(200); await p.reload(); await p.click('#carry'); assert.match(await p.textContent('#counter'), /Move 1 of/);
    await p.waitForFunction(() => !document.getElementById('next').disabled); await p.click('#prev');
    const n = await follow(p, cube); await p.waitForTimeout(600); await pic(p, 'win');
    await p.click('#winlost'); assert.match(await p.textContent('#sidename'), /Green side/); done(p);
    console.log(`Camera: all 54 squares read, solved on screen in ${n} moves, every step checked. OK`);
  }
  if (part === 'photo') {
    const cube = Cube.run(Cube.solved(), Cube.scramble(25)), p = await open(), maker = await open();
    await p.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; });
    await p.goto(url); await p.click('#solve'); await p.waitForSelector('#stagemsg:not([hidden])'); await pic(p, 'nocamera');
    for (const f of ORDER) {
      const png = await maker.evaluate(({ cube, tint, f }) => { // a 3000x4000 photo with the cube off to one side
        const c = document.createElement('canvas'); c.width = 3000; c.height = 4000; const g = c.getContext('2d'); g.fillStyle = '#776'; g.fillRect(0, 0, 3000, 4000);
        for (let i = 0; i < 9; i++) { g.fillStyle = '#111'; g.fillRect(1500 + i % 3 * 400, 900 + (i / 3 | 0) * 400, 400, 400); g.fillStyle = `rgb(${tint[cube[f * 9 + i]]})`; g.fillRect(1520 + i % 3 * 400, 920 + (i / 3 | 0) * 400, 360, 360); }
        return c.toDataURL('image/jpeg', .8).split(',')[1];
      }, { cube, tint, f });
      await p.setInputFiles('#file', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(png, 'base64') }); await p.waitForSelector('#photook', { state: 'visible' });
      await p.evaluate(() => { zoom.value = 33.3; zoom.dispatchEvent(new Event('input')); }); // twice as big
      const want = await p.evaluate(() => { const k = pic.width / 3000, w = photo.clientWidth * at.k; return { dx: (at.x - 2100 * k) * w, dy: (at.y - 1500 * k) * w }; });
      const b = await p.locator('#photo').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
      await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + want.dx / 2, y + want.dy / 2); await p.mouse.move(x + want.dx, y + want.dy); await p.mouse.up();
      if (f === 2) await pic(p, 'photo');
      await p.click('#photook'); await p.click('#sideok');
      if (f !== 3) await p.waitForSelector('#stagemsg:not([hidden])');
    }
    assert.deepEqual(await colours(p), cube); await p.click('#work'); await p.waitForSelector('#play:not([hidden])'); p.errors = p.errors.filter(e => !/no$/.test(e)); done(p);
    console.log('Photos: six pictures dragged into line, all 54 squares read, camera refusal handled. OK');
  }
  if (part === 'hand') {
    const cube = Cube.run(Cube.solved(), Cube.scramble(3)), p = await open(); await p.goto(url);
    await p.click('#fillin'); // straight from the front page, camera never used
    const wrong = cube.slice(); let j = 18; while (j % 9 === 4) j++; wrong[j] = (cube[j] + 1) % 6;
    for (const f of ORDER) { for (let i = 0; i < 9; i++) if (i !== 4) await p.click(`#palette button:nth-child(${wrong[f * 9 + i] + 1})`); if (f === 2) await pic(p, 'hand'); if (f === 0) { await pic(p, 'hand-yellow'); const h = await p.evaluate(() => holdView.cube); assert.deepEqual(h.slice(18, 27), wrong.slice(0, 9)); assert.deepEqual([h[9], h[12], h[15]], [wrong[11], wrong[10], wrong[9]]); } await p.click('#sideok'); }
    assert.deepEqual(await colours(p), wrong); await p.click('#work'); await p.waitForSelector('#trouble:not([hidden])');
    assert.match(await p.textContent('#ttext'), /recheck the .*green/); await pic(p, 'trouble');
    // mend it square by square: open the green side, tap the square, tap the colour
    await p.click('#net button:nth-child(1)'); await p.click(`#tiles button:nth-child(${j % 9 + 1})`); await p.click(`#palette button:nth-child(${cube[j] + 1})`); await p.click('#sideok');
    assert.deepEqual(await colours(p), cube); await p.click('#work'); await p.waitForSelector('#play:not([hidden])'); const n = await follow(p, cube); assert(n <= 3); done(p);
    console.log('By hand: 48 taps, wrong square caught and named, mended, solved. OK');
  }
  if (part === 'race') {
    const p = await open(); await p.goto(url); await p.waitForTimeout(300); await pic(p, 'home'); await p.click('#race'); await pic(p, 'race');
    await p.click('#levels button:nth-child(1)'); for (let i = 0; i < 5; i++) { await p.waitForFunction(() => !document.getElementById('next').disabled); await p.click('#next'); }
    await p.waitForSelector('#clock:not([hidden])'); await p.click('#face'); await p.waitForTimeout(1300); await p.click('#face'); await p.click('#resume'); await p.waitForTimeout(600); await p.click('#face'); await pic(p, 'timer'); await p.click('#saveit');
    assert.equal(await p.textContent('#wintitle'), 'New best time!'); await p.reload(); await p.click('#race'); assert.match(await p.textContent('#best'), /Best times: a little1\.[12]\.\d/);
    // opens with no internet
    await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500); await p.reload(); done(p); await p.context().setOffline(true); server.closeAllConnections(); server.close(); await p.reload(); await p.click('#solve'); await p.waitForSelector('#side:not([hidden])');
    console.log('Race: scramble, clock, best time kept after reopening, opens with no internet. OK');
  }
  if (part === 'game') {
    const p = await open(), idle = () => p.waitForFunction(() => !moving && !thinking), now = () => p.evaluate(() => mem.game && mem.game.cube);
    await p.goto(url); await p.click('#toy'); await pic(p, 'game-pick'); await p.click('#glevels button:nth-child(3)'); await p.waitForTimeout(500);
    // every swipe on every outside square, front view and back view, turns the layer the way the finger went
    let tried = 0;
    for (const back of [false, true]) {
      if (back) { await p.click('#gback'); await p.waitForTimeout(500); await pic(p, 'game-back'); }
      const r = await p.evaluate(() => { const v = gameView; let n = 0, bad = 0, seen = new Set();
        Cube.SPOT.forEach((s, i) => { const F = Cube.FACE[s.face], q = s.p.map((x, k) => x + F.n[k] * .5), [x, y] = v.put(q), h = v.hit(x, y); if (!h || h.n !== F.n) return;
          for (const t of [F.r, F.d, F.r.map(x => -x), F.d.map(x => -x)]) { const [a, b] = v.put(q.map((x, k) => x + t[k] * .6)), m = v.turnFor(h, a - x, b - y), axis = Cube.cross(F.n, t); n++;
            if (Cube.dot(s.p, axis) === 0) { if (m !== null) bad++; continue; } seen.add(m);
            const to = Cube.TURN[m].indexOf(i), S = Cube.SPOT[to], d = k => S.p[k] + S.n[k] - s.p[k] - s.n[k], along = [0, 1, 2].reduce((z, k) => z + d(k) * t[k], 0); if (!(along > 0) || to === i) bad++; } });
        return { n, bad, turns: seen.size }; });
      assert.equal(r.bad, 0, JSON.stringify(r)); assert.equal(r.n, 108); assert.equal(r.turns, 12); tried += r.n;
    }
    await p.click('#gback'); await p.waitForTimeout(500);
    const swipe = (i, t) => p.evaluate(([i, t]) => { const s = Cube.SPOT[i], F = Cube.FACE[s.face], b = document.getElementById('gamecube').getBoundingClientRect(), q = s.p.map((x, k) => x + F.n[k] * .5), at = v => { const [x, y] = gameView.put(v); return [x + b.left, y + b.top]; }; return [at(q), at(q.map((x, k) => x + t[k]))]; }, [i, t])
      .then(async ([a, b]) => { await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(60); await idle(); });
    let c = await now(); await swipe(26, [0, 1, 0]); assert.deepEqual(await now(), Cube.turn(c, 3)); // right edge of the front, upwards
    await swipe(18, [1, 0, 0]); c = Cube.run(c, [3, 2]); assert.deepEqual(await now(), c); await swipe(22, [1, 0, 0]); assert.deepEqual(await now(), c); assert.match(await p.textContent('#gwhich'), /Middles/);
    await p.click('#gundo'); await p.waitForTimeout(60); await idle(); assert.equal(await p.textContent('#gcount'), '1 turn');
    // follow a hint by swiping, go against another, let the helper do one, reopen, then finish
    c = await now(); await p.click('#ghint'); await p.waitForFunction(() => hinting); await pic(p, 'game-hint'); const m = await p.evaluate(() => plan[0]), left = await p.evaluate(() => plan.length);
    await p.evaluate(m => swiped(m), m); await idle(); assert.equal(await p.evaluate(() => plan.length), left - 1);
    await p.evaluate(() => swiped(((plan[0] / 3 | 0) + 1) % 6 * 3)); await p.waitForTimeout(60); await idle(); assert.equal(await p.evaluate(() => plan), null);
    await p.click('#gstep'); await p.waitForFunction(() => mem.game.helped === 1 && !moving && !helper); c = await now(); await p.reload(); await p.click('#toy'); assert.deepEqual(await now(), c); await pic(p, 'game');
    await p.click('#gall'); await p.waitForFunction(() => mem.game.helped === 3); await p.click('#gall'); await idle(); await p.waitForTimeout(700); c = await now(); await p.waitForTimeout(900); assert.deepEqual(await now(), c, 'Stop did not stop');
    await p.click('#gall'); await p.waitForSelector('#win:not([hidden])', { timeout: 60000 }); await p.waitForTimeout(300); await pic(p, 'game-win'); assert.match(await p.textContent('#wintext'), /with a little help/); await p.click('#winlost'); await p.waitForSelector('#gpick:not([hidden])');
    // solve one entirely from hints
    await p.click('#glevels button:nth-child(1)'); for (let k = 0; k < 12 && await now(); k++) { await p.click('#ghint'); await p.waitForFunction(() => hinting); await p.evaluate(() => swiped(plan[0])); await p.waitForTimeout(60); await idle(); }
    assert.match(await p.textContent('#wintext'), /with a little help/); await p.click('#winlost');
    await p.click('#glevels button:nth-child(1)'); const sol = await p.evaluate(() => solveInBackground(mem.game.cube)); for (const m of sol) for (let q = m % 3 === 1 ? 2 : 1; q--;) { await p.evaluate(m => swiped(m), m % 3 === 1 ? m - 1 : m); await p.waitForTimeout(60); await idle(); }
    assert.match(await p.textContent('#wintext'), /all by yourself/); done(p);
    console.log(`Game: ${tried} swipes checked, hints, wrong turns, undo, do-one, stop, finish, reopening. OK`);
  }
  if (part === 'shots') { // moves, on small and large phones, light and dark; nothing may overflow
    for (const [w, h, scheme] of [[320, 568, 'light'], [375, 667, 'dark'], [390, 664, 'light'], [430, 850, 'dark']]) {
      const p = await open({ viewport: { width: w, height: h }, colorScheme: scheme }); await p.goto(url);
      for (const s of ['home', 'side', 'edit', 'all', 'play', 'timer', 'win', 'game']) {
        await p.evaluate(s => { if (s === 'side') openSide(5, 'camera'); else if (s === 'edit') { mem.scan.cube = Cube.run(Cube.solved(), [0, 5, 7, 10]); mem.scan.done = [2]; openSide(1, 'edit'); } else if (s === 'all') openAll(); else if (s === 'play') openPlay({ kind: 'solve', cube: Cube.run(Cube.solved(), [0, 5, 7, 10]), moves: [10, 7, 3, 2], i: 0 }); else if (s === 'timer') openClock('full'); else if (s === 'game') { mem.game = { cube: Cube.run(Cube.solved(), [0, 5, 7, 10]), done: [], helped: 0 }; openGame(); plan = [10, 7, 3, 2]; hinting = true; showHint(); } else if (s === 'win') win('Solved!', 'You did it in 4 moves.'); else go(s); }, s);
        await p.waitForTimeout(250);
        const o = await p.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, y: document.documentElement.scrollHeight - innerHeight }));
        assert(o.x <= 0, `${s} too wide at ${w}`); if (o.y > 0) console.log(`  ${w}x${h} ${s}: scrolls by ${o.y}`);
        if (pics) await pic(p, `${s}-${w}`);
      }
      await p.close();
    }
    if (pics) { // every arrow
      const p = await open({ isMobile: false, deviceScaleFactor: 1, viewport: { width: 1140, height: 660 } }); await p.goto(url);
      await p.evaluate(() => { document.body.innerHTML = '<div id=x style="display:grid;grid-template-columns:repeat(6,190px);background:#fff;color:#000;font-size:12px"></div>'; for (const k of [0, 2, 1]) for (let f = 0; f < 6; f++) { const d = document.createElement('div'), c = document.createElement('canvas'), w = Cube.words(f * 3 + k); c.style.cssText = 'width:190px;height:180px'; d.append(c, w.side + ': ' + w.how); x.append(d); new View(c).show(Cube.solved(), f * 3 + k); } });
      await p.waitForTimeout(300); await pic(p, 'arrows');
    }
    console.log('Layouts: four phone sizes, light and dark. OK');
  }
  await browser.close(); server.close(); process.exit(0);
})().catch(e => { console.error(part + ' FAILED', e); process.exit(1); });
