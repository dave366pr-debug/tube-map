'use strict';
/* ---------- trains and buses to anywhere, and a taxi for the last part when nothing goes there ---------- */
const RIDES = { all: 'tube,dlr,overground,elizabeth-line,tram,cable-car,national-rail,bus,replacement-bus,walking', bus: 'bus,replacement-bus,walking', train: 'tube,dlr,overground,elizabeth-line,tram,cable-car,national-rail,walking',
  swap: 'tube,dlr,overground,elizabeth-line,tram,national-rail,replacement-bus,walking' };
const isNight = () => Router.clock(tripDate()).night;
function rideNow() {
  if (ride) return ride;
  return isNight() || !isStation(ends.from) || !isStation(goal()) ? 'all' : 'train';
}
function drawRide() {
  const now = trip && trip.way || rideNow();
  for (const b of $('ride').children) b.setAttribute('aria-pressed', String(b.dataset.ride === now));
}
$('ride').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { ride = b.dataset.ride; planRoute(); } });

/* What TfL is told about each end: a station's id, or a spot rounded to about 100 metres. */
const refOf = p => isStation(p) && !lineNews().closed.has(stations.indexOf(p)) ? stopId(stations.indexOf(p)) : `${spot(p).lat.toFixed(3)},${spot(p).lon.toFixed(3)}`;
const endOf = p => isStation(p) ? stations.indexOf(p) : p.name;
async function askTfl(from, to, way, how = 'leasttime', again = true, when = tripAsk()) {
  const [end, via] = to.split('~');
  try { return (await tfl(`Journey/JourneyResults/${from}/to/${end}?mode=${RIDES[way]}&journeyPreference=${how}${via ? '&via=' + via : ''}${when}`)).journeys || []; }
  catch (e) {
    if (e.message === '404') return [];
    // TfL is sometimes too busy for a moment
    if (again && /^(429|5\d\d)$/.test(e.message)) { await new Promise(r => setTimeout(r, 1500)); return askTfl(from, to, way, how, false, when); }
    throw e;
  }
}
const drive = km => ({ km: km * 1.3, mins: 3 + km * 1.3 / 40 * 60 });
const kmFrom = (a, b) => metres(a.lat, a.lon, b.lat, b.lon) / 1000;

/* Places close to the destination that a bus or train can reach: the end of the public part of a taxi trip. */
async function dropOffs(from, to, way) {
  const d = await loadStops(), night = isNight(), dest = spot(to), whole = kmFrom(spot(from), dest);
  // the closest point each bus gets to
  const ends = pick => {
    const near = new Map();
    if (way !== 'train') for (const s of d.list) {
      const km = kmFrom(s, dest);
      for (const l of s[pick]) { const o = near.get(l); if (!o || km < o.km) near.set(l, { km, ref: s.id, lat: s.lat, lon: s.lon }); }
    }
    return [...near.values()];
  };
  const all = ends('lines');
  if (way !== 'bus') stations.forEach((s, i) => { const p = spot(s); all.push({ km: kmFrom(p, dest), ref: stopId(i), ...p }); });
  const out = [];
  const take = (list, most) => {
    let n = 0;
    for (const c of list.sort((a, b) => a.km - b.km)) {
      if (c.km < 2.5) continue;   // that is as good as going all the way
      if (c.km > whole * .8 || c.km > 45 || n === most) break;
      if (out.every(o => kmFrom(o, c) > Math.max(2.5, o.km * .35))) { out.push(c); n++; }
    }
  };
  if (night) take(ends('night'), 3);
  take(all, 4);
  return out;
}
async function planTaxi(from, to, way, now, best) {
  const dest = spot(to), stops = await dropOffs(from, to, way);
  const tries = await Promise.all(stops.map(async c => {
    try {
      // leave time for the taxi when there's a time to be there by
      const when = later && later.arrive ? tripAsk(10 + drive(c.km).mins) : undefined;
      const js = (await askTfl(refOf(from), c.ref, way, undefined, undefined, when)).map(raw => { const end = raw.legs[raw.legs.length - 1].arrivalPoint; const j = fromTfl(raw, now, endOf(from), tidy((end.commonName || '').replace(/\s+/g, ' '))); return { j, end }; }).filter(x => x.j.trains && !closedFor(x.j));
      if (!js.length) return null;
      const { j, end } = js.sort((a, b) => a.j.mins - b.j.mins)[0], last = j.steps[j.steps.length - 1];
      // a stroll to the very last stop is pointless when a taxi is coming
      const at = last.walk && j.steps.length > 1 ? j.steps[j.steps.length - 2] : null, spotAt = at && at.off ? at.off : end;
      if (at) j.steps.pop();
      const t = drive(kmFrom({ lat: spotAt.lat, lon: spotAt.lon }, dest));
      const wait = 10, extra = wait + t.mins - (at ? last.mins : 0);
      j.steps.push({ taxi: true, lines: [], from: j.steps[j.steps.length - 1].to, to: endOf(to), km: t.km, mins: t.mins, lat: dest.lat, lon: dest.lon });
      j.mins = later && later.arrive ? j.mins : Math.round(j.mins + extra); j.length = Math.round(j.length + extra); j.taxi = t.km; j.key += '|taxi';
      j.arrives = new Date(j.begin + j.length * 60000).toISOString().slice(11, 16);
      return j;
    } catch { return null; }
  }));
  const good = tries.filter(j => j && j.taxi > 1.5 && (!best || j.mins < best.mins - 20)).sort((a, b) => a.mins - b.mins);
  if (!good.length) return [];
  const out = [{ journey: good[0], badges: ['Quickest with a taxi'] }];
  const short = good.slice().sort((a, b) => a.taxi - b.taxi)[0];
  if (short !== good[0] && short.taxi < good[0].taxi * .75 && short.mins < good[0].mins + 90) out.push({ journey: short, badges: ['Shortest taxi ride'] });
  return out;
}
const closedFor = j => lineNews().shut.some(id => usesOnly(j, id));

const nearestTo = p => { if (isStation(p)) return { i: stations.indexOf(p), m: 0 }; let best = null; stations.forEach((s, i) => { for (const q of s.geo.entrances || s.geo.points) { const m = metres(p.lat, p.lon, q[0], q[1]); if (!best || m < best.m) best = { i, m }; } }); return best; };
/* If the way you'd normally go is closed, say so and why this is different. */
function detour(from, to, top) {
  const a = nearestTo(from), b = nearestTo(to), news = lineNews();
  if (a.i === b.i || a.m > 2500 || b.m > 2500) return news.closed.has(b.i) && b.m < 1200 ? [`${nameOf(b.i)} station is closed.`] : [];
  const usual = Router.plan(net, a.i, b.i, tripDate(), []).options[0];
  if (!usual || (top && crosses(news, top))) return [];
  const said = news.shut.filter(id => usesOnly(usual.journey, id)).map(id => `${lineName(id)} closed.`).concat(whyNot(news, usual.journey));
  return [...new Set(said)];
}

/* ---------- rail replacement buses ---------- */
/* TfL's planner often leaves these out of a longer trip, but its closure notices say where they run,
   so read the stations from there and ask for the trip by way of them. */
function replacementServices(problem) {
  const names = stations.map((s, i) => [` ${s.key} `, i]).sort((a, b) => b[0].length - a[0].length);
  return `${problem.why}. ${problem.more || ''}`.split(/[;.](?:\s+|$)|;|operate:/).filter(t => /replacement bus/i.test(t) || /^\s*service \w[\w-]*:/i.test(t)).map(t => {
    let left = ` ${norm(t)} `;
    const at = [];
    for (const [name, i] of names) if (left.includes(name)) { left = left.split(name).join(' / '); at.push(i); }
    return at;
  }).filter(at => at.length);
}
const usesReplacement = j => j.steps.some(s => s.lines && s.lines[0].startsWith('replacement-bus'));
async function replacementBuses(from, to, now) {
  const news = lineNews(), a = nearestTo(from), b = nearestTo(to);
  if (a.i === b.i) return null;
  const usual = Router.plan(net, a.i, b.i, tripDate(), []).options[0], shut = usual ? usual.journey.steps.flatMap(s => blocked(news, s)) : [];
  // a line that's closed completely can have replacement buses too
  if (usual) for (const id of news.shut) if (usesOnly(usual.journey, id)) shut.push(...(news.bad[id] || []));
  const services = shut.flatMap(replacementServices);
  if (!services.length) return null;
  const via = new Set(), start = spot(from), end = spot(to);
  for (const at of services) for (const p of [start, end]) {
    const i = at.slice().sort((x, y) => kmFrom(spot(stations[x]), p) - kmFrom(spot(stations[y]), p))[0];
    if (i !== a.i && i !== b.i) via.add(i);
  }
  const f = refOf(from), t = refOf(to);
  const got = await Promise.all([null, ...[...via].slice(0, 4)].map(i => askTfl(f, t + (i === null ? '' : '~' + stopId(i)), 'swap').catch(() => null)));
  if (got.every(x => !x)) return null;
  return got.filter(Boolean).flat().map(raw => fromTfl(raw, now, endOf(from), endOf(to))).filter(j => usesReplacement(j) && !closedFor(j) && !crosses(news, j)).sort((x, y) => x.mins - y.mins || x.changes - y.changes);
}
/* Shows a replacement bus next to the fastest way, whichever of them wins. */
async function addReplacement(no) {
  const from = ends.from, to = goal(), mine = trip;
  if (!mine || !mine.options.length || !mine.options[0].journey.live) return;
  const source = mine.source, news = lineNews(), a = nearestTo(from), b = nearestTo(to);
  const usual = a.i !== b.i && Router.plan(net, a.i, b.i, tripDate(), []).options[0];
  if (!usual || !(crosses(news, usual.journey) || news.shut.some(id => usesOnly(usual.journey, id)))) return;
  mine.source = 'Checking replacement buses…'; drawTrip();
  const found = await replacementBuses(from, to, tripNow()).catch(e => { console.warn(e); return null; });
  if (no !== planNo || trip !== mine) return;
  mine.source = source;
  const open = mine.options[mine.pick], before = mine.pick, top = mine.options[0], best = found && found[0];
  if (best && best.mins <= top.journey.mins + 60) {
    const same = mine.options.find(o => o.journey.key === best.key), by = 'uses a replacement bus';
    if (same) same.badges = [(same.badges.length === 3 && same.badges[0] === 'Fastest' ? 'Best route' : same.badges.join(' and ').replace('and F', 'and f')) + ', ' + by];
    else if (best.mins < top.journey.mins) {
      mine.options.unshift({ journey: best, badges: ['Fastest, ' + by] });
      if (usesReplacement(top.journey)) top.badges = ['Another replacement bus'];
    } else mine.options.splice(1, 0, { journey: best, badges: ['Replacement bus' + (best.length <= top.journey.length - 5 ? ', shorter trip' : '')] });
    // always say which is quickest for anyone who'd rather not get one
    const plain = mine.options.filter(o => !usesReplacement(o.journey)).sort((x, y) => x.journey.mins - y.journey.mins)[0];
    if (plain && plain !== mine.options[0]) {
      plain.badges = ['Fastest without a replacement bus'];
      const rest = mine.options.slice(1).filter(o => o !== plain && (o.badges[0] !== 'Another replacement bus' || (before && o === open)));
      mine.options.splice(0, mine.options.length, mine.options[0], plain, ...rest);
    }
    for (const o of mine.options) if (usesReplacement(o.journey) && !/replacement/i.test(o.badges.join())) o.badges = [o.badges.join(' and ').replace(/and F/g, 'and f') + ', ' + by];
    mine.notes.push({ text: 'Replacement buses can get stuck in traffic, so allow extra time.' });
  }
  mine.pick = before ? mine.options.indexOf(open) : 0;   // stay on the one that was opened
  drawTrip(); fitTrip();
}
async function planAny(no, way) {
  const from = ends.from, to = goal(), crow = kmFrom(spot(from), spot(to));
  const put = (result, source) => { trip = { notes: [], options: [], pick: 0, ...result, source, way }; drawTrip(); fitTrip(); };
  if (crow < .15) { trip = null; $('trip').hidden = true; drawTrace(); return toast('You’re already there', 3000); }
  // no way there, and it's a long way off, so a maps app will do better
  const giveUp = () => { if (ends.leg || Math.max(fromCentre(from), fromCentre(to)) < 45) return false; tooFar = { ...ends }; planRoute(); return true; };
  if (navigator.onLine === false) return Math.max(nearestTo(from).m, nearestTo(to).m) > 25000 && giveUp() ? undefined : put(planNear(from, to, way), 'No signal');
  put({ quiet: true, notes: [{ text: 'Looking at every way there…' }] }, 'Checking TfL…');
  try {
    await fetchNews().catch(() => null);
    const a = refOf(from), b = refOf(to);
    const [quick, easy, lazy] = await Promise.all([askTfl(a, b, way), askTfl(a, b, way, 'leastinterchange').catch(() => []), askTfl(a, b, way, 'leastwalking').catch(() => [])]);
    if (no !== planNo) return;
    const now = tripNow(), best = new Map(), notes = [];
    const add = list => {
      for (const raw of list) {
        const j = fromTfl(raw, now, endOf(from), endOf(to));
        if (closedFor(j)) continue;
        const old = best.get(j.key);
        if (!old || j.mins < old.mins) best.set(j.key, j);
      }
    };
    add([...quick, ...easy, ...lazy]);
    // everything goes through something that's closed, so go round it by bus
    if (way === 'all' && [...best.values()].every(j => !j.trains || crosses(lineNews(), j))) {
      add(await askTfl(a, b, 'bus').catch(() => []));
      if (no !== planNo) return;
    }
    const rides = avoidShut(lineNews(), [...best.values()].filter(j => j.trains)), stroll = crow * 1.3 / 4.8 * 60;
    const soon = rides.filter(j => j.mins < 720);   // TfL will happily suggest a bus that runs tomorrow
    const pool = soon.length ? soon : rides;
    let options = lessWalking(Router.choose(pool), pool);
    const top = options[0] && options[0].journey, lastLeg = top && top.steps[top.steps.length - 1];
    if (!top || top.begin - now > 40 * 60000 || (top.mins > 75 && isNight()) || (lastLeg.walk && lastLeg.mins > 25)) {
      if (options.length) put({ options, notes: [{ text: 'Checking whether a taxi for the last part is quicker…' }] }, 'Checking TfL…');
      const cabs = await planTaxi(from, to, way, now, top).catch(() => []);
      if (no !== planNo) return;
      if (cabs.length) notes.push({ text: 'Taxi times are rough, with 10 minutes added to find one. Book it before you get off, as taxis can be scarce late at night.' });
      if (cabs.length && top) options.forEach(o => { o.badges = [top.begin - now > 40 * 60000 && o === options[0] ? 'Wait, and go all the way' : 'All the way, ' + o.badges.join(' and ').toLowerCase()]; });
      options = cabs.concat(cabs.length && !soon.length ? [] : options.slice(0, 2));
    }
    if (stepFree) { options = await checkLifts(options, notes); if (no !== planNo) return; }
    if (stroll < 45) notes.push({ text: `Or just walk: about ${howLong(stroll)}.` });
    if (!options.length && way !== 'bus' && giveUp()) return;
    if (!options.length) return put({ quiet: true, stopsButton: true, notes: [{ strong: true, text: way === 'bus' ? 'TfL can’t find a way there by bus. Try “Trains and buses”.' : `TfL can’t find a way there ${farAhead() ? 'then' : 'right now'}. A taxi may be the only way.` }] }, 'No route found');
    if (crosses(lineNews(), options[0].journey)) notes.unshift({ strong: true, text: stillGoes(options[0].journey) });
    const first = options[0].journey, why = way === 'bus' || isNight() ? [] : detour(from, to, first);
    if (why.length) notes.unshift({ strong: true, text: `${why.join(' ')} Go this way instead.` });
    if (first.begin - now > 40 * 60000) notes.push({ strong: true, text: `Nothing leaves until ${first.leaves}${Math.floor(first.begin / 864e5) > Math.floor(now / 864e5) ? ' ' + dayText(first.begin) : ''}.` });
    put({ options, notes, stopsButton: isNight() && !farAhead() }, sourceText());
    if (way !== 'bus') return addReplacement(no);
  } catch (e) {
    if (!/^\d+$/.test(e.message)) console.warn(e);
    if (no === planNo) put(planNear(from, to, way), 'Couldn’t reach TfL');
  }
}
/* No signal: go by train between the nearest stations, with typical times. */
function planNear(from, to, way) {
  if (way === 'bus') return { quiet: true, stopsButton: true, notes: [{ strong: true, text: 'Bus routes need a signal. You can still find your nearest stops and which buses use them.' }] };
  const a = nearestTo(from), b = nearestTo(to), night = isNight();
  if (a.i === b.i) return { quiet: true, stopsButton: true, notes: [{ strong: true, text: `Both ends are closest to ${stations[a.i].name}, so a train won’t help. Bus routes need a signal.` }] };
  const got = planOffline(a.i, b.i);
  const hop = (m, x, y, end) => m > 2500 ? { taxi: true, lines: [], from: x, to: y, ...drive(m / 1000), ...end } : { walk: true, from: x, to: y, mins: m * 1.3 / 80 + 1, stations: [x, y] };
  const options = got.options.map(o => {
    const j = { ...o.journey, steps: o.journey.steps.slice() };
    if (a.m > 80) { const h = hop(a.m, from.name, a.i, spot(stations[a.i])); j.steps.unshift(h); j.mins = Math.round(j.mins + h.mins); }
    if (b.m > 80) { const h = hop(b.m, b.i, to.name, spot(to)); j.steps.push(h); j.mins = Math.round(j.mins + h.mins); }
    return { badges: o.badges, journey: j };
  });
  const notes = got.notes.filter(n => n.strong);
  if (stepFree) notes.unshift({ strong: true, text: 'Step-free routes need a signal. This one may have stairs or escalators.' });
  if (night) notes.unshift({ strong: true, text: 'Trains are mostly closed now and bus routes need a signal. Find your nearest night bus below, or wait for the first train at about 05:30.' });
  notes.push({ text: 'This is by train only, with typical times. Buses need a signal.' });
  return { options, notes, stopsButton: true };
}

/* ---------- get home ---------- */
function goHome() {
  const home = readPlaces().find(p => p.name.toLowerCase() === 'home');
  if (!home) return openPlaces('Home', goTo);
  goTo(savedPlace(home));
}
function goTo(place) { lastFix = null; later = null; openRoute(null, place); fromHere(); }
$('homeopen').addEventListener('click', goHome);

/* ---------- taxi ---------- */
function uberLink(s) {
  const a = el('a', 'cablink', 'Open Uber');
  a.href = `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${s.lat}&dropoff[longitude]=${s.lon}&dropoff[nickname]=${encodeURIComponent(nameOf(s.to))}`;
  a.target = '_blank'; a.rel = 'noopener noreferrer';
  return a;
}

/* ---------- guide: one big step at a time ---------- */
let guide = null, gWatch = null, gTimer = null, gWake = null, gFix = null;
/* TfL often names a group of stops. Find the actual stop, so live times and the arrow are for the right one. */
function realStop(d, get, line) {
  if (d.byId.has(get.id)) return get;
  const near = d.list.filter(s => Math.abs(s.lat - get.lat) < .003 && s.lines.some(l => l.toLowerCase() === line.toLowerCase())).map(s => ({ s, m: metres(s.lat, s.lon, get.lat, get.lon) })).filter(x => x.m < 150);
  const same = get.letter ? near.filter(x => x.s.letter === get.letter) : near, hit = same.sort((a, b) => a.m - b.m)[0];
  // two stops facing each other are too alike to guess between
  return hit && (get.letter || hit.m < 15) ? { ...get, id: hit.s.id, letter: get.letter || hit.s.letter, lat: hit.s.lat, lon: hit.s.lon } : { ...get, id: null };
}
const trainFor = (s, bus) => !bus && typeof s.from === 'number' && typeof s.to === 'number' && LINE_NAMES[s.lines[0]] && !/thameslink|tram|cable/.test(s.lines[0]) ? { line: s.lines[0], from: s.from, to: s.to } : null;
function makeGuide(j) {
  const cards = [], end = spot(goal());
  j.steps.forEach((s, i) => {
    const prev = j.steps[i - 1];
    if (s.walk) {
      if (i === j.steps.length - 1) cards.push({ kind: 'walk', title: `Walk to ${nameOf(s.to)}`, text: `About ${howLong(s.mins)}`, lat: end.lat, lon: end.lon, name: nameOf(s.to), what: 'place' });
      return;
    }
    if (s.taxi) { cards.push({ kind: 'taxi', title: `Taxi or Uber to ${nameOf(s.to)}`, text: `${miles(s.km)[0].toUpperCase()}${miles(s.km).slice(1)}, roughly ${howLong(s.mins)}`, to: nameOf(s.to), lat: s.lat, lon: s.lon }); return; }
    const bus = /bus/.test(s.lines[0]), line = lineName(s.lines[0]), heads = s.heads.length ? ' towards ' + s.heads.map(nameOf).join(' or ') : '';
    const at = bus && s.get.letter ? `Stop ${s.get.letter}` : bus ? 'the bus stop' : nameOf(s.from);
    const inside = !bus && prev && !prev.walk && !/bus/.test((prev.lines || [''])[0]);
    cards.push({ kind: 'go', bus, letter: bus ? s.get.letter : '', title: inside ? `Change to the ${line}` : `Go to ${at}`, text: bus ? `${s.get.name}, for ${line.replace(/^Bus/, 'bus').replace(/^R/, 'r')}` : inside ? `At ${nameOf(s.from)}` : `For the ${line}`, lat: s.get.lat, lon: s.get.lon, name: bus ? stopTitle(s.get) : nameOf(s.from), what: bus ? 'bus stop' : 'station', inside, tube: trainFor(s, bus),
      stop: bus ? s.get.id : null, line: bus && line.startsWith('Bus ') ? line.slice(4) : null, leaves: s.leaves });
    cards.push({ kind: 'ride', bus, title: `Get on ${bus ? line.replace(/^Bus/, 'bus').replace(/^Rail/, 'the rail').replace(/^Repl/, 'repl') : 'the ' + line}`, colour: lineColour(s.lines[0]), badge: bus ? line.replace(/^(Bus|Replacement bus) |^Rail.*/, '') : '', text: `${heads.trim() ? heads.trim()[0].toUpperCase() + heads.trim().slice(1) + '. ' : ''}Leaves about ${s.leaves}.`,
      off: `Get off at ${bus ? s.off.name : nameOf(s.to)}`, stops: s.stops, mins: s.mins, stop: bus ? s.get.id : null, line: bus && line.startsWith('Bus ') ? line.slice(4) : null, path: s.path, leaves: s.leaves, tube: trainFor(s, bus) });
  });
  if (ends.leg) cards.push({ kind: 'end', title: `You’re at ${ends.leg.name}`, text: `Now get the train ${trainTo(ends.to)}. Pick a maps app and it will show you which one.`, train: { name: ends.to.name, ...spot(ends.to), ...(ends.to.ask && { ask: ends.to.ask }) } });
  else cards.push({ kind: 'end', title: 'You’re there', text: nameOf(j.steps[j.steps.length - 1].to) });
  const to = ends.to;
  // a trip for tomorrow is kept until it's over
  return { at: Math.max(Date.now(), realTime(j.begin).getTime()), begin: realTime(j.begin).getTime(), i: 0, cards, to: isStation(to) ? { station: to.name } : { name: to.name, lat: to.lat, lon: to.lon, ...(to.ask && { ask: to.ask }) } };
}
const keepGuide = () => { try { if (guide) localStorage.setItem('guide', JSON.stringify(guide)); else localStorage.removeItem('guide'); } catch {} };
async function startGuide(j) {
  const d = await loadStops().catch(() => null);
  if (d) for (const s of j.steps) if (s.get && /bus/.test(s.lines[0])) s.get = realStop(d, s.get, lineName(s.lines[0]).replace('Bus ', ''));
  if (!trip || !trip.options.some(o => o.journey === j)) return;
  guide = makeGuide(j); openGuide();
}
function openGuide() {
  $('guide').hidden = false;
  gFix = null;
  if (gWatch === null && navigator.geolocation) gWatch = navigator.geolocation.watchPosition(p => {
    gFix = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() };
    lastFix = { lat: gFix.lat, lon: gFix.lon, at: gFix.at };
    drawWhere();
  }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
  guideAwake();
  drawGuide();
}
async function guideAwake() { try { gWake = await navigator.wakeLock.request('screen'); if ($('guide').hidden) gWake.release(); } catch {} }
function closeGuide() {
  $('guide').hidden = true; guide = null; keepGuide();
  if (gWatch !== null) navigator.geolocation.clearWatch(gWatch);
  gWatch = null; clearTimeout(gTimer);
  if (gWake) gWake.release().catch(() => {});
  gWake = null;
}
function drawGuide() {
  const c = guide.cards[guide.i], last = guide.i === guide.cards.length - 1;
  keepGuide();
  $('gcount').textContent = last ? 'Finished' : `Step ${guide.i + 1} of ${guide.cards.length - 1}`;
  const b = $('gbadge'); b.className = c.kind + (c.bus ? ' bus' : ''); b.style.background = c.kind === 'ride' ? c.colour : '';
  b.textContent = c.kind === 'go' && c.bus ? c.letter || '•' : c.kind === 'ride' ? c.badge : ''; b.hidden = !b.textContent;
  $('gtitle').textContent = c.title;
  $('gtext').textContent = c.text;
  const go = [];
  if (c.off) { const p = el('p', 'off', c.off); p.append(el('small', '', `${count(c.stops, 'stop')}, about ${howLong(c.mins)}`)); go.push(p); }
  if ((c.kind === 'go' && !c.inside) || c.kind === 'walk') {
    const w = el('a', '', 'Walking map'), p = el('button', '', 'Point me there'); p.type = 'button';
    w.href = appleWalk(c.lat, c.lon, c.name);
    p.addEventListener('click', () => pointAt(c.name, c.lat, c.lon, c.what));
    go.push(w, p);
  }
  if (c.train) go.push(...mapsLinks(null, c.train).children, el('p', 'off', 'Then look for your train on the big boards.'));
  if (c.kind === 'taxi') go.push(uberLink({ lat: c.lat, lon: c.lon, to: c.to }));
  $('ggo').replaceChildren(...go);
  const n = guide.cards[guide.i + 1];
  $('gnext').textContent = n && n.kind !== 'end' ? `Next: ${n.title}` : '';
  $('gback').disabled = !guide.i;
  $('gon').textContent = last ? 'Done' : c.kind === 'go' ? 'I’m here' : c.kind === 'ride' ? 'I’ve got off' : 'Next';
  $('glost').hidden = last;
  $('gbody').scrollTop = 0;
  $('gtitle').focus({ preventScroll: true });
  $('gdue').replaceChildren();
  drawWhere(); drawDue();
}
async function drawDue() {
  clearTimeout(gTimer);
  const g = guide, c = g && g.cards[g.i], i = g && g.i;
  if (!c) return;
  const usual = c.kind === 'go' && c.leaves ? [el('p', '', `Leaves about ${c.leaves}`)] : [];
  // live times are no use for a trip that's hours away
  if (g.begin - Date.now() > 45 * 60000) return $('gdue').replaceChildren(el('p', '', `This trip leaves at ${isoOf(londonClock(new Date(g.begin))).slice(11, 16)} ${dayText(londonClock(new Date(g.begin)))}`));
  if (c.tube) {
    let show = usual;
    try {
      await loadNet();
      const got = await nextTrains(c.tube.line, c.tube.from, c.tube.to);
      if (got.length) show = got.flatMap(({ platform, list }) => { const p = el('p', 'plat', platform || 'Next train'); p.append(el('small', '', list.map(t => dueText(t.mins)).join(', then ') + (list[0].to ? `. First one goes to ${list[0].to}` : ''))); return [p]; });
    } catch { show = usual.concat(el('p', '', 'Live train times need a signal')); }
    if (guide !== g || g.i !== i) return;
    $('gdue').replaceChildren(...show);
    gTimer = setTimeout(drawDue, 30000);
    return;
  }
  if (!c.stop || !c.line) return usual.length ? $('gdue').replaceChildren(...usual) : null;
  let text;
  try {
    const list = (await busesDue(c.stop)).filter(b => b.line.toLowerCase() === c.line.toLowerCase()).slice(0, 3);
    text = list.length ? `Bus ${c.line}: ${list.map(b => dueText(b.mins)).join(', then ')}` : c.kind === 'ride' ? '' : `No ${c.line} showing yet. It should leave about ${c.leaves}`;
  } catch { text = 'Live bus times need a signal'; }
  if (guide !== g || g.i !== i) return;
  $('gdue').replaceChildren(...(text ? [el('p', '', text)] : []));
  gTimer = setTimeout(drawDue, 30000);
}
/* Uses GPS to say how far the stop is, or how many bus stops are left. */
function drawWhere() {
  if ($('guide').hidden || !guide) return;
  const c = guide.cards[guide.i], box = $('gleft');
  let text = '', now = false;
  if (gFix && Date.now() - gFix.at < 60000 && gFix.acc < 150) {
    if ((c.kind === 'go' && !c.inside) || c.kind === 'walk') { const d = metres(gFix.lat, gFix.lon, c.lat, c.lon); text = d < 30 ? 'You’re about there' : distance(d) + ' away'; }
    if (c.kind === 'ride' && c.path) {
      let left = 0, best = null;
      for (let k = c.path.length - 1; k >= 0; k--) {
        const p = c.path[k], q = c.path[k + 1];
        if (q) left += metres(p[0], p[1], q[0], q[1]);
        const off = metres(gFix.lat, gFix.lon, p[0], p[1]);
        if (!best || off < best.off) best = { off, left };
      }
      if (best.off < 300) {
        now = best.left < 500;
        text = best.left < 80 ? 'This is your stop. Get off here' : now ? 'Your stop is coming up. Press the bell' : distance(best.left) + ' to go';
      }
    }
  }
  box.classList.toggle('now', now);
  box.hidden = !text;
  if (box.textContent !== text) box.textContent = text;
}
$('gon').addEventListener('click', () => { if (guide.i === guide.cards.length - 1) return closeGuide(); guide.i++; $('gleft').hidden = true; drawGuide(); });
$('gback').addEventListener('click', () => { if (guide.i) { guide.i--; $('gleft').hidden = true; drawGuide(); } });
$('gclose').addEventListener('click', closeGuide);
$('glost').addEventListener('click', () => { const to = guide.to; closeGuide(); goTo(to.station ? stations.find(s => s.name === to.station) : to); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('guide').hidden) { guideAwake(); drawDue(); } });
/* Phones often shut the app while you are in Maps or Uber, so carry on where you were. */
mapReady.promise.then(() => {
  try { const g = JSON.parse(localStorage.getItem('guide')); if (g && Date.now() - g.at < 4 * 3600e3 && g.cards[g.i]) { guide = g; openGuide(); } } catch {}
});
