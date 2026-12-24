const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const std = C.drillConfig(C.STANDARD);
let seq = 0;
const run = (day, score = 40, extra = {}) => ({
  id: `run${String(++seq).padStart(5, '0')}`, at: C.dayNum(day) * C.DAY + seq * 1000, day, dur: 120, score, cfg: std, by: { a: [score, score * 2000] }, ...extra,
});

test('every problem is correct and inside its ranges', () => {
  const signs = { '+': (a, b) => a + b, '−': (a, b) => a - b, '×': (a, b) => a * b, '÷': (a, b) => a / b };
  const seen = new Set();
  for (let i = 0; i < 20000; i++) {
    const p = C.makeProblem(std);
    const [a, sign, b] = p.text.split(' ');
    assert.equal(signs[sign](+a, +b), p.answer, p.text);
    assert.ok(Number.isInteger(p.answer) && p.answer >= 0, p.text);
    if (sign === '+') assert.ok(a >= 2 && a <= 100 && b >= 2 && b <= 100, p.text);
    if (sign === '−') assert.ok(b >= 2 && b <= 100 && p.answer >= 2 && p.answer <= 100, p.text);
    if (sign === '×') assert.ok(a >= 2 && a <= 12 && b >= 2 && b <= 100, p.text);
    if (sign === '÷') assert.ok(b >= 2 && b <= 12 && p.answer >= 2 && p.answer <= 100, p.text);
    seen.add(sign);
  }
  assert.equal(seen.size, 4);
});

test('range ends are reachable and only chosen operations appear', () => {
  const cfg = { ops: 'm', mul: [3, 4, 7, 8] };
  const texts = new Set(Array.from({ length: 500 }, () => C.makeProblem(cfg).text));
  assert.deepEqual([...texts].sort(), ['3 × 7', '3 × 8', '4 × 7', '4 × 8']);
});

test('no immediate repeats, and a single possible problem still works', () => {
  const cfg = { ops: 'a', add: [1, 2, 1, 2] };
  let prev = '', repeats = 0;
  for (let i = 0; i < 2000; i++) { const p = C.makeProblem(cfg, prev); if (p.text === prev) repeats++; prev = p.text; }
  assert.ok(repeats < 5);
  assert.equal(C.makeProblem({ ops: 'a', add: [1, 1, 1, 1] }, '1 + 1').answer, 2);
});

test('type is sized for the longest problem a drill can produce', () => {
  assert.deepEqual(C.longest(std), { text: 9, answer: 4 });
  for (const cfg of [std, { ops: 'd', mul: [9999, 9999, 9999, 9999] }, { ops: 's', add: [2, 9, 2, 99] }]) {
    const max = C.longest(cfg);
    for (let i = 0; i < 5000; i++) { const p = C.makeProblem(cfg); assert.ok(p.text.length <= max.text && String(p.answer).length <= max.answer, p.text); }
  }
});

test('answers match whole typed numbers only', () => {
  const p = { answer: 12 };
  assert.ok(C.isAnswer('12', p));
  for (const t of ['', '1', '120', '12.0', 'abc', '-12']) assert.ok(!C.isAnswer(t, p), t);
  assert.ok(!C.isAnswer('', { answer: 0 }));
});

test('bad settings are caught', () => {
  assert.equal(C.settingsError(C.STANDARD), null);
  assert.equal(C.settingsError({ ...C.STANDARD, ops: '' }).at, 'ops');
  assert.equal(C.settingsError({ ...C.STANDARD, add: [9, 2, 2, 9] }).at, 'add');
  assert.equal(C.settingsError({ ...C.STANDARD, mul: [0, 12, 2, 9] }).at, 'mul');
  assert.equal(C.settingsError({ ...C.STANDARD, mul: [NaN, 12, 2, 9] }).at, 'mul');
  assert.equal(C.settingsError({ ...C.STANDARD, ops: 'a', mul: [9, 2, 2, 9] }), null, 'unused ranges are ignored');
});

test('drills group by what actually affects the score', () => {
  const a = C.drillConfig({ ops: 'a', add: [2, 9, 2, 9], mul: [1, 2, 3, 4] });
  const b = C.drillConfig({ ops: 'a', add: [2, 9, 2, 9], mul: [5, 6, 7, 8] });
  assert.equal(C.drillKey(60, a), C.drillKey(60, b));
  assert.notEqual(C.drillKey(60, a), C.drillKey(120, a));
  assert.equal(C.drillLabel(120, std), '2 min, standard');
  assert.equal(C.drillLabel(30, a), '30 sec, +, sums 2–9 and 2–9');
});

test('streaks: today, yesterday grace, gaps, longest', () => {
  const s = (days, today) => { const { current, longest, doneToday } = C.streaks(days.map((d) => run(d)), today); return [current, longest, doneToday]; };
  assert.deepEqual(s([], '2026-12-23'), [0, 0, false]);
  assert.deepEqual(s(['2026-12-23'], '2026-12-23'), [1, 1, true]);
  assert.deepEqual(s(['2026-12-21', '2026-12-22'], '2026-12-23'), [2, 2, false]);
  assert.deepEqual(s(['2026-12-20', '2026-12-21'], '2026-12-23'), [0, 2, false]);
  assert.deepEqual(s(['2026-12-23', '2026-12-23', '2026-12-22'], '2026-12-23'), [2, 2, true]);
  assert.deepEqual(s(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-23'], '2026-12-23'), [1, 3, true]);
});

test('streaks cross months, years, leap days and clock changes', () => {
  const cur = (days, today) => C.streaks(days.map((d) => run(d)), today).current;
  assert.equal(cur(['2026-12-31', '2027-01-01'], '2027-01-01'), 2);
  assert.equal(cur(['2028-02-28', '2028-02-29', '2028-03-01'], '2028-03-01'), 3);
  assert.equal(cur(['2026-03-28', '2026-03-29', '2026-03-30'], '2026-03-30'), 3);
});

test('matrix ends in this week, starts on Monday, counts drills', () => {
  const m = C.matrix([run('2026-12-23'), run('2026-12-23'), run('2026-12-21')], '2026-12-23');
  assert.equal(m.cells.length, 53 * 7);
  assert.equal(C.weekday(m.first), 0);
  assert.equal(new Date(m.first * C.DAY).getUTCDay(), 1);
  const cell = (d) => m.cells.find((c) => c.n === C.dayNum(d));
  assert.equal(cell('2026-12-23').drills, 2);
  assert.ok(cell('2026-12-23').today);
  assert.equal(cell('2026-12-21').level, 1);
  assert.equal(m.cells.filter((c) => c.future).length, 4);
  assert.equal(m.older, false);
  assert.equal(C.matrix([run('2024-01-01')], '2026-12-23').older, true);
});

test('series, trend and speed', () => {
  const runs = [run('2026-12-20', 30), run('2026-12-20', 40), run('2026-12-22', 50), run('2026-12-23', 60)];
  assert.deepEqual(C.series(runs, 'day').map((p) => [p.day, p.avg]), [['2026-12-20', 35], ['2026-12-22', 50], ['2026-12-23', 60]]);
  assert.deepEqual(C.series(runs, 'drill').map((p) => p.avg), [30, 35, 40, 45]);
  assert.deepEqual(C.trend(runs), { k: 2, early: 35, late: 55, change: 20 });
  assert.equal(C.trend(runs.slice(0, 3)), null);
  assert.deepEqual(C.opSpeed(runs).map((o) => [o.id, o.n, o.seconds]), [['a', 180, 2]]);
  assert.equal(C.bestOf(runs).score, 60);
});

test('axis covers the data with clean steps', () => {
  for (const [lo, hi] of [[0, 1], [3, 3], [31, 62], [1, 480], [99, 101]]) {
    const t = C.axis(lo, hi);
    assert.ok(t[0] <= lo && t.at(-1) >= hi && t.length >= 2 && t.length <= 7, `${lo}-${hi}: ${t}`);
    assert.ok(t.every(Number.isInteger));
  }
});

test('stored runs are validated', () => {
  const good = run('2026-12-23');
  assert.deepEqual(C.clean(good), good);
  assert.deepEqual(C.clean(JSON.parse(JSON.stringify(good))), good);
  for (const bad of [null, 5, {}, { ...good, id: '<img>' }, { ...good, day: '2026-13-01' }, { ...good, day: '2026-02-30' }, { ...good, score: '9' },
    { ...good, score: 0 }, { ...good, dur: 7 }, { ...good, cfg: { ops: 'a' } }, { ...good, cfg: null }]) assert.equal(C.clean(bad), null, JSON.stringify(bad));
});
