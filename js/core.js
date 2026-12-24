// Pure logic: problems, streaks, chart series. No DOM, so it also runs under Node for the tests.
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Core = make();
})(typeof self === 'undefined' ? this : self, function () {
  const OPS = [
    { id: 'a', sign: '+', name: 'Addition' },
    { id: 's', sign: '−', name: 'Subtraction' },
    { id: 'm', sign: '×', name: 'Multiplication' },
    { id: 'd', sign: '÷', name: 'Division' },
  ];
  const DURATIONS = [30, 60, 120, 300, 600];
  // Ranges are [first low, first high, second low, second high].
  const STANDARD = { dur: 120, ops: 'asmd', add: [2, 100, 2, 100], mul: [2, 12, 2, 100] };
  const MAX = 9999;
  const DAY = 86400000;

  // ---------- problems ----------

  const pick = (lo, hi, rnd) => lo + Math.floor(rnd() * (hi - lo + 1));

  function makeProblem(cfg, previous, rnd = Math.random) {
    let p;
    // A repeat of the last problem is a free point, so try again a few times.
    for (let i = 0; i < 8; i++) {
      const op = cfg.ops[pick(0, cfg.ops.length - 1, rnd)];
      const r = op === 'a' || op === 's' ? cfg.add : cfg.mul;
      const x = pick(r[0], r[1], rnd);
      const y = pick(r[2], r[3], rnd);
      if (op === 'a') p = { op, text: `${x} + ${y}`, answer: x + y };
      if (op === 's') p = { op, text: `${x + y} − ${x}`, answer: y };
      if (op === 'm') p = { op, text: `${x} × ${y}`, answer: x * y };
      if (op === 'd') p = { op, text: `${x * y} ÷ ${x}`, answer: y };
      if (p.text !== previous) break;
    }
    return p;
  }

  // Longest problem and answer a drill can produce, in characters. Sizes the type once per drill.
  function longest(cfg) {
    const len = (n) => String(n).length;
    let text = 0, answer = 0;
    for (const op of cfg.ops) {
      const [, x, , y] = op === 'a' || op === 's' ? cfg.add : cfg.mul;
      const whole = op === 'a' || op === 's' ? x + y : x * y;
      const forward = op === 'a' || op === 'm';
      text = Math.max(text, (forward ? len(x) + len(y) : len(whole) + len(x)) + 3);
      answer = Math.max(answer, len(forward ? whole : y));
    }
    return { text, answer };
  }

  const isAnswer = (typed, problem) => /^\d+$/.test(typed) && Number(typed) === problem.answer;

  const usesAdd = (ops) => /[as]/.test(ops);
  const usesMul = (ops) => /[md]/.test(ops);

  // Returns null when playable, otherwise what to fix and where.
  function settingsError(s) {
    if (!s.ops) return { at: 'ops', text: 'Turn on at least one operation.' };
    for (const [key, used] of [['add', usesAdd(s.ops)], ['mul', usesMul(s.ops)]]) {
      if (!used) continue;
      const r = s[key];
      if (r.some((n) => !Number.isInteger(n) || n < 0 || n > MAX)) return { at: key, text: `Use whole numbers from 0 to ${MAX}.` };
      if (r[0] > r[1] || r[2] > r[3]) return { at: key, text: 'The first number in a range can’t be larger than the second.' };
      if (key === 'mul' && s.ops.includes('d') && r[0] < 1) return { at: key, text: 'Division can’t use 0. Start the first range at 1 or more.' };
    }
    return null;
  }

  // ---------- drills: scores only compare within the same time and settings ----------

  // Drops ranges that the chosen operations never use, so they can't split one drill into two.
  function drillConfig(s) {
    const cfg = { ops: s.ops };
    if (usesAdd(s.ops)) cfg.add = s.add.slice();
    if (usesMul(s.ops)) cfg.mul = s.mul.slice();
    return cfg;
  }
  const drillKey = (dur, cfg) => [dur, cfg.ops, cfg.add || '', cfg.mul || ''].join('|');
  const isStandard = (cfg) => drillKey(0, cfg) === drillKey(0, drillConfig(STANDARD));
  const durLabel = (sec) => (sec < 60 ? `${sec} sec` : `${sec / 60} min`);

  function drillLabel(dur, cfg) {
    if (isStandard(cfg)) return `${durLabel(dur)}, standard`;
    const parts = [durLabel(dur), OPS.filter((o) => cfg.ops.includes(o.id)).map((o) => o.sign).join(' ')];
    const range = (r) => `${r[0]}–${r[1]} and ${r[2]}–${r[3]}`;
    if (cfg.add && String(cfg.add) !== String(STANDARD.add)) parts.push(`sums ${range(cfg.add)}`);
    if (cfg.mul && String(cfg.mul) !== String(STANDARD.mul)) parts.push(`products ${range(cfg.mul)}`);
    return parts.join(', ');
  }

  // ---------- days: whole-number day counts, so daylight saving can't break a streak ----------

  const pad = (n) => String(n).padStart(2, '0');
  const dayOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const dayNum = (day) => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const dayStr = (num) => new Date(num * DAY).toISOString().slice(0, 10);
  const weekday = (num) => (((num + 3) % 7) + 7) % 7; // Monday = 0; day 0 was a Thursday

  // A streak survives until a whole day is missed, so yesterday still counts before today's drill.
  function streaks(runs, today) {
    const days = [...new Set(runs.map((r) => dayNum(r.day)))].sort((a, b) => a - b);
    const at = new Map(); // day number -> [position in streak, streak length]
    let longest = 0;
    for (let i = 0; i < days.length;) {
      let j = i;
      while (j + 1 < days.length && days[j + 1] === days[j] + 1) j++;
      const len = j - i + 1;
      for (let k = i; k <= j; k++) at.set(days[k], [k - i + 1, len]);
      longest = Math.max(longest, len);
      i = j + 1;
    }
    const t = dayNum(today);
    const doneToday = at.has(t);
    const end = at.get(doneToday ? t : t - 1);
    return { current: end ? end[0] : 0, longest, days: days.length, doneToday, at };
  }

  const level = (n) => (n >= 5 ? 4 : n >= 3 ? 3 : n);

  // Columns are weeks starting Monday, ending `back` weeks before the current one.
  function matrix(runs, today, weeks = 53, back = 0) {
    const byDay = new Map();
    for (const r of runs) {
      const n = dayNum(r.day);
      const d = byDay.get(n) || { drills: 0, seconds: 0 };
      d.drills++; d.seconds += r.dur;
      byDay.set(n, d);
    }
    const t = dayNum(today);
    const first = t - weekday(t) - 7 * (weeks - 1 + back);
    const cells = [];
    for (let i = 0; i < weeks * 7; i++) {
      const n = first + i;
      const d = byDay.get(n) || { drills: 0, seconds: 0 };
      cells.push({ n, ...d, level: level(d.drills), future: n > t, today: n === t });
    }
    const older = byDay.size > 0 && Math.min(...byDay.keys()) < first;
    return { cells, first, older };
  }

  // ---------- progress ----------

  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const byTime = (runs) => runs.slice().sort((a, b) => a.at - b.at);

  function series(runs, mode) {
    const list = byTime(runs);
    if (mode === 'drill') {
      return list.map((r, i) => ({ x: i + 1, day: r.day, scores: [r.score], avg: mean(list.slice(Math.max(0, i - 4), i + 1).map((q) => q.score)) }));
    }
    const days = new Map();
    for (const r of list) days.set(r.day, [...(days.get(r.day) || []), r.score]);
    return [...days].map(([day, scores]) => ({ x: dayNum(day), day, scores, avg: mean(scores) })).sort((a, b) => a.x - b.x);
  }

  // Compares the newest drills with the oldest, using equal groups that never overlap.
  function trend(runs) {
    const list = byTime(runs).map((r) => r.score);
    const k = Math.min(10, Math.floor(list.length / 2));
    if (k < 2) return null;
    const early = Math.round(mean(list.slice(0, k)));
    const late = Math.round(mean(list.slice(-k)));
    return { k, early, late, change: late - early };
  }

  function opSpeed(runs) {
    return OPS.map((o) => {
      let n = 0, ms = 0;
      for (const r of runs) if (r.by[o.id]) { n += r.by[o.id][0]; ms += r.by[o.id][1]; }
      return { ...o, n, seconds: n ? ms / n / 1000 : null };
    }).filter((o) => o.n);
  }

  const bestOf = (runs) => runs.reduce((b, r) => (!b || r.score > b.score ? r : b), null);

  // Clean axis steps (1, 2, 5, 10...) that cover the data.
  function axis(lo, hi, want = 4) {
    if (lo === hi) { lo = Math.max(0, lo - 5); hi += 5; }
    const raw = (hi - lo) / want;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw));
    const from = Math.floor(lo / step) * step;
    const ticks = [];
    for (let v = from; ; v += step) { ticks.push(v); if (v >= hi) break; }
    return ticks;
  }

  // ---------- stored runs: anything loaded or imported goes through here ----------

  const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

  function clean(r) {
    if (!r || typeof r !== 'object') return null;
    if (typeof r.id !== 'string' || !/^[a-z0-9]{6,40}$/.test(r.id)) return null;
    if (!int(r.at, 0, 8.64e15) || !DURATIONS.includes(r.dur) || !int(r.score, 1, MAX)) return null;
    if (typeof r.day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(r.day) || dayStr(dayNum(r.day)) !== r.day) return null;
    const c = r.cfg;
    if (!c || typeof c.ops !== 'string') return null;
    const s = { ops: OPS.map((o) => o.id).filter((id) => c.ops.includes(id)).join(''), add: c.add, mul: c.mul };
    if (usesAdd(s.ops) && !(Array.isArray(s.add) && s.add.length === 4)) return null;
    if (usesMul(s.ops) && !(Array.isArray(s.mul) && s.mul.length === 4)) return null;
    if (settingsError(s)) return null;
    const by = {};
    for (const o of OPS) {
      const v = r.by && r.by[o.id];
      if (Array.isArray(v) && int(v[0], 1, MAX) && int(v[1], 0, 1e8)) by[o.id] = [v[0], v[1]];
    }
    return { id: r.id, at: r.at, day: r.day, dur: r.dur, score: r.score, cfg: drillConfig(s), by };
  }

  return {
    OPS, DURATIONS, STANDARD, MAX, DAY, makeProblem, longest, isAnswer, usesAdd, usesMul, settingsError, drillConfig, drillKey, drillLabel,
    durLabel, isStandard, dayOf, dayNum, dayStr, weekday, streaks, matrix, series, trend, opSpeed, bestOf, byTime, axis, clean,
  };
});
