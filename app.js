'use strict';
const APP_VERSION = 15;
const $ = id => document.getElementById(id);
const mapReady = {};
mapReady.promise = new Promise(r => { mapReady.done = r; });
let viewer, meta, stations = [], pulse, pulseTimer;

/* ---------- messages ---------- */
let toastTimer;
function toast(text, ms = 4000) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').classList.add('show');
  if (ms) toastTimer = setTimeout(() => $('toast').classList.remove('show'), ms);
}

/* ---------- stop the browser zooming the page itself ---------- */
for (const t of ['gesturestart', 'gesturechange', 'gestureend'])
  document.addEventListener(t, e => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', e => {
  if (e.touches.length > 1 || !e.target.closest('#results, #rresults, .scroll, input')) e.preventDefault();
}, { passive: false });
document.addEventListener('dblclick', e => e.preventDefault());

/* ---------- map ---------- */
async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.json();
}
async function start() {
  const [m, onMap, geo] = await Promise.all(
    ['data/map.json', 'data/stations.json', 'data/locations.json'].map(getJSON));
  meta = m;
  const where = new Map(geo.map(g => [g.name, g]));
  stations = onMap.map(s => ({ ...s, key: norm(s.name), geo: where.get(s.name) }));

  viewer = OpenSeadragon({
    element: $('map'),
    drawer: 'canvas',
    tileSources: {
      width: m.width, height: m.height, tileSize: m.tileSize, tileOverlap: m.overlap,
      minLevel: m.minLevel, maxLevel: m.maxLevel,
      getTileUrl: (l, x, y) => `${m.tiles}/${l}/${x}_${y}.webp`
    },
    showNavigationControl: false,
    preserveImageSizeOnResize: true,
    visibilityRatio: 0.6,
    minZoomImageRatio: 0.9,
    maxZoomPixelRatio: 1.3 / Math.max(2, devicePixelRatio || 1),
    minPixelRatio: 0.75,
    maxImageCacheCount: 48,
    imageLoaderLimit: 6,
    animationTime: 0.6,
    springStiffness: 9,
    zoomPerDoubleClick: 2.2,
    gestureSettingsTouch: { pinchToZoom: true, dblClickToZoom: true, clickToZoom: false, flickEnabled: true, pinchRotate: false, scrollToZoom: false },
    gestureSettingsMouse: { clickToZoom: false, dblClickToZoom: true, scrollToZoom: true }
  });
  viewer.innerTracker.keyHandler = null;
  viewer.addHandler('open', () => {
    const [x, y, w, h] = m.home;
    lookAt(x + w / 2, y + h / 2, w, true);
    mapReady.done();
  });
  /* tap a station name or its circle; wait a moment in case it is a double-tap zoom */
  let listWasOpen = false, tapTimer;
  viewer.addHandler('canvas-press', () => { listWasOpen = !$('results').hidden || !$('rresults').hidden; closeResults(); if (!$('planner').hidden) { closeList(); hint(); } });
  viewer.addHandler('canvas-double-click', () => clearTimeout(tapTimer));
  viewer.addHandler('canvas-click', e => {
    clearTimeout(tapTimer);
    if (!e.quick || listWasOpen) return;
    const s = stationAt(e.position);
    if (s) tapTimer = setTimeout(() => $('planner').hidden ? pick(s, true) : routeTap(s), 320);
  });
}
/* x, y, width are in full-size map pixels */
function lookAt(x, y, width, now) {
  const vp = viewer.viewport;
  const tall = innerHeight > innerWidth;
  vp.zoomTo(meta.width / (tall ? width : width * innerWidth / innerHeight), null, now);
  vp.panTo(new OpenSeadragon.Point(x / meta.width, y / meta.width), now);
}
/* the station under a finger, if one is close enough */
function stationAt(point) {
  const p = viewer.viewport.pointFromPixel(point, true).times(meta.width);
  const reach = 24 * viewer.viewport.getBounds(true).width * meta.width / innerWidth;
  let best = null, near = reach;
  for (const s of stations) {
    const [x, y, w, h] = s.box;
    let d = Math.hypot(Math.max(x - p.x, 0, p.x - x - w), Math.max(y - p.y, 0, p.y - y - h));
    for (const m of s.marks) d = Math.min(d, Math.max(0, Math.hypot(m[0] - p.x, m[1] - p.y) - 45));
    if (d < near) { near = d; best = s; }
  }
  return best;
}
async function show(s, keepZoom) {
  await mapReady.promise;
  clearTimeout(pulseTimer);
  if (pulse) viewer.removeOverlay(pulse);
  const [x, y, w, h] = s.box;
  const wide = Math.max(meta.stationView, w * 1.6), now = viewer.viewport.getBounds().width * meta.width;
  const stay = keepZoom && now < wide * 1.8, tall = innerHeight > innerWidth;
  // keep the station in the clear space between the search box and the card
  const up = tall && !$('card').hidden ? (innerHeight - $('card').getBoundingClientRect().top - $('top').getBoundingClientRect().bottom) / 2 : 0;
  const cy = y + h / 2 + up * (stay ? now : wide) / innerWidth;
  if (stay) viewer.viewport.panTo(new OpenSeadragon.Point((x + w / 2) / meta.width, cy / meta.width));
  else lookAt(x + w / 2, cy, wide);
  pulse = document.createElement('div');
  pulse.className = 'pulse';
  pulse.dataset.station = s.name;
  const pad = meta.ringPad, k = meta.width;
  viewer.addOverlay({ element: pulse, location: new OpenSeadragon.Rect((x - pad) / k, (y - pad) / k, (w + 2 * pad) / k, (h + 2 * pad) / k) });
  pulseTimer = setTimeout(() => { viewer.removeOverlay(pulse); pulse = null; }, 5600);
}

/* ---------- search ---------- */
function norm(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ').replace(/\bsaint\b/g, 'st').trim();
}
let hits = [], active = -1;
function find(text) {
  const q = norm(text);
  if (!q) return [];
  const words = q.split(' ');
  return stations.map(s => {
    const parts = s.key.split(' ');
    let score = s.key === q ? 0 : s.key.startsWith(q) ? 1
      : words.every(w => parts.some(p => p.startsWith(w))) ? 2
      : s.key.includes(q) || s.key.replace(/ /g, '').includes(q.replace(/ /g, '')) ? 3 : 9;
    return { s, score };
  }).filter(r => r.score < 9).sort((a, b) => a.score - b.score || a.s.name.localeCompare(b.s.name)).slice(0, 30).map(r => r.s);
}
function render() {
  const text = $('q').value;
  $('clear').hidden = !text;
  hits = find(text);
  active = hits.length ? 0 : -1;
  const ul = $('results');
  ul.replaceChildren(...(hits.length ? hits.map((s, i) => {
    const li = document.createElement('li');
    li.id = 'r' + i; li.setAttribute('role', 'option'); li.textContent = s.name;
    li.addEventListener('click', () => pick(s));
    return li;
  }) : [Object.assign(document.createElement('li'), { className: 'none', textContent: 'No station with that name' })]));
  ul.scrollTop = 0;
  ul.hidden = !norm(text);
  $('q').setAttribute('aria-expanded', String(!ul.hidden));
  mark();
  famousRows(text);
}
function mark() {
  [...$('results').children].forEach((li, i) => {
    li.classList.toggle('on', i === active);
    if (hits.length) li.setAttribute('aria-selected', String(i === active));
  });
  if (active >= 0 && hits.length) { $('q').setAttribute('aria-activedescendant', 'r' + active); $('r' + active).scrollIntoView({ block: 'nearest' }); }
  else $('q').removeAttribute('aria-activedescendant');
}
function closeResults() {
  $('results').hidden = true;
  $('q').setAttribute('aria-expanded', 'false');
  $('q').blur();
}
function pick(s, keepZoom) {
  typed = false;
  cancelLocate();
  $('q').value = s.name;
  $('clear').hidden = false;
  closeResults();
  // let the keyboard slide away and the page settle first
  showCard({ s, ...bestDoor(s) });
  setTimeout(() => { scrollTo(0, 0); show(s, keepZoom); }, 60);
}
/* Closing the keyboard with the tick, without tapping the list, should still go to the station */
let typed = false;
$('q').addEventListener('blur', () => setTimeout(() => {
  if (!typed || locating || !$('live').hidden || document.activeElement === $('q')) return;
  const all = find($('q').value), exact = all.find(s => s.key === norm($('q').value));
  if (exact || all.length === 1) pick(exact || all[0]);
}, 300));
$('q').addEventListener('input', () => { typed = true; render(); });
$('q').addEventListener('focus', () => { if ($('q').value) { $('q').select(); render(); } });
$('q').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); if (hits[active]) pick(hits[active]); else { const li = $('results').querySelector('li[data-famous]'); if (li) li.click(); } }
  else if (e.key === 'Escape') closeResults();
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) {
    e.preventDefault();
    active = (active + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
    mark();
  }
});
$('clear').addEventListener('click', () => { hideCard(); $('q').value = ''; render(); $('q').focus(); });

/* ---------- nearest station ---------- */
function metres(aLat, aLon, bLat, bLon) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLon = (bLon - aLon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
/* Closest station, measured to the entrance you would walk to where TfL lists them. */
function nearest(lat, lon) {
  lastFix = { lat, lon, at: Date.now() };
  let best = null;
  for (const s of stations) if (s.geo) for (const p of s.geo.entrances || s.geo.points) {
    const d = metres(lat, lon, p[0], p[1]);
    if (!best || d < best.d) best = { s, d, to: p, door: !!s.geo.entrances };
  }
  return best;
}
const distance = d => d < 995 ? `${Math.max(10, Math.round(d / 10) * 10)} m` : `${(d / 1000).toFixed(d < 9950 ? 1 : 0)} km`;
const NO_FIX = 'No location signal, use search instead';
let lastFix = null, locating = false, cancelLocate = () => {};
/* After 10 seconds it says there is no signal yet, but keeps trying quietly:
   without internet the first GPS fix can take much longer. */
async function locate(then) {
  if (locating) return;
  if (!navigator.geolocation) return toast(NO_FIX, 5000);
  locating = true;
  hideCard();
  $('near').setAttribute('aria-busy', 'true');
  toast('Finding your location…', 0);
  let finished = false, notice, guard;
  const finish = fn => v => {
    if (finished) return;
    finished = true; locating = false; clearTimeout(notice); clearTimeout(guard);
    $('near').removeAttribute('aria-busy');
    fn(v);
  };
  cancelLocate = finish(() => $('toast').classList.remove('show'));
  const fail = finish(e => toast(e && e.code === 1
    ? 'Location is switched off for this app, use search instead' : NO_FIX, 5000));
  const ok = finish(p => {
    const n = nearest(p.coords.latitude, p.coords.longitude);
    if (!n) return toast(NO_FIX, 5000);
    $('toast').classList.remove('show');
    if (then) return then(n);
    n.start = true;
    $('q').value = n.s.name;
    $('clear').hidden = false;
    showCard(n);
    show(n.s);
  });
  const started = Date.now();
  const ask = () => {
    if (finished) return;
    navigator.geolocation.getCurrentPosition(ok, e => {
      // "no position yet" often comes back early, so ask again until the time is up
      if (e.code !== 1 && Date.now() - started < 45000) setTimeout(ask, 1500); else fail(e);
    }, { enableHighAccuracy: true, timeout: 45000, maximumAge: 30000 });
  };
  ask();
  let asking = false;
  try { asking = (await navigator.permissions.query({ name: 'geolocation' })).state === 'prompt'; } catch {}
  if (finished) return;
  notice = setTimeout(() => toast('No location signal yet, still trying. Use search instead if you prefer', 0), asking ? 30000 : 10000);
  guard = setTimeout(fail, asking ? 90000 : 50000);
}
$('near').addEventListener('click', () => locate());

/* ---------- getting there ---------- */
let target = null;
/* The entrance of one station closest to you, if we know where you are. */
function bestDoor(s) {
  const all = s.geo.entrances || s.geo.points, door = !!s.geo.entrances;
  if (!lastFix || Date.now() - lastFix.at > 300000) return { to: all[0], door };
  let best = null;
  for (const p of all) {
    const d = metres(lastFix.lat, lastFix.lon, p[0], p[1]);
    if (!best || d < best.d) best = { to: p, d, door };
  }
  return best;
}
function hideCard() { $('card').hidden = true; }
function showCard(n) {
  target = n;
  $('toast').classList.remove('show');
  $('cardname').textContent = n.s.name;
  $('cardstops').textContent = n.start ? 'Bus stops near me' : 'Bus stops here';
  $('cardstation').hidden = !stations.includes(n.s);
  $('cardroute').textContent = n.start ? 'Route from here' : 'Route to here';
  $('cardfar').textContent = n.d === undefined ? 'Get directions' : distance(n.d) + ' away';
  const at = n.to.join(','), ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  // Apple Maps can walk you there with no signal once London is downloaded in it
  $('walk').href = ios ? `maps://?daddr=${at}&dirflg=w`
    : /Android/.test(navigator.userAgent) ? `geo:0,0?q=${at}(${encodeURIComponent(n.s.name)})`
    : `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${at}`;
  $('card').hidden = false;
}
$('cardclose').addEventListener('click', hideCard);

function bearing(aLat, aLon, bLat, bLon) {
  const r = Math.PI / 180, dLon = (bLon - aLon) * r;
  const y = Math.sin(dLon) * Math.cos(bLat * r);
  const x = Math.cos(aLat * r) * Math.sin(bLat * r) - Math.sin(aLat * r) * Math.cos(bLat * r) * Math.cos(dLon);
  return (Math.atan2(y, x) / r + 360) % 360;
}
const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
let watch = null, here = null, facing = null, facingAt = 0, shaky = false, turn = 0, tick, wake = null, denied = false;
let motion = '', motionAt = 0, tries = 0, unsetAt = 0, course = null;
const onTurn = e => {
  let h = null;
  if (typeof e.webkitCompassHeading === 'number') {
    if (e.webkitCompassAccuracy < 0) { unsetAt = Date.now(); return; }   // working, but it doesn't know which way is north yet
    h = e.webkitCompassHeading;
    shaky = e.webkitCompassAccuracy > 30;
  } else if (e.absolute && e.alpha !== null) h = 360 - e.alpha;
  if (h === null) return;
  const tilt = typeof window.orientation === 'number' ? window.orientation : (screen.orientation ? screen.orientation.angle : 0);
  facing = (h + tilt + 720) % 360;
  facingAt = Date.now();
  drawCompass();
};
function drawCompass() {
  if ($('compass').hidden) return;
  if (!here) {
    $('cfar').textContent = 'Finding you…';
    $('cway').textContent = '';
    $('arrow').classList.add('off');
    $('cnote').textContent = denied ? 'Location is switched off for this app.' : 'Stay outside with a clear view of the sky.';
    return;
  }
  const d = metres(here.lat, here.lon, target.to[0], target.to[1]);
  const b = bearing(here.lat, here.lon, target.to[0], target.to[1]);
  const real = facing !== null && Date.now() - facingAt < 5000, walking = !real && course && Date.now() - course.at < 6000;
  const compass = real || walking, unset = Date.now() - unsetAt < 3000, starting = !real && Date.now() - motionAt < 3500;
  const arrived = d < 25 && here.acc < 60;
  $('cfar').textContent = arrived ? 'You’re here' : distance(d);
  $('cway').textContent = arrived ? (target.other ? `The ${target.other} should be close by` : target.door ? 'The entrance should be close by' : 'The station should be close by')
    : 'Head ' + WINDS[Math.round(b / 45) % 8];
  $('arrow').classList.toggle('off', !compass || arrived);
  if (compass) {
    // turn the short way round, never the long way
    const want = b - (real ? facing : course.way);
    turn += ((want - turn) % 360 + 540) % 360 - 180;
    $('arrow').style.transform = `rotate(${turn}deg)`;
  }
  const note = Date.now() - here.at > 20000 ? 'GPS signal lost. This is from your last known position.'
    : here.acc > 100 ? `GPS is rough here, to within about ${Math.round(here.acc / 10) * 10} m.`
    : walking ? 'Arrow is going by the way you’re walking. Hold your phone facing forwards.'
    : real ? (shaky ? 'Compass unsure. Move your phone in a figure of eight.' : '')
    : unset ? 'Your compass needs setting. Move your phone in a figure of eight, away from metal or a magnetic case.'
    : motion === 'asking' ? 'If your phone asks about motion, tap Allow.'
    : starting ? 'Starting the arrow…'
    : tries < 2 ? 'The arrow hasn’t started. Tap the button to try again.'
    : motion === 'refused' ? 'Your phone is blocking the arrow. Close the app fully by swiping it away, open it again, and tap Allow when it asks about motion.'
    : 'Your phone isn’t sending its compass. Close the app fully by swiping it away, then open it again. Or start walking and the arrow will follow.';
  if ($('cnote').textContent !== note) $('cnote').textContent = note;
  $('cfix').hidden = arrived || real || unset || starting || motion === 'asking';
  $('compass').classList.toggle('noarrow', !$('cfix').hidden && !compass);
}
async function stayAwake() {
  try { wake = await navigator.wakeLock.request('screen'); if ($('compass').hidden) wake.release(); } catch {}
}
function listen(on) {
  for (const n of ['deviceorientationabsolute', 'deviceorientation']) { removeEventListener(n, onTurn); if (on) addEventListener(n, onTurn); }
}
/* iPhones only allow the compass if asked for directly after a tap, so nothing may come before this */
async function askCompass() {
  const D = window.DeviceOrientationEvent;
  tries++; motion = 'asking'; motionAt = Date.now();
  let got;
  try { got = D && D.requestPermission ? await D.requestPermission() : 'granted'; } catch { got = 'refused'; }
  motion = got === 'granted' ? 'on' : 'refused';
  motionAt = motion === 'on' ? Date.now() : 0;
  if (!$('compass').hidden) { listen(motion === 'on'); drawCompass(); }
}
function openCompass() {
  here = null; facing = null; shaky = false; denied = false; course = null; tries = 0; unsetAt = 0;
  $('cfix').hidden = true;
  askCompass();
  $('cname').textContent = target.s.name;
  $('compass').hidden = false;
  $('cname').focus({ preventScroll: true });
  drawCompass();
  let first = true;
  watch = navigator.geolocation.watchPosition(p => {
    lastFix = { lat: p.coords.latitude, lon: p.coords.longitude, at: Date.now() };
    if (first && !target.other) { first = false; showCard({ s: target.s, start: target.start, ...bestDoor(target.s) }); }
    here = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() };
    if (p.coords.heading >= 0 && p.coords.heading !== null && p.coords.speed > .6 && here.acc < 60) course = { way: p.coords.heading, at: here.at };
    drawCompass();
  }, e => { denied = e.code === 1; drawCompass(); }, { enableHighAccuracy: true, maximumAge: 5000 });
  tick = setInterval(drawCompass, 2000);
  stayAwake();
}
$('cfix').addEventListener('click', askCompass);
function closeCompass() {
  $('compass').hidden = true;
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
  clearInterval(tick);
  listen(false);
  if (wake) wake.release().catch(() => {});
  wake = null;
  if (!target.other) $('point').focus({ preventScroll: true });
}
$('point').addEventListener('click', openCompass);
$('cclose').addEventListener('click', closeCompass);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('compass').hidden) { stayAwake(); if (motion === 'on') { motionAt = Date.now(); listen(true); } } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('compass').hidden) closeCompass(); });

/* ---------- offline ---------- */
async function offline() {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  const updating = !!sw.controller;
  sw.addEventListener('message', ({ data }) => {
    if (data.type === 'progress' && !locating) toast(`Saving map for offline use… ${Math.floor(100 * data.done / data.total)}%`, 0);
    if (data.type === 'ready') {
      document.documentElement.dataset.offline = 'ready';
      if (!locating) toast(updating && data.fresh ? 'App updated. Close and reopen it to see what’s new' : 'Ready for offline use', data.fresh ? 5000 : 2500);
    }
    if (data.type === 'failed' && !locating) toast('Map not fully saved yet. Keep the app open with a good signal.', 6000);
  });
  sw.startMessages();
  const go = async () => {
    try {
      await sw.register('sw.js', { updateViaCache: 'none' });
    } catch {}
    const reg = await sw.getRegistration();
    if (reg && reg.active) reg.active.postMessage('check');
  };
  await go();
  addEventListener('online', go);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && document.documentElement.dataset.offline !== 'ready') go();
  });
  try { await navigator.storage.persist(); } catch {}
}

/* ---------- live updates (shared with the route finder: the only parts that use the internet) ---------- */
const TFL = 'https://api.tfl.gov.uk/';
const COLOURS = { bakerloo: '#b26300', central: '#dc241f', circle: '#ffc80a', district: '#007d32', 'hammersmith-city': '#f589a6',
  jubilee: '#838d93', metropolitan: '#9b0058', northern: '#000', piccadilly: '#0019a8', victoria: '#039be5', 'waterloo-city': '#76d0bd',
  dlr: '#00afad', elizabeth: '#60399e', tram: '#5fb526', 'london-cable-car': '#dc241f', liberty: '#5d6061', lioness: '#ffa600',
  mildmay: '#006fe6', suffragette: '#18a95d', weaver: '#9b0058', windrush: '#dc241f', thameslink: '#d3869b' };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
let liveTimer, liveBusy = false;
async function tfl(path) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12000);
  try {
    const r = await fetch(TFL + path, { signal: stop.signal, credentials: 'omit', cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const readSaved = () => { try { return JSON.parse(localStorage.getItem('live')); } catch { return null; } };
/* Asks TfL how every line is doing, and keeps the answer for when there is no signal. */
async function fetchLive() {
  const [lines, points] = await Promise.all([
    tfl('Line/Mode/tube,dlr,overground,elizabeth-line,tram,cable-car/Status?detail=true'),
    tfl('StopPoint/Mode/tube,dlr,overground,elizabeth-line,tram/Disruption').catch(() => null)
  ]);
  const data = digest(lines, points, Date.now());
  try { localStorage.setItem('live', JSON.stringify(data)); } catch {}
  return data;
}
/* now: the moment that matters, which is later for a trip on another day */
function digest(lines, points, now) {
  const data = { at: Date.now(), lines: lines.map(l => {
    const st = l.lineStatuses.filter(s => ![10, 18].includes(s.statusSeverity));
    return { id: l.id, name: l.name, what: [...new Set(st.map(s => s.statusSeverityDescription))].join(' · '),
      why: [...new Set(st.map(s => (s.reason || '').trim()).filter(Boolean))],
      // which stations each problem covers, so a route can be checked against it
      bad: st.map(s => ({ what: s.statusSeverityDescription, why: (s.reason || '').trim(), more: ((s.disruption || {}).additionalInfo || '').trim(), ids: ((s.disruption || {}).affectedStops || []).map(p => p.naptanId || p.id).filter(Boolean) })) };
  }), stations: null, closed: [], exits: [] };
  if (points) {
    const seen = new Map();
    for (const p of points) {
      const text = (p.description || '').trim(), on = !(Date.parse(p.fromDate) > now) && !(Date.parse(p.toDate) < now);
      const id = p.stationAtcoCode || p.atcoCode;
      if (on && (/^(Closure|Closed|Station Closed)$/i.test(p.type || '') || (p.type !== 'Part Closure' && /\bstation (?:is |will be |remains )?(?:temporarily )?closed\b/i.test(text)))) data.closed.push(id);
      else if (on && p.type === 'Exit Only') data.exits.push({ id, text });
      if (text && !seen.has(text) && !(Date.parse(p.fromDate) > now) && !(Date.parse(p.toDate) < now))
        seen.set(text, { name: (p.commonName || '').replace(/ (Underground|Rail|DLR|Tram) (Station|Stop)$| Station$/, ''), text });
    }
    data.stations = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  return data;
}
async function refreshLive() {
  if (liveBusy) return;
  liveBusy = true;
  $('liverefresh').disabled = true;
  $('livetime').textContent = 'Checking TfL…';
  try {
    const data = await fetchLive();
    drawLive(data, true);
  } catch {
    drawLive(readSaved(), false);
  }
  liveBusy = false;
  $('liverefresh').disabled = false;
}
function drawLive(data, ok) {
  const body = $('livebody');
  if (!data) {
    $('livetime').textContent = 'No connection';
    body.replaceChildren(el('p', 'note', 'Live updates need a signal. The map and search still work without one.'));
    return;
  }
  const d = new Date(data.at), time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const when = d.toDateString() === new Date().toDateString() ? time : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + time;
  $('livetime').textContent = ok ? `TfL, updated ${when}` : `No connection. Last update: ${when}`;
  $('livetime').classList.toggle('old', !ok);
  const openBits = new Set([...body.querySelectorAll('details[open]')].map(x => x.dataset.id));
  const row = (id, colour, name, what, texts) => {
    const box = el(texts.length ? 'details' : 'div', 'row'), head = el(texts.length ? 'summary' : 'div', 'head');
    box.dataset.id = id;
    if (openBits.has(id)) box.open = true;
    const chip = el('i'); chip.style.background = colour;
    const words = el('span'); words.append(el('b', '', name), el('small', '', what));
    head.append(chip, words); box.append(head, ...texts.map(t => el('p', '', t)));
    return box;
  };
  const bad = data.lines.filter(l => l.what), good = data.lines.filter(l => !l.what);
  const out = [el('h3', '', bad.length ? 'Lines with changes' : 'No line problems reported')];
  out.push(...bad.map(l => row(l.id, COLOURS[l.id] || '#666', l.name, l.what, l.why)));
  if (good.length) out.push(el('h3', '', 'Good service'), ...good.map(l => row(l.id, COLOURS[l.id] || '#666', l.name, '', [])));
  if (data.stations && data.stations.length) out.push(el('h3', '', `Station notices (${data.stations.length})`),
    ...data.stations.map((s, i) => row('s' + s.name + i, 'transparent', s.name, '', [s.text])));
  out.push(el('p', 'note', 'App version ' + APP_VERSION));
  body.replaceChildren(...out);
}
function openLive() {
  closeResults();
  $('live').hidden = false;
  $('liveopen').setAttribute('aria-expanded', 'true');
  $('live').querySelector('h2').focus({ preventScroll: true });
  const saved = readSaved();
  if (saved) drawLive(saved, true); else $('livebody').replaceChildren();
  refreshLive();
  clearInterval(liveTimer);
  liveTimer = setInterval(() => { if (!document.hidden) refreshLive(); }, 120000);
}
function closeLive() {
  $('live').hidden = true;
  $('liveopen').setAttribute('aria-expanded', 'false');
  clearInterval(liveTimer);
}
$('liveopen').addEventListener('click', () => $('live').hidden ? openLive() : closeLive());
$('liveclose').addEventListener('click', () => { closeLive(); $('liveopen').focus({ preventScroll: true }); });
$('liverefresh').addEventListener('click', refreshLive);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('live').hidden) closeLive(); });

start().catch(() => toast('The map could not load. Check your signal and reopen the app.', 0));
offline();
