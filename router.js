// Works out journeys using only the information stored in the app (no internet needed).
// Used by the page as window.Router, and by the test scripts in Node.
(function (root) {
  'use strict';

  const CHANGE = 4;          // minutes for a change when TfL gives no figure
  const FIRST = 1;           // minutes to reach a platform after walking in from another station
  const MOST_TRAINS = 7;

  // lines that share platforms: whichever train comes first will do
  const SHARED = ['circle', 'district', 'hammersmith-city', 'metropolitan'];

  // what day and time is it in London, whatever the phone is set to
  function clock(date) {
    const p = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(date).forEach(x => { p[x.type] = x.value; });
    const mins = (+p.hour) * 60 + (+p.minute);
    const weekend = p.weekday === 'Sat' || p.weekday === 'Sun';
    return {
      mins, weekend,
      peak: !weekend && ((mins >= 390 && mins < 570) || (mins >= 960 && mins < 1140)),
      night: mins >= 15 && mins < 330,
      late: mins >= 1380 || mins < 15
    };
  }

  function runs(when, now) {
    return when === 0 || (when === 1 && !now.weekend) || (when === 2 && now.weekend) || (when === 3 && now.peak);
  }

  // Typical trains that go straight from one station to another, on lines that are running.
  // The passenger is assumed to turn up at random, so waits half the usual gap between trains.
  function legsFrom(data, use, cut, closed) {
    const pairs = new Map();
    data.P.forEach(([line, perHour, when, stops, times], p) => {
      if (!use(line, when)) return;
      const group = SHARED.includes(data.lines[line]) ? 'S' : line;
      for (let i = 0; i < stops.length - 1; i++) {
        for (let j = i + 1; j < stops.length; j++) {
          if (stops[j] === stops[i] || (cut && cut(data.lines[line], stops[j - 1], stops[j]))) break;
          if (closed && (closed.has(stops[i]) || closed.has(stops[j]))) continue;
          const key = group + ':' + stops[i] + ':' + stops[j];
          let list = pairs.get(key);
          if (!list) pairs.set(key, list = []);
          list.push({ p, line, i, j, ride: times[j] - times[i], perHour });
        }
      }
    });
    const from = data.ids.map(() => []);
    pairs.forEach((list, key) => {
      const [, a, b] = key.split(':').map(Number);
      list.sort((x, y) => x.ride - y.ride);
      // keep adding slower trains while catching one still beats waiting for a quicker one
      let f = 0, sum = 0, cost = Infinity;
      const pool = [];
      for (const t of list) {
        if (pool.length && t.ride >= cost) break;
        f += t.perHour; sum += t.perHour * t.ride; pool.push(t);
        cost = 30 / f + sum / f;
      }
      const wait = 30 / f, ride = sum / f;
      from[a].push({ a, b, line: pool[0].line, lines: [...new Set(pool.map(t => t.line))], pool, wait, ride, stops: pool[0].j - pool[0].i });
    });
    return from;
  }

  function prepare(data) {
    const walks = data.ids.map(() => []);
    data.walks.forEach(([a, b, m]) => { walks[a].push([b, m]); walks[b].push([a, m]); });
    return { data, walks, cache: {} };
  }

  function changeTime(data, station, from, to) {
    const known = data.change[station];
    const got = known && known[from + '>' + to];
    if (got !== undefined) return got;
    if (from === to) return 2;
    if (SHARED.includes(data.lines[from]) && SHARED.includes(data.lines[to])) return 2;
    return CHANGE;
  }

  // Best journeys for each number of trains. perStop makes extra stops count against a journey.
  function search(net, legs, from, to, perStop) {
    const { data, walks } = net;
    let last = new Map();     // station -> Map(line arrived on -> step)
    const put = (map, station, line, step) => {
      let m = map.get(station);
      if (!m) map.set(station, m = new Map());
      const old = m.get(line);
      if (!old || step.cost < old.cost - 1e-9) m.set(line, step);
    };
    const start = { cost: 0, time: 0, stops: 0, at: from };
    put(last, from, 'start', start);
    walks[from].forEach(([b, m]) => put(last, b, 'walk', { cost: m, time: m, stops: 0, at: b, prev: start, walk: m }));
    const found = [], best = new Map();
    for (let n = 1; n <= MOST_TRAINS; n++) {
      const next = new Map();
      last.forEach((arrivals, a) => {
        for (const leg of legs[a]) {
          let top = null;
          arrivals.forEach((s, line) => {
            const change = line === 'start' ? 0 : line === 'walk' ? FIRST : changeTime(data, a, line, leg.line);
            const time = s.time + change + leg.wait + leg.ride;
            const cost = s.cost + change + leg.wait + leg.ride + perStop * leg.stops;
            if (!top || cost < top.cost) top = { cost, time, stops: s.stops + leg.stops, at: leg.b, prev: s, leg, change };
          });
          // no use unless better than getting here with fewer trains
          const b = best.get(leg.b);
          if (b === undefined || top.cost < b + 6) put(next, leg.b, leg.line, top);
        }
      });
      const walked = [];
      next.forEach((m, a) => {
        let quick = null;
        m.forEach(s => { if (!quick || s.cost < quick.cost) quick = s; });
        if (!(best.get(a) <= quick.cost)) best.set(a, quick.cost);
        walks[a].forEach(([b, w]) => walked.push([b, { cost: quick.cost + w, time: quick.time + w, stops: quick.stops, at: b, prev: quick, walk: w }]));
      });
      walked.forEach(([b, s]) => put(next, b, 'walk', s));
      const end = next.get(to);
      if (end) end.forEach(s => found.push(s));
      last = next;
    }
    return found;
  }

  // Turn the chain of steps into a list the page can show.
  function unwind(net, step) {
    const { data } = net;
    const steps = [];
    for (let s = step; s.prev; s = s.prev) {
      if (s.walk) steps.unshift({ walk: true, from: s.prev.at, to: s.at, mins: s.walk, stations: [s.prev.at, s.at] });
      else {
        const main = s.leg.pool[0], pattern = data.P[main.p];
        const counts = s.leg.pool.map(t => t.j - t.i);
        const heads = [];
        s.leg.pool.slice().sort((x, y) => y.perHour - x.perHour).forEach(t => {
          const e = data.P[t.p][3], end = e[e.length - 1];
          if (!heads.includes(end)) heads.push(end);
        });
        steps.unshift({
          from: s.leg.a, to: s.leg.b, lines: s.leg.lines.map(l => data.lines[l]), heads,
          mins: s.leg.ride, wait: s.leg.wait, change: s.change,
          stops: s.leg.stops, most: Math.max(...counts), least: Math.min(...counts), perHour: s.leg.pool.reduce((t, x) => t + x.perHour, 0),
          stations: pattern[3].slice(main.i, main.j + 1),
          peakOnly: s.leg.pool.every(t => data.P[t.p][2] === 3)
        });
      }
    }
    const trains = steps.filter(s => !s.walk);
    return { mins: Math.round(step.time), stops: step.stops, changes: trains.length - 1, steps, key: steps.map(s => (s.walk ? 'w' : s.lines[0]) + s.from + '-' + s.to).join('|') };
  }

  const sameLoop = j => {   // true when a journey visits a station twice
    const seen = new Set();
    let last = -1;
    for (const s of j.steps) for (const x of s.stations) {
      if (x === last) continue;
      if (seen.has(x)) return true;
      seen.add(x); last = x;
    }
    return false;
  };

  // Pick the quickest, the one with fewest changes and the one with fewest stops,
  // leaving out anything unreasonably slow.
  function choose(list) {
    if (!list.length) return [];
    const by = (...keys) => (a, b) => { for (const k of keys) if (a[k] !== b[k]) return a[k] - b[k]; return 0; };
    const quick = list.slice().sort(by('mins', 'changes', 'stops'))[0];
    const fair = list.filter(j => j.mins <= quick.mins * 1.5 + 10);
    const out = [];
    const add = (j, badge) => {
      const same = out.find(o => o.journey.key === j.key);
      if (same) same.badges.push(badge); else out.push({ journey: j, badges: [badge] });
    };
    add(quick, 'Fastest');
    const changes = fair.slice().sort(by('changes', 'mins', 'stops'))[0];
    add(changes.changes < quick.changes ? changes : quick, 'Fewest changes');
    // fewer stops is only worth offering if it saves at least two and isn't a trek
    const stops = list.filter(j => j.mins <= quick.mins * 1.25 + 5 && j.changes <= quick.changes + 2)
      .sort(by('stops', 'mins', 'changes'))[0];
    const least = Math.min(...out.map(o => o.journey.stops));
    if (stops.stops <= least - 2) add(stops, 'Fewest stops');
    else if (stops.stops >= least) add(out.find(o => o.journey.stops === least).journey, 'Fewest stops');
    return out;
  }

  // avoid: line ids that are closed. Returns {options:[{journey,badges}], rushOnly}
  // block (optional): {key, cut(line, a, b), closed: Set of stations trains don't stop at}
  function plan(net, from, to, date, avoid, block) {
    if (from === to) return { options: [] };
    const now = clock(date || new Date()), shut = new Set(avoid || []);
    const get = all => {
      const key = [now.weekend, now.peak, all, [...shut].sort(), block ? block.key : ''].join();
      if (net.cache.key !== key) net.cache = { key, legs: legsFrom(net.data, (l, w) => !shut.has(net.data.lines[l]) && (all || runs(w, now)), block && block.cut, block && block.closed) };
      return net.cache.legs;
    };
    const tryWith = all => {
      const seen = new Map();
      [0, 0.5, 1.5, 4, 1000].forEach(k => search(net, get(all), from, to, k).forEach(s => {
        const j = unwind(net, s);
        if (sameLoop(j)) return;
        const old = seen.get(j.key);
        if (!old || j.mins < old.mins) seen.set(j.key, j);
      }));
      return [...seen.values()];
    };
    let list = tryWith(false), rushOnly = false;
    if (!list.length) { list = tryWith(true); rushOnly = list.length > 0; }
    return { options: choose(list), rushOnly, now };
  }

  const Router = { prepare, plan, choose, clock };
  if (typeof module !== 'undefined' && module.exports) module.exports = Router; else root.Router = Router;
})(this);
