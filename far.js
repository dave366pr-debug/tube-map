'use strict';
/* ---------- trips that go further than TfL's planner: get to the right London station, then hand over to a maps app ---------- */
const CENTRE = { lat: 51.5074, lon: -.1278 };
const loadFar = () => once('far', async () => {
  const d = await getJSON('data/far.json');
  d.sectorOf = new Map(d.sectors.map(s => [s[0], s]));
  d.places = d.towns.map(([name, r, lat, lon, size]) => ({ name, note: `Town or area, ${d.regions[r]}`, lat, lon, size, key: norm(name) }))
    .concat(d.stations.map(([name, lat, lon]) => ({ name: `${name} station`, note: 'Railway station', lat, lon, size: 0, rail: true, key: norm(name) })));
  return d;
});
/* TfL's planner stops working past about here */
const farOut = p => { const s = spot(p); return s.lat < 51.03 || s.lat > 52.08 || s.lon < -1.36 || s.lon > .95; };
const fromCentre = p => kmFrom(spot(p), CENTRE);
/* anywhere outside the area that's looked up in detail: postcodes, towns and railway stations */
async function findFar(text) {
  const d = await loadFar(), m = text.toUpperCase().replace(/[^A-Z0-9]/g, '').match(POSTCODE);
  if (m) {
    const s = d.sectorOf.get(`${m[1]} ${m[2]}`), name = `${m[1]} ${m[2]}${m[3]}`;
    if (!s) return [];
    const here = { lat: s[1], lon: s[2] }, town = d.places.filter(p => p.size > 40).map(p => ({ p, d: kmFrom(p, here) / Math.sqrt(p.size) })).sort((a, b) => a.d - b.d)[0];
    return [{ name, ask: name, note: town ? `Near ${town.p.name}` : '', ...here, exact: true }];
  }
  let q = norm(text).replace(/ station$/, '');
  if (q.length < 3) return [];
  const look = q => { const words = q.split(' '); return d.places.filter(p => { const bits = p.key.split(' '); return words.every(w => bits.some(b => b.startsWith(w))); }); };
  let got = look(q);
  // "Liverpool New Street": some of it is right, so show what there is in Liverpool
  while (!got.length && q.includes(' ')) { q = q.slice(0, q.lastIndexOf(' ')); if (q.length < 5) break; got = look(q); }
  const rank = p => (p.key === q ? 0 : p.key.startsWith(q + ' ') ? 1 : p.key.startsWith(q) ? 2 : 3) - Math.min(p.size, 2000) / 1000 - (p.rail ? .6 : 0);
  return got.map(p => ({ p, r: rank(p) })).sort((a, b) => a.r - b.r || a.p.name.length - b.p.name.length).slice(0, 6).map(({ p }) => ({ name: p.name, note: p.note, lat: p.lat, lon: p.lon, exact: p.key === norm(text).replace(/ station$/, '') }));
}

/* The London station that trains to this place usually go from. */
async function londonEnd(p) {
  const d = await loadFar(), at = spot(p);
  let best = null;
  for (const s of d.sectors) { const k = kmFrom({ lat: s[1], lon: s[2] }, at); if (!best || k < best.k) best = { k, s }; }
  let name = d.from[best.s[3]];
  // direct trains on the Brighton line go from St Pancras as well as Victoria, so use whichever is nearer
  const at2 = n => kmFrom(spot(ends.from), spot(stations.find(x => x.name.startsWith(n))));
  if (name === 'Victoria' && ends.from && at.lat > 50.8 && at.lat < 51.1 && Math.abs(at.lon + .14) < .08 && at2('King’s Cross & St Pancras') < at2('Victoria')) name = 'St Pancras';
  return name ? { name, s: stations.find(x => x.name === name || (/^(King’s Cross|St Pancras)$/.test(name) && x.name.startsWith('King’s Cross & St Pancras'))) } : null;
}
/* Where this app's own part of the trip ends: the place itself, or the London station for the big train. */
const goal = () => ends.leg ? ends.leg.stop : ends.to;
let tooFar = null;   // a trip TfL has already said no to
const sameTrip = t => t && t.from === ends.from && t.to === ends.to;
/* Works out ends.leg. Null means the app can plan the whole trip itself. */
async function splitTrip() {
  const { from, to } = ends;
  if (!farOut(from) && !farOut(to) && !sameTrip(tooFar)) return null;
  const away = fromCentre(to) > 40, term = await londonEnd(away ? to : from).catch(() => null);
  if (!away || !term || !term.s) return { whole: true, stop: null, into: !away && fromCentre(to) < 25 && term ? term.name : '' };
  // only go into London for the train if you're in it, and not already well on the way
  const start = spot(term.s), near = kmFrom(spot(from), start);
  if (fromCentre(from) > 25 || (near > 6 && kmFrom(spot(from), spot(to)) < kmFrom(start, spot(to)) - 12)) return { whole: true, stop: null, into: '' };
  return { stop: term.s, name: term.name, there: near < .5 };
}
const isApple = () => appleWalk(0, 0, '').startsWith('maps:');
/* from: a place, or null for wherever the phone is */
function mapsLinks(from, to) {
  const at = p => encodeURIComponent(p.ask ? `${p.ask}, UK` : `${spot(p).lat},${spot(p).lon}`), box = el('div', 'go');
  const add = (name, href) => { const a = el('a', '', name); a.href = href; if (/^https/.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } box.append(a); };
  if (isApple()) add('Apple Maps', `maps://?${from ? `saddr=${at(from)}&` : ''}daddr=${at(to)}&dirflg=r`);
  add('Google Maps', `https://www.google.com/maps/dir/?api=1${from ? `&origin=${at(from)}` : ''}&destination=${at(to)}&travelmode=transit`);
  return box;
}
const trainTo = p => p.saved ? (p.name.toLowerCase() === 'home' ? 'home' : 'there') : `to ${p.name}`;
const inWords = p => p.here ? 'where you are' : p.name;
/* The box at the top of the trip for the part TfL can't plan. */
function handOver() {
  const all = el('div'), late = lateBox(ends.leg, ends.from, ends.to);
  if (late) all.append(late);
  all.append(mapsBox());
  return all;
}
function mapsBox() {
  const { from, to, leg } = ends, box = el('div', 'handover');
  if (leg.whole) {
    box.append(el('b', '', 'This trip goes outside London'), el('p', '', `Pick a maps app. It will show you the trains from ${inWords(from)} to ${inWords(to)}.`), mapsLinks(from.here ? null : from, to));
    if (leg.into) box.append(el('p', '', `Trains from there usually come into ${leg.into}. Once you’re in London, open this app again and it will take you the rest of the way.`));
    return box;
  }
  box.append(el('b', '', leg.there ? `Get the train from ${leg.name}` : `Get to ${leg.name}, then get the train`),
    el('p', '', `Trains ${trainTo(to)} usually go from ${leg.name}. Check the times before you set off:`), mapsLinks({ ...spot(leg.stop) }, to));
  if (later && !leg.there) box.append(el('p', '', `The maps app starts with trains leaving now, so change the time in it to about ${isoOf(later.at).slice(11, 16)} ${dayText(later.at)}.`));
  return box;
}
function planFar() {
  trip = { notes: [], options: [], pick: 0, quiet: true, source: 'Outside London', way: ride || 'all' };
  drawTrip(); fitTrip();
}
