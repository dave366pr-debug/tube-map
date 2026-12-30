'use strict';
/* ---------- leaving later, step-free, fares, live train times, station details and toilets ---------- */
let later = null;      // {at, arrive}: at is a London clock time written as if it were UTC, like londonNow()
let stepFree = false;
try { stepFree = localStorage.getItem('stepfree') === '1'; } catch {}
const realTime = at => new Date(at - (londonClock(new Date(at)) - Math.floor(at / 60000) * 60000));
const tripNow = () => later ? later.at : londonNow();
const tripDate = () => later ? realTime(later.at) : new Date();
const isoOf = at => new Date(at).toISOString();
/* what to add to a question for TfL's planner */
const tripAsk = (early = 0) => (later ? `&date=${isoOf(later.at - early * 60000).slice(0, 10).replace(/-/g, '')}&time=${isoOf(later.at - early * 60000).slice(11, 16).replace(':', '')}&timeIs=${later.arrive ? 'Arriving' : 'Departing'}` : '')
  + (stepFree ? '&accessibilityPreference=stepFreeToPlatform' : '');
const dayText = at => {
  const days = Math.floor(at / 864e5) - Math.floor(londonNow() / 864e5);
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : new Date(at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
};
const whenText = () => later ? `${!later.arrive ? 'Leave at' : ends.leg && ends.leg.name ? `Get to ${ends.leg.name} by` : 'Get there by'} ${isoOf(later.at).slice(11, 16)} ${dayText(later.at)}` : 'Leaving now';
const sourceText = () => later ? `TfL’s times for ${dayText(later.at)}` : `Live from TfL, ${clockText(Date.now())}`;

/* planned closures on another day */
let ahead = null;
const farAhead = () => later && Math.abs(later.at - londonNow()) > 3 * 3600e3;
async function fetchNews() {
  if (!farAhead()) return fetchLive();
  const day = Math.floor(later.at / 864e5), date = d => isoOf(d * 864e5).slice(0, 10), t = realTime(later.at).getTime();
  const [lines, points] = await Promise.all([tfl(`Line/${Object.keys(COLOURS).filter(l => l !== 'thameslink').join(',')}/Status/${date(day)}/to/${date(day + 1)}?detail=true`),
    tfl('StopPoint/Mode/tube,dlr,overground,elizabeth-line,tram/Disruption').catch(() => null)]);
  for (const l of lines) l.lineStatuses = l.lineStatuses.filter(s => !(s.validityPeriods || []).length || s.validityPeriods.some(v => Date.parse(v.fromDate) <= t && Date.parse(v.toDate) >= t));
  ahead = { ...digest(lines, points, t), want: later.at };
}
const savedNews = () => farAhead() ? (ahead && ahead.want === later.at ? ahead : null) : readSaved();

/* ---------- the row of choices above a route ---------- */
function tripChoices() {
  const row = el('div', 'choices'), time = el('button', later ? 'on' : '', whenText()), free = el('button', stepFree ? 'on' : '', stepFree ? 'Step-free: on' : 'Step-free');
  time.type = free.type = 'button';
  time.setAttribute('aria-haspopup', 'dialog');
  free.setAttribute('aria-pressed', String(stepFree));
  time.addEventListener('click', openWhen);
  free.addEventListener('click', () => { stepFree = !stepFree; try { localStorage.setItem('stepfree', stepFree ? '1' : '0'); } catch {} planRoute(); });
  row.append(time, free);
  return row;
}
function openWhen() {
  const five = 300000, at = later ? later.at : Math.ceil((londonNow() + five) / five) * five;
  $('whentime').value = isoOf(at).slice(0, 16);
  $('whentime').min = isoOf(londonNow()).slice(0, 16); $('whentime').max = isoOf(londonNow() + 60 * 864e5).slice(0, 16);
  $('whensay').textContent = '';
  $('when').hidden = false;
  $('wtitle').focus({ preventScroll: true });
}
const closeWhen = () => { $('when').hidden = true; };
function setWhen(arrive) {
  const at = Date.parse($('whentime').value.slice(0, 16) + ':00Z');
  if (!(at > 0)) { $('whensay').textContent = 'Pick a day and a time first.'; return; }
  if (at < londonNow() - 60000) { $('whensay').textContent = 'That time has gone. Pick a later one.'; return; }
  if (at > londonNow() + 61 * 864e5) { $('whensay').textContent = 'That’s too far ahead. TfL only knows about the next couple of months.'; return; }
  later = { at, arrive }; closeWhen(); planRoute();
}
$('whennow').addEventListener('click', () => { later = null; closeWhen(); planRoute(); });
$('whenleave').addEventListener('click', () => setWhen(false));
$('whenarrive').addEventListener('click', () => setWhen(true));
$('wclose').addEventListener('click', closeWhen);

/* ---------- fares ---------- */
const pounds = p => '£' + (p / 100).toFixed(2);
function fareOf(fare) {
  if (!fare || !(fare.totalCost > 0)) return null;
  const paid = (fare.fares || []).filter(f => f.cost > 0), rail = paid.filter(f => f.chargeLevel);
  // two train fares in one trip are often joined up into one cheaper one when you tap in and out
  return { cost: fare.totalCost, most: rail.length > 1, save: rail.length === 1 && rail[0].chargeLevel === 'Peak' && rail[0].offPeak > 0 && rail[0].offPeak < rail[0].cost ? fare.totalCost - rail[0].cost + rail[0].offPeak : 0 };
}
const fareText = j => !j.fare ? '' : `${j.fare.most ? 'Up to ' : ''}${pounds(j.fare.cost)}${j.taxi ? ' plus the taxi' : ''}${j.fare.save ? `, or ${pounds(j.fare.save)} off-peak` : ''}`;

/* ---------- broken lifts ---------- */
let lifts = null;
async function fetchLifts() {
  if (lifts && Date.now() - lifts.at < 300000) return lifts.by;
  const by = new Map();
  for (const x of await tfl('Disruptions/Lifts/v2')) {
    const text = (x.message || '').replace(/\s+/g, ' ').trim(), name = norm(text.split(':')[0]).replace(/ (underground|national rail|dlr|overground|rail)?\s?station$/, '');
    let i = net.byId.get(x.stationUniqueId);
    if (i === undefined) i = /^(kings cross|st pancras)/.test(name) ? stations.findIndex(s => s.key.startsWith('kings cross')) : stations.findIndex(s => s.key === name);
    if (i < 0) continue;
    const say = text.replace(/^[^:]*:\s*/, '').replace(/^No Step Free Access\s*-\s*/i, '').replace(/ ?(Please )?Call (us on )?0343.*$/i, '');
    if (!by.has(i)) by.set(i, new Set());
    by.get(i).add(say[0].toUpperCase() + say.slice(1));
  }
  lifts = { at: Date.now(), by };
  return by;
}
const usedStations = j => [...new Set(j.steps.filter(s => !s.walk && !s.taxi && !/bus/.test(s.lines[0])).flatMap(s => [s.from, s.to]).filter(x => typeof x === 'number'))];
/* put routes that don't use a station with a lift out first, and say what's wrong */
async function checkLifts(options, notes) {
  let by;
  try { by = await fetchLifts(); } catch { notes.push({ strong: true, text: 'Couldn’t check for broken lifts. Call TfL on 0343 222 1234 before you set off.' }); return options; }
  const hit = o => usedStations(o.journey).filter(i => by.has(i)), clear = options.filter(o => !hit(o).length), out = clear.concat(options.filter(o => hit(o).length));
  if (out.length) for (const i of hit(out[0])) notes.unshift({ strong: true, text: `${farAhead() ? 'Right now there’s a lift' : 'Lift'} problem at ${nameOf(i)}. ${[...by.get(i)].slice(0, 2).join(' ')}` });
  notes.push({ text: 'Step-free means no stairs or escalators as far as the platform. There may still be a gap or a small step onto the train, so ask staff for a ramp if you need one.' });
  return out;
}

/* ---------- live train times ---------- */
/* Does a train going to `end` stop at `to` after `from`? */
function goesThere(line, from, to, end, via) {
  const l = net.data.lines.indexOf(line);
  // every way that train could go has to stop there, or it's safer not to say
  const between = st => st.some((x, a) => x === from && st.some((z, c) => z === end && c !== a && st.slice(Math.min(a, c), Math.max(a, c) + 1).includes(to)));
  const could = net.data.P.filter(p => p[0] === l && p[3].includes(from) && p[3].includes(end) && (via === undefined || p[3].includes(via)));
  // some branches only have trains the app doesn't know about, but it will at least get as far as the place it goes via
  if (!could.length && via !== undefined && via !== end) return goesThere(line, from, to, via);
  return could.length > 0 && could.every(p => between(p[3]));
}
const viaOf = text => {
  const m = (text || '').match(/ via (.+)$/i), n = m && norm(m[1]).replace(/^cx$|^charing x$|^ch x$/, 'charing cross');
  const i = n ? stations.findIndex(s => s.key === n) : -1;
  return i < 0 ? undefined : i;
};
const platformText = p => { const m = (p || '').match(/platform (\S+)/i), way = (p || '').match(/^(north|south|east|west|inner|outer)[a-z ]*/i); return [m ? 'Platform ' + m[1] : /^[A-Z\d]{1,2}$/.test(p || '') ? 'Platform ' + p : '', way ? way[0].trim().toLowerCase() : ''].filter(Boolean).join(', '); };
async function trainsAt(i, line) {
  const ids = line ? [stopId(i, line)] : net.data.ids[i].filter(x => /^9[14]0G/.test(x)).slice(0, 5);
  const all = await Promise.allSettled(ids.map(id => tfl(`StopPoint/${id}/Arrivals`))), seen = new Set();
  if (all.every(a => a.status === 'rejected')) throw all[0].reason;
  return all.flatMap(a => a.value || []).filter(a => !/bus/.test(a.modeName) && !seen.has(a.id) && seen.add(a.id)).map(a => ({ line: a.lineId, platform: platformText(a.platformName), end: net.byId.get(a.destinationNaptanId), to: a.destinationName ? tidy(a.destinationName).replace(/ \(.*\)$/, '') : '', towards: a.towards || '', mins: Math.max(0, Math.floor(a.timeToStation / 60)) }))
    .sort((a, b) => a.mins - b.mins);
}
/* the next trains that really go from one station to another, by platform */
async function nextTrains(line, from, to) {
  const good = (await trainsAt(from, line)).filter(t => t.line === line && t.end !== undefined && t.end !== from && goesThere(line, from, to, t.end, viaOf(t.towards))), by = new Map();
  for (const t of good) by.set(t.platform, (by.get(t.platform) || []).concat(t));
  return [...by].slice(0, 2).map(([platform, list]) => ({ platform, list: list.slice(0, 3) }));
}

/* ---------- everything about one station ---------- */
const loadToilets = () => once('toilets', () => getJSON('data/toilets.json'));
const toiletText = t => `${t.who.replace('Men and women and', 'Men, women and')}${t.access ? ', wheelchair accessible' : ''}${t.radar ? ' (needs a RADAR key)' : ''}. ${t.at ? t.at + '. ' : ''}${t.in === 1 ? 'Past the ticket gates. ' : t.in === 0 ? 'Before the ticket gates. ' : ''}${t.open ? 'Open ' + t.open.replace(/^Daily /, 'daily ') + '. ' : ''}${t.fee ? 'You have to pay. ' : ''}${t.ask ? 'Ask staff to open it. ' : ''}${t.baby ? 'Baby changing.' : ''}`.trim();
const crowdText = x => x < .3 ? 'Quiet right now' : x < .6 ? 'A bit busy right now' : 'Very busy right now';
const goRow = (name, lat, lon, what) => {
  const go = el('div', 'go'), walk = el('a', '', 'Walk there'), point = el('button', '', 'Point me there');
  walk.href = appleWalk(lat, lon, name); point.type = 'button';
  point.addEventListener('click', () => pointAt(name, lat, lon, what));
  go.append(walk, point);
  return go;
};
async function openStation(s) {
  const no = ++stopsNo, i = stations.indexOf(s), part = {}, at = spot(s);
  closeResults(); hideCard();
  $('stops').hidden = false; $('stopstitle').textContent = s.name; $('stopstitle').focus({ preventScroll: true });
  for (const [k, title] of [['trains', 'Next trains'], ['busy', 'How busy is it?'], ['lifts', 'Lifts'], ['toilets', 'Toilets'], ['bikes', 'Hire bikes']]) { part[k] = el('section', 'fact'); part[k].append(el('h3', '', title), el('div')); part[k].hidden = k === 'busy' || k === 'lifts' || k === 'bikes'; }
  $('stopsbody').replaceChildren(...Object.values(part)); $('stopsbody').scrollTop = 0;
  const fill = (k, ...what) => { if (no !== stopsNo) return; part[k].hidden = false; part[k].lastChild.replaceChildren(...what); };
  fill('trains', el('p', 'note', 'Checking…'));
  try { await loadNet(); } catch { return fill('trains', el('p', 'note', 'Close the app and open it again.')); }
  loadToilets().then(d => fill('toilets', ...(d[s.name] || []).map(t => el('p', '', toiletText(t))), ...(d[s.name] ? [] : [el('p', '', 'None that TfL knows about.')]))).catch(() => { part.toilets.hidden = true; });
  const trains = async () => {
    if (no !== stopsNo || $('stops').hidden) return;
    try {
      const by = new Map();
      for (const t of await trainsAt(i)) if (t.end !== i) {   // leave out trains that finish here
        const k = t.line + '|' + t.platform; by.set(k, (by.get(k) || []).concat(t)); }
      const boxes = [...by].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true })).map(([k, list]) => {
        const box = el('div', 'platform'), [line, platform] = k.split('|'), head = el('b', '', `${lineName(line)}${platform ? ', ' + platform : ''}`);
        box.style.borderColor = lineColour(line);
        box.append(head, ...list.slice(0, 3).map(t => { const p = el('p', 'bus'); p.append(el('span', '', t.to || t.towards || 'Check the front of the train'), el('strong', '', dueText(t.mins))); return p; }));
        return box;
      });
      fill('trains', ...(boxes.length ? boxes : [el('p', '', 'No trains showing right now. It may be closed for the night, or TfL has no live times here.')]));
    } catch { fill('trains', el('p', '', 'Train times need a signal.')); }
    setTimeout(trains, 30000);
  };
  trains();
  const tube = net.data.ids[i].find(x => x.startsWith('940GZZLU'));
  if (tube) tfl(`crowding/${tube}/Live`).then(d => { if (d.dataAvailable) fill('busy', el('p', '', crowdText(d.percentageOfBaseline))); }).catch(() => {});
  fetchLifts().then(by => { if (by.has(i)) fill('lifts', ...[...by.get(i)].map(t => el('p', '', t))); }).catch(() => {});
  tfl(`Place?type=BikePoint&lat=${at.lat.toFixed(3)}&lon=${at.lon.toFixed(3)}&radius=500`).then(d => {
    const num = (b, k) => +((b.additionalProperties.find(p => p.key === k) || {}).value || 0);
    const near = (d.places || d || []).filter(b => b.placeType === 'BikePoint').map(b => ({ b, d: metres(at.lat, at.lon, b.lat, b.lon) })).sort((x, y) => x.d - y.d), some = near.filter(x => num(x.b, 'NbBikes') > 0).slice(0, 2);
    if (near.length) fill('bikes', ...(some.length ? some.flatMap(({ b, d }) => { const n = num(b, 'NbBikes'), e = num(b, 'NbEBikes'), name = b.commonName.replace(/\s+,/g, ','); return [el('p', '', `${name}, ${distance(d)} away: ${count(n, 'bike')}${e ? `, ${e} electric` : ''}`), goRow(name, b.lat, b.lon, 'bike stand')]; }) : [el('p', '', 'The stands near here are empty.')]));
  }).catch(() => {});
}
/* ---------- nearest toilets: works with no signal ---------- */
async function openToilets(lat, lon) {
  const no = ++stopsNo;
  closeResults(); hideCard();
  $('stops').hidden = false; $('stopstitle').textContent = 'Nearest toilets'; $('stopstitle').focus({ preventScroll: true });
  $('stopsbody').scrollTop = 0;
  let d;
  try { d = await loadToilets(); } catch { return $('stopsbody').replaceChildren(el('p', 'note', 'Toilets aren’t saved on this phone yet. Open the app on Wi-Fi first.')); }
  if (no !== stopsNo) return;
  const near = stations.filter(s => d[s.name] && s.geo).map(s => ({ s, ...[...(s.geo.entrances || []), ...s.geo.points].map(p => ({ p, d: metres(lat, lon, p[0], p[1]) })).sort((a, b) => a.d - b.d)[0] })).sort((a, b) => a.d - b.d).slice(0, 6);
  $('stopsbody').replaceChildren(el('p', 'note', 'These are in stations. If it’s past the ticket gates, you have to tap in to use it. They shut when the station does.'), ...near.map(({ s, p, d: far }, n) => {
    const box = el('details', 'row stop'), head = el('summary', 'head'), words = el('span');
    words.append(el('b', '', s.name), el('small', '', `${distance(far)} away${d[s.name].some(t => t.in === 0) ? ', no need to tap in' : ''}`));
    head.append(words); box.append(head, ...d[s.name].map(t => el('p', '', toiletText(t))), goRow(s.name, p[0], p[1], 'station')); box.open = !n;
    return box;
  }));
}
$('cardstation').addEventListener('click', () => openStation(target.s));

/* ---------- too late for a long-distance train? ---------- */
/* TfL doesn't publish times for these, so this goes by the clock. */
function tooLate(at, km) {
  const h = new Date(at).getUTCHours() + new Date(at).getUTCMinutes() / 60;
  if (h < 5 && (h > .5 || km > 100)) return 'gone';
  if (h >= 23 && km > 130) return 'gone';
  return h < 1 || h >= 22.5 || (h >= 20.5 && km > 130) ? 'soon' : '';
}
function lateBox(leg, from, to) {
  if (later && later.arrive) return null;
  const top = trip.options[0] && trip.options[0].journey, at = !leg.whole && !leg.there && top ? (top.begin ? top.begin + top.length * 60000 : tripNow() + top.mins * 60000) : tripNow();
  const say = tooLate(at, kmFrom(leg.stop ? spot(leg.stop) : spot(from), spot(to)));
  if (!say) return null;
  const box = el('div', 'handover late'), gone = say === 'gone';
  box.append(el('b', '', gone ? 'It’s probably too late for this train' : 'It’s getting late for this train'),
    el('p', '', gone ? `There may be no more trains until about 5 or 6 in the morning, or later on a Sunday. Don’t go ${leg.name ? 'to ' + leg.name : 'to the station'} until you’ve checked, or you could be stuck there.` : 'The last one may have gone. Check before you set off, or you could be stuck.'));
  if (leg.whole || leg.there) return box;
  const b = el('button', 'wide main', 'Plan it for the morning');
  b.type = 'button';
  b.addEventListener('click', () => { const now = tripNow(), day = Math.floor(now / 864e5) + (now % 864e5 < 6 * 3600e3 ? 0 : 1), sunday = new Date(day * 864e5).getUTCDay() === 0; later = { at: day * 864e5 + (sunday ? 8 : 6) * 3600e3, arrive: false }; planRoute(); });
  box.append(b);
  return box;
}
