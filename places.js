'use strict';
/* ---------- places: postcodes, streets, towns, bus stops and saved places. All looked up on the phone ---------- */
const unpack = {};
const once = (key, make) => unpack[key] ||= make().catch(e => { unpack[key] = null; throw e; });
const loadPostcodes = () => once('postcodes', async () => {
  const r = await fetch('data/postcodes.bin');
  if (!r.ok) throw new Error(r.status);
  const b = await r.arrayBuffer(), v = new DataView(b), n = v.getUint32(0, true), sectors = new Map();
  let at = 4 + n;
  for (const [k, count, lat, lon] of JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)))) { sectors.set(k, { at, count, lat, lon }); at += count * 6; }
  return { v, sectors };
});
const loadStreets = () => once('streets', async () => {
  const r = await fetch('data/streets.txt');
  if (!r.ok) throw new Error(r.status);
  const rows = (await r.text()).split('\n'), towns = rows[0].split('|'), districts = rows[1].split('|'), keys = [], middles = new Map();
  for (let i = 2; i < rows.length; i++) {
    const p = rows[i].split('|'), t = parseInt(p[1], 16);
    keys.push(norm(p[0]) + ' ');
    let m = middles.get(t);
    if (!m) middles.set(t, m = [0, 0, 0]);
    m[0]++; m[1] += +p[3]; m[2] += +p[4];
  }
  return { rows, towns, townKeys: towns.map(t => norm(t)), districts, keys, middles };
});
const loadStops = () => once('stops', async () => {
  const d = await getJSON('data/stops.json'), night = new Set(d.night);
  d.list = d.stops.map(([id, n, letter, lat, lon, lines, to]) => ({ id, name: d.names[n], letter, lat: 51 + lat / 1e5, lon: lon / 1e5 - 1,
    lines: lines.map(l => d.lines[l]), night: lines.filter(l => night.has(l)).map(l => d.lines[l]), towards: d.towards[to] }));
  d.byId = new Map(d.list.map(s => [s.id, s]));
  return d;
});

const POSTCODE = /^([A-Z]{1,2}\d[A-Z\d]?)(\d)([A-Z]{2})$/;
async function findPostcode(text) {
  const m = text.toUpperCase().replace(/[^A-Z0-9]/g, '').match(POSTCODE);
  if (!m) return null;
  const { v, sectors } = await loadPostcodes(), s = sectors.get(m[1] + ' ' + m[2]), name = `${m[1]} ${m[2]}${m[3]}`;
  if (!s) return { missing: true };
  let lat = 0, lon = 0;
  const want = (m[3].charCodeAt(0) - 65) * 26 + m[3].charCodeAt(1) - 65;
  for (let i = 0; i < s.count; i++) {
    const o = s.at + i * 6, y = s.lat + v.getUint16(o + 2, true) / 1e5, x = s.lon + v.getUint16(o + 4, true) / 1e5;
    if (v.getUint16(o, true) === want) return { name, lat: y, lon: x };
    lat += y / s.count; lon += x / s.count;
  }
  // new and retired postcodes aren't in the list, so offer the neighbourhood instead
  return { name: `${m[1]} ${m[2]} area`, note: `${name} isn’t in my list. This is roughly right`, lat, lon };
}
/* "High Street, Chesham", "10 High Street Chesham" or just "Chesham" */
async function findStreets(text, most = 12) {
  const d = await loadStreets(), house = (text.match(/^\s*(\d+[a-z]?)[\s,]+(?=\D)/i) || [])[1];
  const bits = text.replace(/^\s*\d+[a-z]?[\s,]+(?=\D)/i, '').split(',').map(norm).filter(Boolean), q = bits[0];
  if (!q || q.length < 3) return [];
  const area = bits.slice(1).join(' '), out = [], seen = new Set();
  if (!house && !area) d.townKeys.forEach((k, t) => {
    if (k.startsWith(q)) { const m = d.middles.get(t); if (m && m[0] > 3) out.push({ rank: k === q ? -1000 : -m[0] / 1000, name: d.towns[t], note: 'Town or area', lat: 51 + m[1] / m[0] / 1e4, lon: m[2] / m[0] / 1e4 - 2 }); }
  });
  out.sort((a, b) => a.rank - b.rank).splice(4);
  const towns = out.length, streets = [];
  for (let i = 0; i < d.keys.length; i++) {
    const k = d.keys[i];
    // the typed words may run on from the street into the town
    if (!k.startsWith(q) && !q.startsWith(k)) continue;
    const p = d.rows[i + 2].split('|'), t = parseInt(p[1], 16), where = d.townKeys[t] + ' ' + d.districts[parseInt(p[2], 16)].toLowerCase();
    const rest = (q.startsWith(k) ? q.slice(k.length) + ' ' : '') + area;
    if (norm(rest) && !norm(rest).split(' ').every(w => where.split(' ').some(x => x.startsWith(w)))) continue;
    const name = `${house ? house + ' ' : ''}${p[0]}, ${d.towns[t]}`;
    if (seen.has(name + p[2])) continue;
    seen.add(name + p[2]);
    streets.push({ rank: (k.trim() === q || norm(rest) ? 0 : 1) + k.length / 100, name, note: d.districts[parseInt(p[2], 16)], lat: 51 + p[3] / 1e4, lon: p[4] / 1e4 - 2 });
  }
  // streets are often filed under the place next door, so look round the town that was typed
  if (area && !streets.length) {
    const t = d.townKeys.findIndex(k => k === area), m = t >= 0 ? d.middles.get(t) : null, s = t < 0 && stations.find(x => norm(x.name) === area);
    const c = m ? { lat: 51 + m[1] / m[0] / 1e4, lon: m[2] / m[0] / 1e4 - 2 } : s ? spot(s) : null;
    if (c) d.keys.forEach((k, i) => {
      if (!k.startsWith(q)) return;
      const p = d.rows[i + 2].split('|'), lat = 51 + p[3] / 1e4, lon = p[4] / 1e4 - 2, far = metres(c.lat, c.lon, lat, lon);
      if (far < 5000) streets.push({ rank: far / 1000, name: `${house ? house + ' ' : ''}${p[0]}, ${d.towns[parseInt(p[1], 16)]}`, note: `${d.districts[parseInt(p[2], 16)]}, ${distance(far)} from the middle of ${m ? d.towns[t] : s.name}`, lat, lon });
    });
  }
  streets.sort((a, b) => a.rank - b.rank || metres(a.lat, a.lon, 51.5074, -.1278) - metres(b.lat, b.lon, 51.5074, -.1278));
  return out.slice(0, towns).concat(streets).slice(0, most);
}
const loadFamous = () => once('famous', async () => (await getJSON('data/famous.json')).map(([name, also, lat, lon]) => ({ name, note: 'Famous place', lat, lon, key: norm(name), words: norm(name + ' ' + also).split(' '), all: norm(name + ' ' + also) })));
const slip = (a, b) => {   // one letter wrong, missing, extra or swapped
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
};
async function findFamous(text) {
  const q = norm(text).replace(/^the (?=.)/, ''), words = q.split(' '), all = await loadFamous();
  if (q.length < 2) return [];
  const look = same => all.filter(f => words.every(w => f.words.some(x => same(x, w))));
  let got = look((x, w) => x.startsWith(w));
  if (!got.length && q.length > 4) got = look((x, w) => x.startsWith(w) || (w.length > 4 && slip(x, w)));
  const rank = f => f.key.replace(/^the /, '') === q ? 0 : f.key.replace(/^the /, '').startsWith(q) ? 1 : f.all.includes(q) ? 2 : 3;
  return got.map(f => ({ f, r: rank(f) })).sort((a, b) => a.r - b.r).slice(0, 5).map(x => ({ ...x.f, r: x.r }));
}
/* stations first, then postcodes, towns and streets */
async function findPlaces(text) {
  const hits = find(text).slice(0, 5);
  let more = [];
  const famous = await findFamous(text).catch(() => []);
  const post = await findPostcode(text);
  if (post && post.missing) { const there = await findFar(text).catch(() => []); if (there.length) return { hits, more: there, say: '', first: true }; }
  if (post && post.missing) return { hits, more: famous, say: 'I don’t know that postcode. Check it, or try the street and town.' };
  if (post) more = [post]; else {
    // a street with exactly that name beats a famous place that's only on it
    const streets = await findStreets(text), q = norm(text), same = streets.filter(s => norm(s.name.split(',')[0]) === q), rest = streets.filter(s => !same.includes(s));
    more = famous.filter(f => f.r < 2).concat(same.slice(0, 5), famous.filter(f => f.r > 1), same.slice(5), rest).slice(0, 12);
  }
  const say = /^[a-z]{1,2}\d[a-z\d]? ?\d?[a-z]?$/i.test(text.trim()) ? 'Type the whole postcode' : '';
  const far = post ? [] : (await findFar(text).catch(() => [])).filter(f => !more.some(m => m.name === f.name));
  const sure = far.some(f => f.exact) && !hits.some(s => s.key === norm(text)) && !famous.some(f => f.r === 0);
  more = sure ? far.concat(more).slice(0, 14) : more.slice(0, 8).concat(far);
  // the station is only the better guess when its name starts with what was typed
  const first = sure || (famous.length > 0 && (!hits.length || !hits[0].key.startsWith(norm(text))));
  return { hits, more, say: say || (hits.length + more.length ? '' : 'Nothing with that name. Try the postcode, or the nearest town.'), first };
}

/* famous places in the main search box: tapping one finds the way there */
let famousNo = 0;
async function famousRows(text) {
  const no = ++famousNo, got = norm(text) ? await findFamous(text).catch(() => []) : [];
  const far = norm(text).length > 3 ? (await findFar(text).catch(() => [])).slice(0, 4) : [];
  if (no !== famousNo || !(got.length + far.length) || $('results').hidden) return;
  const ul = $('results'), good = got.filter(f => f.r < 3 || !hits.length).concat(far), rows = good.map(f => {
    const li = el('li', '', f.name);
    li.setAttribute('role', 'option'); li.dataset.famous = '1';
    li.append(el('small', '', `${f.note && far.includes(f) ? f.note : 'Famous place'}. Tap for the way there`));
    li.addEventListener('click', () => { typed = false; closeResults(); goTo(f); });
    return li;
  });
  if (!hits.length) ul.replaceChildren();
  ul.append(...rows);
}

const readPlaces = () => { try { return JSON.parse(localStorage.getItem('places')) || []; } catch { return []; } };
const writePlaces = list => { try { localStorage.setItem('places', JSON.stringify(list)); return true; } catch { return false; } };
const savedPlace = p => p.station ? stations.find(s => s.name === p.station) : { name: p.name, lat: p.lat, lon: p.lon, saved: true, ...(p.ask && { ask: p.ask }) };
const isStation = p => !!(p && p.box);
const spot = p => isStation(p) ? { lat: p.geo.points[0][0], lon: p.geo.points[0][1] } : p;
const appleWalk = (lat, lon, name) => {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return ios ? `maps://?daddr=${lat},${lon}&dirflg=w` : /Android/.test(navigator.userAgent) ? `geo:0,0?q=${lat},${lon}(${encodeURIComponent(name)})`
    : `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${lat},${lon}`;
};

/* ---------- a list under a text box ---------- */
function rowsFor(ul, rows, say, onPick) {
  ul.replaceChildren(...rows.map((r, i) => {
    const li = el('li', '', r.text);
    li.id = ul.id + i; li.setAttribute('role', 'option');
    if (r.note) li.append(el('small', '', r.note));
    li.addEventListener('click', () => onPick(r));
    return li;
  }), ...(say ? [el('li', 'none', say)] : []));
  ul.hidden = !rows.length && !say;
  ul.scrollTop = 0;
}

/* ---------- saved places ---------- */
let placePick = null, placeThen = null, placeNo = 0;
function openPlaces(name, then) {
  closeResults(); hideCard();
  placeThen = then || null; placePick = null;
  $('pname').value = name || ''; $('paddr').value = ''; $('pfound').textContent = ''; $('presults').hidden = true; $('psave').disabled = true;
  $('ptitle').textContent = name === 'Home' ? 'Where’s home?' : 'Saved places';
  drawPlaces();
  $('places').hidden = false;
  $('ptitle').focus({ preventScroll: true });
}
function drawPlaces() {
  const all = readPlaces();
  $('plist').replaceChildren(...all.map((p, i) => {
    const row = el('div', 'placerow'), words = el('span');
    words.append(el('b', '', p.name), el('small', '', p.station || p.label));
    const x = el('button', '', 'Remove'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + p.name);
    x.addEventListener('click', () => { all.splice(i, 1); writePlaces(all); drawPlaces(); });
    row.append(words, x);
    return row;
  }));
}
function closePlaces() { $('places').hidden = true; $('paddr').blur(); $('pname').blur(); }
function ready(r) { placePick = r; $('presults').hidden = true; $('psave').disabled = false; $('pfound').textContent = `${r.text} found. Ready to save`; }
$('paddr').addEventListener('input', async () => {
  placePick = null; $('psave').disabled = true; $('pfound').textContent = '';
  const text = $('paddr').value, no = ++placeNo;
  if (!norm(text)) { $('presults').hidden = true; return; }
  let got;
  try { got = await findPlaces(text); } catch { got = { hits: find(text).slice(0, 5), more: [], say: 'Addresses aren’t saved on this phone yet. Open the app on Wi-Fi first.' }; }
  if (no !== placeNo) return;
  const spots = got.more.map(p => ({ p, text: p.name, note: p.note })), near = got.hits.map(s => ({ s, text: s.name, note: 'Station' }));
  const rows = got.first ? spots.concat(near) : near.concat(spots);
  rowsFor($('presults'), rows, got.say || (rows.length ? '' : 'Nothing found. Try the postcode.'), r => {
    $('paddr').value = r.text; $('paddr').blur(); ready(r);
  });
  // a whole postcode needs no choosing
  if (rows.length === 1 && rows[0].p && !rows[0].note) ready({ ...rows[0], text: rows[0].p.name });
});
$('paddr').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const li = $('presults').querySelector('li:not(.none)'); if (li && !placePick) li.click(); else $('paddr').blur(); } });
$('psave').addEventListener('click', () => {
  if (!placePick) return;
  const name = $('pname').value.trim() || 'Home', all = readPlaces().filter(p => p.name.toLowerCase() !== name.toLowerCase());
  const p = placePick.s ? { name, station: placePick.s.name } : { name, label: placePick.text, lat: +placePick.p.lat.toFixed(5), lon: +placePick.p.lon.toFixed(5), ...(placePick.p.ask && { ask: placePick.p.ask }) };
  if (name.toLowerCase() === 'home') all.unshift(p); else all.push(p);
  if (!writePlaces(all)) return toast('This phone won’t let the app save. Turn off Private Browsing and try again.', 5000);
  closePlaces();
  toast(`${name} saved on this phone`, 2500);
  if (placeThen) placeThen(savedPlace(p));
});
$('pclose').addEventListener('click', closePlaces);

/* ---------- bus stops nearby ---------- */
const stopTitle = s => (s.letter ? `Stop ${s.letter}, ` : '') + s.name;
function nearStops(d, lat, lon, most = 10) {
  return d.list.filter(s => Math.abs(s.lat - lat) < .02 && Math.abs(s.lon - lon) < .03)
    .map(s => ({ s, d: metres(lat, lon, s.lat, s.lon) })).sort((a, b) => a.d - b.d).slice(0, most);
}
async function busesDue(id) {
  const all = await tfl(`StopPoint/${id}/Arrivals`);
  return all.map(a => ({ line: a.lineName, to: a.destinationName, mins: Math.max(0, Math.floor(a.timeToStation / 60)) })).sort((a, b) => a.mins - b.mins);
}
const dueText = m => m < 1 ? 'due now' : `${m} min`;
function pointAt(name, lat, lon, kind) {
  target = { s: { name, geo: { points: [[lat, lon]] } }, to: [lat, lon], other: kind || 'bus stop' };
  openCompass();
}
let stopsNo = 0;
async function openStops(lat, lon, title) {
  const no = ++stopsNo;
  closeResults(); hideCard();
  $('stops').hidden = false;
  $('stopstitle').textContent = title;
  $('stopstitle').focus({ preventScroll: true });
  $('stopsbody').replaceChildren(el('p', 'note', 'Looking…'));
  let d;
  try { d = await loadStops(); } catch { return $('stopsbody').replaceChildren(el('p', 'note', 'Bus stops aren’t saved on this phone yet. Open the app on Wi-Fi first.')); }
  if (no !== stopsNo) return;
  const got = nearStops(d, lat, lon), night = Router.clock(new Date()).night;
  if (night) got.sort((a, b) => !a.s.night.length - !b.s.night.length || a.d - b.d);
  const rows = got.map(({ s, d: far }) => {
    const box = el('details', 'row stop'), head = el('summary', 'head'), words = el('span');
    words.append(el('b', '', s.name), el('small', '', `${distance(far)}${s.towards ? ', towards ' + s.towards : ''}`));
    words.append(el('small', 'buses', night ? (s.night.length ? 'All night: ' + s.night.join(', ') : 'No night buses') : s.lines.join(', ')));
    head.append(el('em', 'letter', s.letter || '•'), words);
    const due = el('div', 'due'), go = el('div', 'go'), walk = el('a', '', 'Walk there'), point = el('button', '', 'Point me there');
    walk.href = appleWalk(s.lat, s.lon, stopTitle(s)); point.type = 'button';
    point.addEventListener('click', () => pointAt(stopTitle(s), s.lat, s.lon));
    go.append(walk, point); box.append(head, due, go);
    const load = async () => {
      if (!box.open || $('stops').hidden || no !== stopsNo) return;
      if (!due.childNodes.length) due.append(el('p', '', 'Checking when buses are due…'));
      try {
        const list = (await busesDue(s.id)).slice(0, 8);
        due.replaceChildren(...(list.length ? list.map(b => { const p = el('p', 'bus'); p.append(el('b', '', b.line), el('span', '', b.to), el('strong', '', dueText(b.mins))); return p; }) : [el('p', '', 'No buses due in the next half hour.')]));
      } catch { due.replaceChildren(el('p', '', 'Bus times need a signal.')); }
      clearTimeout(box.timer); box.timer = setTimeout(load, 30000);
    };
    box.addEventListener('toggle', load);
    return box;
  });
  $('stopsbody').replaceChildren(...(rows.length ? rows : [el('p', 'note', 'No London bus stops within about 2 km of here.')]));
  if (rows[0]) rows[0].open = true;
}
function closeStops() { stopsNo++; $('stops').hidden = true; }
$('stopsclose').addEventListener('click', closeStops);
$('cardstops').addEventListener('click', () => {
  const n = target, here = n.start && lastFix, p = here ? lastFix : spot(n.s);
  openStops(p.lat, p.lon, here ? 'Bus stops near you' : `Bus stops at ${n.s.name}`);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('places').hidden) closePlaces(); else if (!$('stops').hidden && $('compass').hidden) closeStops(); } });
