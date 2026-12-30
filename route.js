'use strict';
/* ---------- route finder: the screen. The working-out is in router.js ---------- */
const LINE_NAMES = { bakerloo: 'Bakerloo line', central: 'Central line', circle: 'Circle line', district: 'District line',
  'hammersmith-city': 'Hammersmith & City line', jubilee: 'Jubilee line', metropolitan: 'Metropolitan line', northern: 'Northern line',
  piccadilly: 'Piccadilly line', victoria: 'Victoria line', 'waterloo-city': 'Waterloo & City line', dlr: 'DLR', elizabeth: 'Elizabeth line',
  tram: 'Tram', 'london-cable-car': 'Cable car', liberty: 'Liberty line', lioness: 'Lioness line', mildmay: 'Mildmay line',
  suffragette: 'Suffragette line', weaver: 'Weaver line', windrush: 'Windrush line', thameslink: 'Thameslink' };
const SHUT = ['Closed', 'Suspended', 'Planned Closure', 'Not Running', 'Bus Service'];
const PART = ['Part Closure', 'Part Closed', 'Part Suspended'];
const ends = { from: null, to: null, leg: null };   // leg: see splitTrip in far.js
let ride = null, net = null, netLoading = null, aim = 'from', trip = null, planNo = 0;

const TRAIN_NAMES = { c2c: 'c2c', crosscountry: 'CrossCountry', 'cross-country': 'CrossCountry' };
const lineName = id => LINE_NAMES[id] || TRAIN_NAMES[id] || (id.startsWith('bus-') ? 'Bus ' + id.slice(4).toUpperCase() : id === 'replacement-bus' ? 'Rail replacement bus' : id.startsWith('replacement-bus-') ? 'Replacement bus ' + id.slice(16).toUpperCase() : id.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' '));
const lineList = ids => {
  if (ids.length === 1) return lineName(ids[0]);
  const n = ids.map(i => lineName(i).replace(/ line$/, ''));
  return n.slice(0, -1).join(', ') + ' or ' + n[n.length - 1] + ' line';
};
const nameOf = i => typeof i === 'string' ? i : stations[i].name;
const howLong = m => { m = Math.max(1, Math.round(m)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`; };
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const changesText = n => n ? count(n, 'change') : 'no changes';

function loadNet() {
  return netLoading ||= getJSON('data/routes.json').then(d => {
    net = Router.prepare(d);
    net.byId = new Map();
    d.ids.forEach((list, i) => list.forEach(id => net.byId.set(id, i)));
    return net;
  }).catch(e => { netLoading = null; throw e; });
}

/* ---------- what TfL last said about the lines ---------- */
function lineNews() {
  const saved = savedNews();
  if (!saved || !saved.lines) return { shut: [], part: [], other: {}, bad: {}, closed: new Set(), exits: new Map(), at: null, old: false };
  const old = Date.now() - saved.at > 12 * 3600e3, shut = [], part = [], other = {}, bad = {};
  if (!old) for (const l of saved.lines) {
    const words = l.what ? l.what.split(' · ') : [];
    if (words.some(w => SHUT.includes(w))) shut.push(l.id);
    else if (words.some(w => PART.includes(w))) part.push(l.id);
    if (words.length && !words.every(w => w === 'Service Closed')) other[l.id] = l.what;
    if (net) for (const b of l.bad || []) if (b.what !== 'Service Closed') (bad[l.id] ||= []).push({ ...b, at: new Set(b.ids.map(i => net.byId.get(i)).filter(i => i !== undefined)) });
  }
  const places = list => new Set(!old && net && list ? list.map(i => net.byId.get(i)).filter(i => i !== undefined) : []);
  return { shut, part, other, bad, closed: places(saved.closed), exits: new Map(old || !net ? [] : (saved.exits || []).map(x => [net.byId.get(x.id), x.text])), at: saved.at, old };
}
/* Does a problem cover two stations next to each other on this part of the journey? */
// (gaps: some stations on the way aren't known, so any two inside the closure count)
const covers = (b, list, gaps) => b.at.size < 2 ? true : gaps ? list.filter(x => b.at.has(x)).length > 1 : list.some((x, i) => i && b.at.has(x) && b.at.has(list[i - 1]));
const problems = (news, line, s) => { const list = s.stations || []; return (news.bad[line] || []).filter(b => covers(b, list, list.length < 2 || (s.calls && list.length !== s.stops + 1))); };
/* "between Rayners Lane and Uxbridge", in TfL's words when they can be found */
function whereabouts(b) {
  const m = b.why.replace(/^[^:]{0,60}:/, '').match(/(?:service|services|trains|delays|closed|suspended|closure)\b[^.;]{0,40}?\b(between|from) ((?!\w+day)[A-Z][^.;,]*? (?:and|to) .+?)(?=[.;,]| due| because| while| owing| as | until| on (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)|$)/);
  if (m) return `between ${m[1] === 'from' ? m[2].replace(' to ', ' and ') : m[2]}`;
  const n = [...b.at].map(nameOf);
  return n.length && n.length < 4 ? 'around ' + n.join(', ') : 'on part of the line';
}
/* closures on this step, but only if every line that could do it is closed there */
const blocked = (news, s) => {
  if (s.walk || s.taxi) return [];
  const all = s.lines.map(line => problems(news, line, s).filter(b => PART.includes(b.what) && b.at.size > 1).map(b => ({ ...b, line })));
  return all.every(x => x.length) ? all.flat() : [];
};
const crosses = (news, j) => j.steps.some(s => blocked(news, s).length || (!s.walk && !s.taxi && !/bus/.test(s.lines[0]) && (news.closed.has(s.from) || news.closed.has(s.to))));
/* What stops the usual journey today, in words. */
function whyNot(news, j) {
  const said = [];
  for (const s of j.steps) {
    for (const b of blocked(news, s)) said.push(`${lineName(b.line)} closed ${whereabouts(b)}.`);
    if (!s.walk && !s.taxi) for (const x of [s.from, s.to]) if (news.closed.has(x)) said.push(`${nameOf(x)} station is closed.`);
  }
  return [...new Set(said)];
}
const stillGoes = j => `${whyNot(lineNews(), j).join(' ')} TfL’s planner still suggests going this way, so check before you set off.`;
const block = news => {
  const cuts = Object.entries(news.bad).flatMap(([line, list]) => list.filter(b => PART.includes(b.what) && b.at.size > 1).map(b => ({ line, at: b.at })));
  if (!cuts.length && !news.closed.size) return null;
  return { key: news.at + ':' + cuts.length, closed: news.closed, cut: (line, a, b) => cuts.some(c => c.line === line && c.at.has(a) && c.at.has(b)) };
};
const clockText = at => {
  const d = new Date(at), time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + time;
};
const lineColour = id => COLOURS[id] || (/bus/.test(id) ? '#e1251b' : '#666');
const miles = km => { const m = km * .621; return m < 1.5 ? 'about a mile' : `about ${Math.round(m)} miles`; };
const viaText = j => {
  const at = j.steps.filter(s => !s.walk).slice(0, -1).map(s => nameOf(s.to));
  return (at.length ? 'via ' + at.join(' and ') + ', ' : `direct on the ${lineList(j.steps.find(s => !s.walk).lines)}, `) + count(j.stops, 'stop');
};
const walkMins = j => Math.round(j.steps.reduce((t, s) => t + (s.walk ? s.mins : 0), 0));
/* Offer a way with a lot less walking than the best one, if it doesn't take much longer. */
function lessWalking(options, list) {
  if (!options.length) return options;
  const top = options[0].journey, much = walkMins(top);
  const best = list.filter(j => much - walkMins(j) >= 8 && j.mins <= top.mins + 30).sort((a, b) => walkMins(a) - walkMins(b) || a.mins - b.mins)[0];
  if (!best) return options;
  const same = options.find(o => o.journey.key === best.key);
  if (same) same.badges.push('Least walking'); else options.splice(1, 0, { journey: best, badges: ['Least walking'] });
  return options;
}
const usesOnly = (j, id) => j.steps.some(s => !s.walk && s.lines.length === 1 && s.lines[0] === id);

/* ---------- working it out ---------- */
function planOffline(from, to) {
  const news = lineNews(), when = tripDate();
  const usual = Router.plan(net, from, to, when, []);
  let got = usual;
  const notes = [];
  const wall = block(news);
  if (news.shut.length || wall) {
    got = Router.plan(net, from, to, when, news.shut, wall);
    if (!got.options.length && usual.options.length) {
      const names = news.shut.filter(id => usual.options.some(o => o.journey.steps.some(s => !s.walk && s.lines.includes(id)))), why = whyNot(news, usual.options[0].journey);
      got = usual;
      notes.push({ strong: true, text: `${names.length ? names.map(lineName).join(' and ') + ' closed' : why.length ? why.join(' ').replace(/\.$/, '') : 'A line you need is closed'}, and there is no way round it on this map. This is the usual route for when it’s running.` });
    } else if (usual.options.length) {
      const hit = news.shut.filter(id => usesOnly(usual.options[0].journey, id));
      const why = hit.map(id => `${lineName(id)} closed.`).concat(whyNot(news, usual.options[0].journey));
      if (why.length) notes.push({ strong: true, text: `${why.join(' ')} Go ${viaText(got.options[0].journey)}.` });
    }
  }
  if (got.rushOnly) notes.push({ text: 'Part of this route only runs in weekday rush hours, about 6:30 to 9:30 and 16:00 to 19:00.' });
  if (got.now && got.now.night) notes.push({ text: 'Most lines are closed from about 00:30 to 05:30.' });
  else if (got.now && got.now.late) notes.push({ text: 'It’s late. Last trains may have gone, so check the station boards.' });
  return { options: got.options, notes, usual, rushOnly: got.rushOnly, night: !!(got.now && got.now.night) };
}

/* TfL's own planner. It knows today's closures and real train times. */
const PREFIX = { dlr: '940GZZDL', tram: '940GZZCR', 'london-cable-car': '940GZZAL' };
const RAIL = ['elizabeth', 'thameslink', 'liberty', 'lioness', 'mildmay', 'suffragette', 'weaver', 'windrush'];
function stopId(station, line) {
  const all = net.data.ids[station];
  const want = RAIL.includes(line) ? '910' : PREFIX[line] || '940GZZLU';
  return all.find(i => i.startsWith(want + (want === '910' ? 'G' : ''))) || all.find(i => i.startsWith(want)) || all[0];
}
const londonNow = () => londonClock(new Date());
function londonClock(date) {
  const p = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(date).forEach(x => { p[x.type] = x.value; });
  return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
}
const tidy = n => (n || '').replace(/ (Underground|Rail|DLR|Tram) (Station|Stop)$| Station$/, '');
/* the road a bus takes, with a point about every 50 metres */
function thin(text) {
  try {
    const out = [], all = JSON.parse(text);
    all.forEach((p, i) => { const q = out[out.length - 1]; if (!q || i === all.length - 1 || metres(q[0], q[1], p[0], p[1]) > 50) out.push([+p[0].toFixed(5), +p[1].toFixed(5)]); });
    return out.length > 1 ? out : null;
  } catch { return null; }
}
function fromTfl(j, now, from, to) {
  const steps = [];
  // TfL has several ids and names for big stations, so try the name as well
  const where = (p, fallback) => {
    if (net.byId.has(p.naptanId)) return net.byId.get(p.naptanId);
    if (p.bus && !/station/i.test(p.commonName || '')) return fallback;
    const n = norm(tidy(p.commonName)).replace(/^london (?!bridge|city|fields)/, '');
    const i = /^(kings cross|st pancras)/.test(n) ? stations.findIndex(s => s.key.startsWith('kings cross')) : stations.findIndex(s => s.key === n);
    return i >= 0 ? i : fallback;
  };
  let at = from;
  const stand = p => ({ id: p.naptanId, name: (p.commonName || '').replace(/\s+/g, ' '), letter: (p.stopLetter || '').replace(/^->.*/, ''), lat: p.lat, lon: p.lon });
  for (const l of j.legs) {
    const byBus = /bus/.test(l.mode.id);
    if (byBus) l.arrivalPoint.bus = l.departurePoint.bus = true;
    const dest = where(l.arrivalPoint, tidy((l.arrivalPoint.commonName || '').replace(/\s+/g, ' ')));
    const mins = (Date.parse(l.arrivalTime + 'Z') - Date.parse(l.departureTime + 'Z')) / 60000;
    if (l.mode.id === 'walking') {
      // a walk inside one station is just part of changing trains
      if (dest !== at) steps.push({ walk: true, from: at, to: dest, mins, stations: [at, dest] });
      at = dest;
      continue;
    }
    const start = where(l.departurePoint, byBus ? tidy(stand(l.departurePoint).name) : at), opt = (l.routeOptions || [])[0] || {};
    const id = l.mode.id === 'bus' && (opt.lineIdentifier || opt.name) ? 'bus-' + (opt.lineIdentifier ? opt.lineIdentifier.id : opt.name.toLowerCase()) : l.mode.id === 'replacement-bus' ? 'replacement-bus' + (/^Replacement Bus (\S+)$/i.test(opt.name || '') ? '-' + opt.name.split(' ')[2].toLowerCase() : '') : !opt.lineIdentifier ? l.mode.id : opt.lineIdentifier.id;
    const stops = l.path.stopPoints;
    const passed = [start, ...stops.slice(0, -1).map(s => net.byId.get(s.id)), dest].filter(x => typeof x === 'number');
    const n = Math.max(1, stops.length);
    steps.push({ from: start, to: dest, lines: [id], heads: opt.directions && opt.directions[0] ? [tidy(opt.directions[0])] : [],
      mins, stops: n, least: n, most: n, stations: passed.filter((x, i) => x !== passed[i - 1]), leaves: l.departureTime.slice(11, 16), arrives: l.arrivalTime.slice(11, 16), get: stand(l.departurePoint), off: stand(l.arrivalPoint), calls: !byBus, path: byBus ? thin(l.path.lineString) : null });
    at = dest;
  }
  const trains = steps.filter(s => !s.walk);
  if (steps.length) steps[steps.length - 1].to = to;
  steps.forEach(s => { if (s.walk) s.stations = [s.from, s.to]; });
  const begin = Date.parse(j.startDateTime + 'Z'), end = Date.parse(j.arrivalDateTime + 'Z');
  // to get there by a set time, the best trip is the one that leaves last
  return { live: true, fare: fareOf(j.fare), mins: Math.max(j.duration, Math.round((later && later.arrive ? now - begin : end - now) / 60000)), length: j.duration, leaves: j.startDateTime.slice(11, 16), arrives: j.arrivalDateTime.slice(11, 16),
    begin, stops: trains.reduce((t, s) => t + s.stops, 0), changes: Math.max(0, trains.length - 1), steps, trains: trains.length,
    key: steps.map(s => (s.walk ? 'w' : s.lines[0]) + nameOf(s.from) + '-' + nameOf(s.to)).join('|') };
}
/* leave out journeys through a closed stretch, unless TfL has nothing else */
const avoidShut = (news, list) => { const good = list.filter(j => !crosses(news, j)); return good.length ? good : list; };
async function planLive(from, to, offline) {
  const guide = offline.options.length ? offline.options[0].journey : null;
  const trains = guide ? guide.steps.filter(s => !s.walk) : [];
  const first = guide && guide.steps[0].from === from && !guide.steps[0].walk ? guide.steps[0].lines[0] : null;
  const last = trains.length && trains[trains.length - 1].to === to ? trains[trains.length - 1].lines[0] : null;
  const ask = (a, b, extra, how) => tfl(`Journey/JourneyResults/${stopId(from, a)}/to/${stopId(to, b)}?mode=tube,dlr,overground,elizabeth-line,tram,cable-car,walking${extra}&journeyPreference=${how}${tripAsk()}`)
    .catch(e => { if (e.message === '404') return { journeys: [] }; throw e; });   // 404 is TfL's way of saying there is no way there
  const rail = offline.options.some(o => o.journey.steps.some(s => !s.walk && s.lines[0] === 'thameslink'));
  const only = i => net.data.P.filter(p => p[3].includes(i)).every(p => net.data.lines[p[0]] === 'thameslink');
  const must = only(from) || only(to);
  const answers = await Promise.all([
    must ? null : ask(first, last, '', 'leasttime'),
    must ? null : ask(first, last, '', 'leastinterchange').catch(() => null),
    rail || must ? ask(first, last, ',national-rail', 'leasttime').catch(e => { if (must) throw e; return null; }) : null,
    must ? null : ask(first, last, '', 'leastwalking').catch(() => null)
  ]);
  const now = tripNow(), news = lineNews();
  const sort = (list, any) => {
    const best = new Map();
    list.forEach((a, i) => (a && a.journeys || []).forEach(raw => {
      const j = fromTfl(raw, now, from, to);
      if (!j.trains) return;
      if (i === 2 && !any && !j.steps.every(s => s.walk || LINE_NAMES[s.lines[0]])) return;
      const old = best.get(j.key);
      if (!old || j.mins < old.mins) best.set(j.key, j);
    }));
    return avoidShut(news, [...best.values()].filter(j => !news.shut.some(id => usesOnly(j, id))));
  };
  let open = sort(answers, must), wide = false;
  if (!open.length) {
    open = sort([await ask(first, last, ',national-rail,bus,replacement-bus', 'leasttime').catch(() => null)], true);
    wide = open.length > 0;
  }
  if (!open.length) return null;
  const options = lessWalking(Router.choose(open), open), notes = [], top = options[0].journey;
  if (wide) notes.push({ strong: true, text: 'The usual trains can’t get you there ' + (farAhead() ? 'then' : 'right now') + ', probably because of a closure. TfL suggests this instead.' });
  const usual = offline.usual.options[0];
  if (usual && !wide) {
    const gone = news.shut.filter(id => usesOnly(usual.journey, id) && !usesOnly(top, id)).map(id => `${lineName(id)} closed.`).concat(crosses(news, top) ? [] : whyNot(news, usual.journey));
    if (gone.length) notes.push({ strong: true, text: `${gone.join(' ')} Go ${viaText(top)}.` });
  }
  if (top.begin - now > 45 * 60000) {
    const day = Math.floor(top.begin / 864e5) - Math.floor(now / 864e5);
    notes.push({ text: `The next trains leave at ${top.leaves}${day ? ' ' + dayText(top.begin) : ''}.` });
  }
  // TfL's planner sometimes misses a quicker way that means a short walk between stations
  const own = offline.options[0] && offline.options[0].journey;
  if (own && !later && !offline.night && !offline.rushOnly && top.begin - now < 45 * 60000 && own.mins <= top.mins - 8
    && !own.steps.some(s => !s.walk && s.lines.some(l => l === 'thameslink' || news.other[l]))) options.push({ journey: own, badges: ['May be quicker, but not checked live'] });
  return { options, notes, live: true };
}

async function planRoute() {
  const { from, to: last } = ends, no = ++planNo;
  let to = last;
  ends.leg = null;
  if (!from || !to) { trip = null; $('trip').hidden = true; drawTrace(); return; }
  if (from === to) {
    trip = null; drawTrace(); $('trip').hidden = true;
    return toast('That’s the same station twice', 3000);
  }
  try { await loadNet(); await mapReady.promise; } catch { return toast('The route finder could not load. Close and reopen the app.', 5000); }
  if (no !== planNo) return;
  if (later && later.at < londonNow() - 60000) later = null;
  if (from !== to) {
    const leg = await splitTrip();
    if (no !== planNo) return;
    ends.leg = leg;
    if (leg && (leg.whole || leg.there)) return planFar();
    if (leg) to = leg.stop;
  }
  const way = stepFree && !ride ? 'all' : rideNow();
  if (stepFree || way !== 'train' || !isStation(from) || !isStation(to)) return planAny(no, way);
  const a = stations.indexOf(from), b = stations.indexOf(to);
  if (lineNews().closed.has(a) || lineNews().closed.has(b)) return planAny(no, 'all');
  let offline = planOffline(a, b);
  const walk = net.walks[a].find(w => w[0] === b);
  const put = (result, source) => {
    trip = { ...result, source, walk: walk && walk[1], pick: 0 };
    drawTrip();
  };
  const typical = (result, why) => {
    const news = lineNews();
    const said = !news.at ? 'There’s no saved line news to check for closures.' : news.old ? `The saved line news is from ${clockText(news.at)}, too old to use.` : `Closures checked against line news from ${clockText(news.at)}.`;
    put({ ...result, notes: [...result.notes, { text: 'Times are typical, not live. ' + said }] }, why);
  };
  if (navigator.onLine === false) { typical(offline, 'No signal'); return fitTrip(); }
  put(offline, 'Checking TfL for live times…');
  fitTrip();
  try {
    await fetchNews().catch(() => null);
    if (no !== planNo) return;
    if (lineNews().closed.has(a) || lineNews().closed.has(b)) return planAny(no, 'all');
    offline = planOffline(a, b);
    const live = await planLive(a, b, offline);
    if (no !== planNo) return;
    // the last train has gone, so see what buses and taxis can do
    if (!ride && (live ? live.options[0].journey.begin - tripNow() > 40 * 60000 || crosses(lineNews(), live.options[0].journey) : lineNews().shut.length || offline.night)) return planAny(no, 'all');
    if (live && crosses(lineNews(), live.options[0].journey)) live.notes.unshift({ strong: true, text: stillGoes(live.options[0].journey) });
    if (live) { put(live, sourceText()); fitTrip(); return addReplacement(no); }
    typical({ ...offline, notes: [...offline.notes, { strong: true, text: 'TfL can’t find a way there ' + (farAhead() ? 'then' : 'right now') + '. This is the usual route, so check before you set off.' }] }, 'No live times right now');
    fitTrip();
  } catch {
    if (no === planNo) typical(offline, 'Couldn’t reach TfL');
  }
}

/* ---------- showing it ---------- */
function drawTrip() {
  $('trip').hidden = false;
  $('tripsource').textContent = trip.source;
  drawRide();
  const body = $('tripbody'), news = lineNews(), out = ends.leg ? [handOver()] : [];
  if (!ends.leg || !(ends.leg.whole || ends.leg.there)) out.push(tripChoices());
  $('trip').classList.toggle('whole', !!ends.leg && !!(ends.leg.whole || ends.leg.there));
  if (ends.leg && trip.options.length) out.push(el('h3', 'part', `First, get to ${ends.leg.name}`));
  for (const n of trip.notes) out.push(el('p', n.strong ? 'warn strong' : 'warn', n.text));
  if (trip.walk) out.push(el('p', 'warn', `Or just walk: about ${howLong(trip.walk)}.`));
  if (!trip.options.length && !trip.quiet) out.push(el('p', 'warn strong', 'No route found between these stations.'));
  trip.options.forEach((o, i) => {
    const j = o.journey, on = i === trip.pick, box = el('div', on ? 'option on' : 'option');
    const head = el('button', 'optionhead');
    head.type = 'button';
    head.setAttribute('aria-expanded', String(on));
    head.append(el('small', '', o.badges.length === 3 && o.badges[0] === 'Fastest' ? 'Best route: fastest, fewest changes and fewest stops' : o.badges.join(' and ').replace(/and ([FL])/g, (_, c) => 'and ' + c.toLowerCase())));
    // when there's a time to be there by, the best one is the one that lets you leave last
    if (later && later.arrive) head.firstChild.textContent = head.firstChild.textContent.replace(/^Fastest/, 'Leave latest').replace('fastest', 'leave latest');
    head.append(el('b', '', j.live ? `${howLong(j.length)}` : `About ${howLong(j.mins)}`));
    head.append(el('span', '', `${changesText(j.changes)}, ${count(j.stops, 'stop')}${walkMins(j) > 1 ? `, ${howLong(walkMins(j))} walking` : ''}` + (j.live ? `. Leave ${j.leaves}, arrive ${j.arrives}` : '')));
    if (j.fare) head.append(el('span', 'fare', fareText(j)));
    const strip = el('div', 'strip');
    j.steps.forEach(s => { const c = el('i', s.walk ? 'foot' : s.taxi ? 'cab' : offMap(s) ? 'rail' : ''); if (!s.walk && !s.taxi && !offMap(s)) c.style.background = lineColour(s.lines[0]); c.style.flexGrow = Math.max(3, s.mins); strip.append(c); });
    head.append(strip);
    if (!on) head.append(el('em', '', 'Tap to see this route'));
    head.addEventListener('click', () => { trip.pick = i; drawTrip(); fitTrip(); });
    box.append(head);
    if (on && j.live) { const b = el('button', 'wide main', 'Guide me, one step at a time'); b.type = 'button'; b.addEventListener('click', () => startGuide(j)); box.append(b); }
    if (on) box.append(stepList(j, news));
    out.push(box);
  });
  if (trip.options.some(o => o.journey.fare)) out.push(el('p', 'warn', 'Prices are for one adult paying by card, phone or Oyster.'));
  if (trip.options.some(o => o.journey.steps.some(s => !s.walk && s.lines[0] === 'thameslink'))) out.push(el('p', 'warn', 'Thameslink isn’t run by TfL, so Live updates doesn’t cover it.'));
  if (trip.stopsButton) { const b = el('button', 'wide', 'Bus stops near the start'); b.type = 'button'; b.addEventListener('click', () => { const p = spot(ends.from); openStops(p.lat, p.lon, ends.from.here ? 'Bus stops near you' : `Bus stops near ${ends.from.name}`); }); out.push(b); }
  const top = body.scrollTop;
  body.replaceChildren(...out);
  body.scrollTop = top;
  drawTrace();
}
function stepList(j, news) {
  const ol = el('ol', 'steps');
  j.steps.forEach((s, i) => {
    const li = el('li'), bar = el('i', s.walk ? 'foot' : s.taxi ? 'cab' : offMap(s) ? 'rail' : ''), prev = j.steps[i - 1];
    if (!s.walk && !s.taxi && !offMap(s)) bar.style.background = lineColour(s.lines[0]);
    const text = el('div');
    text.append(el('b', '', nameOf(s.from)));
    if (s.walk) text.append(el('span', '', `Walk to ${nameOf(s.to)}, about ${howLong(s.mins)}`));
    else if (s.taxi) text.append(el('span', '', `Taxi or Uber to ${nameOf(s.to)}, ${miles(s.km)}, roughly ${howLong(s.mins)}`), uberLink(s));
    else {
      if (prev && !prev.walk) text.append(el('small', '', 'Change here' + (s.change ? `, about ${howLong(s.change)}` : '')));
      if (/bus/.test(s.lines[0]) && s.get && s.get.letter) text.append(el('span', 'at', `Get on at Stop ${s.get.letter}`));
      const heads = s.heads.map(nameOf);
      const towards = !heads.length ? '' : ' towards ' + (heads.length > 3 ? heads.slice(0, 2).join(', ') + ' or others' : heads.length > 1 ? heads.slice(0, -1).join(', ') + ' or ' + heads[heads.length - 1] : heads[0]);
      text.append(el('span', '', lineList(s.lines) + towards));
      const stops = s.least !== s.most ? `${s.least} ${s.most - s.least === 1 ? 'or' : 'to'} ${s.most} stops` : count(s.stops, 'stop');
      text.append(el('span', '', `${s.leaves ? s.leaves + ', ' : ''}${stops}, ${j.live ? '' : 'about '}${howLong(s.mins)}`));
      if (!LINE_NAMES[s.lines[0]] && !/bus/.test(s.lines[0])) text.append(el('small', '', 'This train isn’t on the Tube map'));
      if (s.perHour && s.perHour <= 4) text.append(el('small', '', `Trains about every ${Math.round(60 / s.perHour)} min`));
      if (stepFree && lifts) for (const x of [s.from, s.to]) if (lifts.by.has(x)) text.append(el('small', 'bad', `Lift problem at ${nameOf(x)}`));
      if (news.exits.has(s.from)) text.append(el('small', 'bad', news.exits.get(s.from)));
      for (const id of s.lines) if (news.other[id]) {
        const all = news.bad[id] || [], mine = problems(news, id, s), sure = s.calls ? (s.stations || []).length === s.stops + 1 : true;
        if (!all.length) text.append(el('small', 'bad', `${lineName(id)}: ${news.other[id].replace(/ · /g, ', ')}`));
        else if (mine.length) for (const t of new Set(mine.map(b => `${lineName(id)}: ${b.what.toLowerCase()} ${b.at.size < 2 ? '' : whereabouts(b) + ', on your way'}`.trim()))) text.append(el('small', 'bad', t));
        else if (!sure) text.append(el('small', 'bad', `${lineName(id)}: ${news.other[id].replace(/ · /g, ', ')} ${whereabouts(all[0])}`));
        else text.append(el('small', '', `${lineName(id)}: ${[...new Set(all.map(b => b.what.toLowerCase()))].join(' and ')} elsewhere. Doesn’t affect you`));
      }
    }
    li.append(bar, text);
    ol.append(li);
  });
  const last = el('li', 'end'), name = el('div');
  name.append(el('b', '', nameOf(j.steps[j.steps.length - 1].to)));
  last.append(el('i', 'none'), name);
  ol.append(last);
  return ol;
}
function fold(shut) {
  $('trip').classList.toggle('fold', shut);
  $('tripfold').textContent = shut ? 'Show steps' : 'Show map';
  $('tripfold').setAttribute('aria-expanded', String(!shut));
}
$('tripfold').addEventListener('click', () => { fold(!$('trip').classList.contains('fold')); fitTrip(); });
$('triprefresh').addEventListener('click', planRoute);

/* ---------- lighting it up on the map ---------- */
/* Everything is faded except the lines and station names on the route. */
function stretch(line, a, b) {
  const P = net.data.paths, l = net.data.lines.indexOf(line);
  const flat = P[`${l}>${Math.min(a, b)}>${Math.max(a, b)}`];
  if (!flat) return null;
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  return a < b ? pts : pts.reverse();
}
const middle = i => { const s = stations[i]; return s.marks[0] || [s.box[0] + s.box[2] / 2, s.box[1] + s.box[3] / 2]; };
/* trains that aren't on the Tube map, such as Great Western Railway */
const offMap = s => !s.walk && !s.taxi && !/bus/.test(s.lines[0]) && !LINE_NAMES[s.lines[0]];
/* Those trains often run beside a line that is on the map, so follow it when it goes the same way. */
const BESIDE = ['elizabeth', 'thameslink', 'liberty', 'lioness', 'mildmay', 'suffragette', 'weaver', 'windrush', 'district', 'metropolitan'];
function alongside(a, b) {
  let best = null;
  for (const [l, , , list] of net.data.P) {
    const line = net.data.lines[l], x = list.indexOf(a), y = list.indexOf(b, x + 1);
    if (!BESIDE.includes(line) || x < 0 || y < 0 || (best && best.n <= y - x)) continue;
    const bits = [];
    for (let k = x + 1; k <= y; k++) bits.push(stretch(line, list[k - 1], list[k]));
    if (bits.every(p => p && p.length)) best = { n: y - x, pts: bits.flat() };
  }
  if (!best) return null;
  const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), z = best.pts;
  let long = 0;
  for (let i = 1; i < z.length; i++) long += far(z[i - 1], z[i]);
  return long < 1.7 * far(z[0], z[z.length - 1]) ? z : null;
}
/* irons out small wobbles, which show up badly in stripes */
function smooth(pts, slack = 45) {
  if (pts.length < 3) return pts;
  const a = pts[0], z = pts[pts.length - 1], dx = z[0] - a[0], dy = z[1] - a[1], len = Math.hypot(dx, dy) || 1;
  let far = 0, at = 0;
  pts.forEach((p, i) => { const d = Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / len; if (d > far) { far = d; at = i; } });
  return far <= slack ? [a, z] : smooth(pts.slice(0, at + 1), slack).slice(0, -1).concat(smooth(pts.slice(at), slack));
}
function trace(j) {
  const parts = [], names = new Set();
  for (const [n, s] of j.steps.entries()) {
    const st = (s.stations || []).filter(x => typeof x === 'number');
    st.forEach(x => names.add(x));
    if (st.length < 2) continue;
    if (s.taxi || (!s.walk && /bus/.test(s.lines[0]))) continue;   // the Tube map can't show streets
    if (s.walk) { parts.push({ step: n, kind: 'walk', straight: true, pts: [middle(st[0]), middle(st[st.length - 1])], from: st[0], to: st[st.length - 1] }); continue; }
    if (offMap(s)) {
      const legs = st.slice(1).map((x, i) => alongside(st[i], x)), whole = legs.every(Boolean);
      parts.push({ step: n, kind: 'rail', straight: !whole, pts: whole ? smooth(legs.flat()) : [middle(st[0]), middle(st[st.length - 1])], from: st[0], to: st[st.length - 1], label: whole ? '' : lineName(s.lines[0]) });
      continue;
    }
    const pts = [];
    for (let i = 1; i < st.length; i++) {
      let got = null;
      for (const l of s.lines) if ((got = stretch(l, st[i - 1], st[i]))) break;
      if (!got) {
        // a fast train that skips stations: follow the line through the ones in between
        let run = null;
        for (const [l, , , list] of net.data.P) if (s.lines.includes(net.data.lines[l])) {
          const x = list.indexOf(st[i - 1]), y = list.indexOf(st[i], x + 1);
          if (x >= 0 && y > x && (!run || y - x < run.length - 1)) run = list.slice(x, y + 1).concat([l]);
        }
        if (run) { const l = net.data.lines[run.pop()]; got = []; for (let k = 1; k < run.length; k++) got.push(...(stretch(l, run[k - 1], run[k]) || [])); }
      }
      pts.push(...(got && got.length ? got : [middle(st[i - 1]), middle(st[i])]));
    }
    parts.push({ step: n, pts, from: st[0], to: st[st.length - 1], colour: COLOURS[s.lines[0]] || '#d3869b' });
  }
  // join up any part of the trip that isn't drawn on the map: stripes for trains, dots for walks, nothing for buses
  const first = j.steps[0].from, last = j.steps[j.steps.length - 1].to;
  const gap = (a, b, x, y) => {
    const on = j.steps.slice(x, y), rides = on.filter(s => !s.walk), kind = !rides.length ? 'walk' : rides.every(offMap) ? 'rail' : 'bus';
    const via = [...new Set(rides.slice(1).map(s => nameOf(s.from)))];
    return { step: x, kind, straight: true, pts: [middle(a), middle(b)], from: a, to: b, label: kind !== 'rail' ? '' : via.length ? 'Train via ' + via.join(' and ') : lineName(rides[0].lines[0]) };
  };
  if (parts.length) {
    if (typeof first === 'number' && parts[0].from !== first) parts.unshift(gap(first, parts[0].from, 0, parts[0].step));
    for (let i = parts.length - 1; i > 0; i--) if (parts[i - 1].to !== parts[i].from) parts.splice(i, 0, gap(parts[i - 1].to, parts[i].from, parts[i - 1].step + 1, parts[i].step));
    const z = parts[parts.length - 1];
    if (typeof last === 'number' && z.to !== last) parts.push(gap(z.to, last, z.step + 1, j.steps.length));
  } else if (typeof first === 'number' && typeof last === 'number') parts.push(gap(first, last, 0, j.steps.length));
  // straight links start and finish where the drawn lines do
  parts.forEach((p, i) => { if (p.straight) { const a = parts[i - 1], b = parts[i + 1]; if (a) p.pts[0] = a.pts[a.pts.length - 1]; if (b) p.pts[1] = b.pts[0]; } });
  return { parts, names: [...names] };
}
let lit = null;
function drawTrace() {
  const o = trip && !$('planner').hidden && trip.options[trip.pick];
  if (!o) lit = null; else if (!lit || lit.journey !== o.journey) { lit = { journey: o.journey, ...trace(o.journey) }; if (lit.parts.every(p => p.kind === 'walk' || p.kind === 'bus')) lit = null; }
  paint();
}
function paint() {
  const cv = $('trace');
  cv.hidden = !lit;
  if (!lit || !viewer || !viewer.viewport) return;
  const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const c = cv.getContext('2d'), P = OpenSeadragon.Point, vp = viewer.viewport;
  const o = vp.pixelFromPoint(new P(0, 0), true), e = vp.pixelFromPoint(new P(1, 0), true), k = (e.x - o.x) / meta.width;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, w, h);
  c.fillStyle = 'rgba(255,255,255,.8)';
  c.fillRect(0, 0, w, h);
  c.setTransform(dpr * k, 0, 0, dpr * k, dpr * o.x, dpr * o.y);
  c.lineCap = c.lineJoin = 'round';
  const line = pts => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); };
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = c.strokeStyle = '#000';
  c.lineWidth = Math.max(118, 11 / k);
  for (const p of lit.parts) if (p.kind !== 'bus') { line(p.pts); c.stroke(); }
  for (const i of lit.names) { const [x, y, bw, bh] = stations[i].box; c.fillRect(x - 24, y - 24, bw + 48, bh + 48); }
  c.globalCompositeOperation = 'source-over';
  // zoomed out, the real lines are too thin to see, so draw them bolder
  if (42 * k < 5) for (const p of lit.parts) if (!p.kind) {
    line(p.pts); c.lineWidth = 9 / k; c.strokeStyle = '#fff'; c.stroke();
    line(p.pts); c.lineWidth = 5.5 / k; c.strokeStyle = p.colour; c.stroke();
  }
  // railway stripes: a black edge, white inside, then black blocks
  for (const p of lit.parts) if (p.kind === 'rail') {
    const wide = Math.max(54, 8 / k), block = Math.max(100, 11 / k);
    line(p.pts); c.lineWidth = wide + Math.max(24, 4 / k); c.strokeStyle = '#fff'; c.stroke();
    line(p.pts); c.lineWidth = wide; c.strokeStyle = '#14171c'; c.stroke();
    c.lineCap = 'butt';
    line(p.pts); c.lineWidth = wide * .6; c.strokeStyle = '#fff'; c.setLineDash([block, block]); c.stroke(); c.setLineDash([]);
    c.lineCap = 'round';
  }
  for (const p of lit.parts) if (p.kind === 'walk') { c.strokeStyle = '#14171c'; c.lineWidth = Math.max(20, 3 / k); c.setLineDash([0, Math.max(44, 7 / k)]); line(p.pts); c.stroke(); c.setLineDash([]); }
  // the walk between platforms inside a big station
  lit.parts.slice(1).forEach((p, i) => { const q = lit.parts[i].pts; c.strokeStyle = '#14171c'; c.lineWidth = Math.max(20, 3 / k); line([q[q.length - 1], p.pts[0]]); c.stroke(); });
  const ring = (p, r, colour) => { c.beginPath(); c.arc(p[0], p[1], Math.max(r, 7 / k), 0, 7); if (r * k < 7) { c.fillStyle = '#fff'; c.fill(); }; c.lineWidth = Math.max(26, 6 / k); c.strokeStyle = '#fff'; c.stroke(); c.lineWidth = Math.max(16, 3.5 / k); c.strokeStyle = colour; c.stroke(); };
  lit.parts.slice(1).forEach(p => ring(p.pts[0], 62, '#14171c'));
  if (lit.parts.length) { ring(lit.parts[0].pts[0], 74, '#e0007a'); const z = lit.parts[lit.parts.length - 1].pts; ring(z[z.length - 1], 74, '#e0007a'); }
  if (lit.parts.some(p => p.label)) labels(c, dpr, o, k);
}
/* Names the trains that aren't on the Tube map, wherever their line can be seen. */
function labels(c, dpr, o, k) {
  const area = clearArea(), done = [];
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.font = '600 13px -apple-system, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const p of lit.parts) if (p.label) {
    const [a, b] = p.pts.map(q => [o.x + q[0] * k, o.y + q[1] * k]), half = c.measureText(p.label).width / 2 + 9, seen = [];
    for (let i = 0; i <= 60; i++) {
      const x = a[0] + (b[0] - a[0]) * i / 60, y = a[1] + (b[1] - a[1]) * i / 60;
      if (x > area.x && x < area.x + area.w && y > area.y + 18 && y < area.y + area.h - 18) seen.push([x, y]);
    }
    if (!seen.length || half * 2 > area.w - 8) continue;
    let [x, y] = seen[seen.length >> 1];
    const long = Math.hypot(seen[seen.length - 1][0] - seen[0][0], seen[seen.length - 1][1] - seen[0][1]);
    if (long < half * 2 + 50) y += y - 30 > area.y + 14 ? -30 : 30;   // too short to sit on, so go beside it
    x = Math.min(area.x + area.w - half - 4, Math.max(area.x + half + 4, x));
    while (done.some(d => Math.abs(d[0] - x) < d[2] + half && Math.abs(d[1] - y) < 28)) y += 28;
    if (y > area.y + area.h - 14) continue;
    done.push([x, y, half]);
    c.beginPath(); c.rect(x - half, y - 12, half * 2, 24);
    c.fillStyle = '#fff'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#14171c'; c.lineJoin = 'round'; c.stroke();
    c.fillStyle = '#14171c'; c.fillText(p.label, x, y + .5);
  }
}
/* the part of the screen the panels don't cover */
function clearArea() {
  const top = $('route').getBoundingClientRect(), low = $('trip').getBoundingClientRect(), side = getComputedStyle($('planner')).getPropertyValue('--side').trim() === '1';
  return side ? { x: top.right, y: 0, w: innerWidth - top.right, h: innerHeight } : { x: 0, y: top.bottom, w: innerWidth, h: Math.max(80, low.top - top.bottom) };
}
/* Move the map so the whole route sits in the gap between the panels. */
function fitTrip() {
  if (!lit || !lit.parts.length) return;
  let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
  const grow = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const p of lit.parts) for (const q of p.pts) grow(q[0], q[1]);
  for (const i of [lit.parts[0].from, lit.parts[lit.parts.length - 1].to]) if (typeof i === 'number') { const b = stations[i].box; grow(b[0], b[1]); grow(b[0] + b[2], b[1] + b[3]); }
  const area = clearArea();
  const pad = 26, aw = Math.max(60, area.w - 2 * pad), ah = Math.max(60, area.h - 2 * pad);
  const unit = Math.max((x1 - x0) / aw, (y1 - y0) / ah, meta.stationView / innerWidth);   // map pixels for each screen pixel
  const cx = (x0 + x1) / 2 - (area.x + area.w / 2 - innerWidth / 2) * unit, cy = (y0 + y1) / 2 - (area.y + area.h / 2 - innerHeight / 2) * unit;
  viewer.viewport.zoomTo(meta.width / (unit * innerWidth));
  viewer.viewport.panTo(new OpenSeadragon.Point(cx / meta.width, cy / meta.width));
}
mapReady.promise.then(() => {
  viewer.addHandler('update-viewport', paint);
  viewer.addHandler('resize', () => { if (lit) setTimeout(fitTrip, 60); });
});

/* ---------- choosing From and To ---------- */
const box = which => $(which === 'from' ? 'rfrom' : 'rto');
let list = [], listNo = 0, onRow = -1, typing = null;
function hint() {
  $('rhint').hidden = !!(ends.from && ends.to) || !$('rresults').hidden;
  $('rhint').textContent = aim === 'to' && ends.from ? 'Where to? Type a station, postcode or street, or tap the map' : 'Type a station, postcode or street, or tap the map';
}
function setEnd(which, s, stay) {
  ends[which] = s;
  typing = null;
  box(which).value = s ? s.name : '';
  const other = which === 'from' ? 'to' : 'from';
  aim = ends[other] ? (s ? null : which) : other;
  closeList();
  if (!stay) planRoute();
  hint();
}
function closeList() {
  $('rresults').hidden = true;
  $('rfrom').blur(); $('rto').blur();
  for (const w of ['from', 'to']) { box(w).setAttribute('aria-expanded', 'false'); box(w).removeAttribute('aria-activedescendant'); }
}
function drawList(which) {
  const text = box(which).value;
  list = find(text).slice(0, 30).map(s => ({ s, text: s.name }));
  if (!norm(text)) list = (which === 'from' ? [{ here: true, text: 'Where I am now' }] : []).concat(readPlaces().map(p => ({ p: savedPlace(p), text: p.name, note: p.station || p.label })),
    which === 'to' ? [{ add: true, text: readPlaces().length ? 'Save another place' : 'Save home or another place' }] : []);
  showList(which);
  const no = ++listNo;
  // postcodes, towns and streets take a moment longer to look up
  if (norm(text).length > 1) findPlaces(text).then(got => {
    if (no !== listNo || typing !== which) return;
    const at = onRow;
    const spots = got.more.map(p => ({ p, text: p.name, note: p.note }));
    list = got.first ? spots.concat(list.slice(0, 6)) : list.slice(0, 6).concat(spots);
    showList(which, got.say);
    if (at > 0 && at < list.length) { onRow = at; markRow(which); }
  }).catch(() => {});
}
function showList(which, say) {
  const text = box(which).value;
  onRow = list.length ? 0 : -1;
  const rows = list.map((r, i) => {
    const li = el('li', '', r.text);
    if (r.note) li.append(el('small', '', r.note));
    li.id = 'rr' + i; li.setAttribute('role', 'option');
    // act before the box loses focus
    li.addEventListener('click', () => choose(which, r));
    return li;
  });
  $('rresults').replaceChildren(...(rows.length ? rows : [el('li', 'none', say || 'Nothing with that name')]));
  if (rows.length && say) $('rresults').append(el('li', 'none', say));
  $('rresults').hidden = !rows.length && !norm(text);
  $('rresults').scrollTop = 0;
  box(which).setAttribute('aria-expanded', String(!$('rresults').hidden));
  markRow(which);
  hint();
}
function markRow(which) {
  [...$('rresults').children].forEach((li, i) => { li.classList.toggle('on', i === onRow && !li.classList.contains('none')); if (list.length) li.setAttribute('aria-selected', String(i === onRow)); });
  if (onRow >= 0) { box(which).setAttribute('aria-activedescendant', 'rr' + onRow); $('rr' + onRow).scrollIntoView({ block: 'nearest' }); }
}
function choose(which, r) {
  typing = null;
  if (r.here) { closeList(); hint(); fromHere(); }
  else if (r.add) { closeList(); openPlaces(readPlaces().length ? '' : 'Home', p => setEnd(which, p)); }
  else setEnd(which, r.s || r.p);
}
const hereNow = () => ({ name: 'Where you are', here: true, lat: lastFix.lat, lon: lastFix.lon });
function fromHere() { locate(() => { if (!$('planner').hidden) setEnd('from', hereNow()); }); }
for (const which of ['from', 'to']) {
  const q = box(which);
  q.addEventListener('focus', () => { aim = which; cancelLocate(); q.select(); if (!ends[which] || q.value !== ends[which].name) drawList(which); else { $('rresults').hidden = true; hint(); } });
  q.addEventListener('input', () => { typing = which; drawList(which); });
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); if (typing === which && list[onRow]) choose(which, list[onRow]); else q.blur(); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && list.length) { e.preventDefault(); onRow = (onRow + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length; markRow(which); }
  });
  // closing the keyboard with the tick picks the station if there is only one it could be
  q.addEventListener('blur', () => setTimeout(() => {
    if ($('planner').hidden || document.activeElement === q || typing !== which) return;
    const all = find(q.value), exact = all.find(s => s.key === norm(q.value));
    if (exact || all.length === 1) setEnd(which, exact || all[0]);
    else if (!norm(q.value) && ends[which]) setEnd(which, null);
  }, 300));
}
$('rhere').addEventListener('click', () => { typing = null; closeList(); hint(); fromHere(); });
$('rswap').addEventListener('click', () => {
  typing = null;
  const { from, to } = ends;
  setEnd('from', to, true); setEnd('to', from, true);
  aim = !ends.from ? 'from' : !ends.to ? 'to' : null;
  hint(); planRoute();
});

/* a tap on the map while planning fills in whichever box is next */
function routeTap(s) {
  typing = null;
  if (!aim) return toast('To change a station, tap the From or To box first', 3000);
  setEnd(aim, s);
}
function openRoute(from, to) {
  closeResults(); typed = false; hideCard(); cancelLocate();
  clearTimeout(pulseTimer);
  if (pulse) { viewer.removeOverlay(pulse); pulse = null; }
  $('planner').hidden = false;
  document.body.classList.add('routing');
  fold(false);
  ride = null;
  loadNet().catch(() => {});
  if (from !== undefined || to !== undefined) { setEnd('from', from || null, true); setEnd('to', to || null, true); }
  if (!ends.from && lastFix && Date.now() - lastFix.at < 300000) {
    setEnd('from', hereNow(), true);
  }
  aim = !ends.from ? 'from' : !ends.to ? 'to' : null;
  hint();
  planRoute();
}
function closeRoute() {
  later = null; closeWhen();
  planNo++;
  typing = null; listNo++; cancelLocate(); closeList();
  $('planner').hidden = true;
  document.body.classList.remove('routing');
  drawTrace();
  $('routeopen').focus({ preventScroll: true });
}
$('routeopen').addEventListener('click', () => openRoute());
$('rclose').addEventListener('click', closeRoute);
$('cardroute').addEventListener('click', () => target.start ? openRoute(target.s, null) : openRoute(null, target.s));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('planner').hidden && $('places').hidden && $('stops').hidden && $('guide').hidden && $('compass').hidden) { if (!$('when').hidden) closeWhen(); else closeRoute(); } });
