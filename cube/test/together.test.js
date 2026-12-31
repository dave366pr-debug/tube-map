/* node cube/test/together.test.js     Tube Map and Untwist share a web address: each must open as itself, online and off */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', '..'), TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', json: 'application/json', webmanifest: 'application/json' };
const server = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPE[f.split('.').pop()] || 'application/octet-stream' }); r.end(d); }); });
server.listen(0, async () => {
  const u = `http://localhost:${server.address().port}/`, b = await chromium.launch(), c = await b.newContext(), p = await c.newPage();
  await p.goto(u); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 45000 });
  await p.goto(u + 'cube/'); assert.equal(await p.title(), 'Untwist'); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(800);
  await c.setOffline(true); server.closeAllConnections(); server.close();
  await p.goto(u); assert.equal(await p.title(), 'Tube Map'); await p.goto(u + 'cube/'); assert.equal(await p.title(), 'Untwist');
  console.log('Tube Map and Untwist each open as themselves, with and without internet. OK'); await b.close(); process.exit(0);
}); process.on('unhandledRejection', e => { console.error('FAILED', e); process.exit(1); });
