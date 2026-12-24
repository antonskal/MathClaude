// The drill page: settings, the running game, and the result sheet.
const Drill = (() => {
  const PARTS = ['setup', 'game', 'result'];
  const show = (part) => PARTS.forEach((p) => { $(p).hidden = p !== part; });

  // ---------- settings ----------

  let settings = load();

  function load() {
    const s = Store.getSettings() || {};
    const std = Core.STANDARD;
    const range = (r, fallback) => (Array.isArray(r) && r.length === 4 ? r.map((n) => (Number.isInteger(n) ? n : NaN)) : fallback.slice());
    return {
      dur: Core.DURATIONS.includes(s.dur) ? s.dur : std.dur,
      ops: typeof s.ops === 'string' ? Core.OPS.map((o) => o.id).filter((id) => s.ops.includes(id)).join('') : std.ops,
      add: range(s.add, std.add),
      mul: range(s.mul, std.mul),
    };
  }

  function writeForm() {
    for (const o of Core.OPS) $(`op-${o.id}`).checked = settings.ops.includes(o.id);
    for (const key of ['add', 'mul']) settings[key].forEach((n, i) => { $(`${key}-${i}`).value = Number.isNaN(n) ? '' : n; });
    $(`dur-${settings.dur}`).checked = true;
  }
  function readForm() {
    const num = (id) => { const v = $(id).value.trim(); return /^\d+$/.test(v) ? Number(v) : NaN; };
    settings = {
      dur: Number(document.querySelector('#durations :checked').value),
      ops: Core.OPS.map((o) => o.id).filter((id) => $(`op-${id}`).checked).join(''),
      add: [0, 1, 2, 3].map((i) => num(`add-${i}`)),
      mul: [0, 1, 2, 3].map((i) => num(`mul-${i}`)),
    };
    Store.setSettings(settings);
  }

  const longDur = (sec) => (sec < 60 ? `${sec} seconds` : sec === 60 ? '1 minute' : `${sec / 60} minutes`);
  const same = (cfg, dur) => { const key = Core.drillKey(dur, cfg); return Store.all().filter((r) => Core.drillKey(r.dur, r.cfg) === key); };

  function showErrors(err) {
    for (const at of ['ops', 'add', 'mul']) $(`err-${at}`).textContent = err?.at === at ? err.text : '';
  }
  function refresh() {
    $('h-dur').textContent = longDur(settings.dur);
    $('ranges-add').classList.toggle('off', !Core.usesAdd(settings.ops));
    $('ranges-mul').classList.toggle('off', !Core.usesMul(settings.ops));
    const ok = !Core.settingsError(settings);
    const cfg = ok && Core.drillConfig(settings);
    const best = ok && Core.bestOf(same(cfg, settings.dur));
    $('setup-best').textContent = best ? `Your best at this drill is ${best.score}.` : '';
    $('reset').hidden = ok && Core.isStandard(cfg);
  }

  // ---------- game ----------

  let game = null;

  function start() {
    const err = Core.settingsError(settings);
    showErrors(err);
    if (err) { if (err.at !== 'ops') $(`${err.at}-0`).focus(); return; }
    const now = performance.now();
    game = { cfg: Core.drillConfig(settings), dur: settings.dur, end: now + settings.dur * 1000, score: 0, by: {}, log: [], timer: setInterval(tick, 100) };
    document.body.classList.add('playing');
    const size = Core.longest(game.cfg);
    $('game').style.setProperty('--q', (size.text + 2) * .57); // widths in ems, " =" included
    $('game').style.setProperty('--a', Math.max(2.6, size.answer * .64 + .5));
    show('game');
    scrollTo(0, 0);
    $('score').textContent = 0;
    next(now);
    tick();
    $('answer').focus(); // inside the click, so phones open their keyboard
  }

  function next(now) {
    game.problem = Core.makeProblem(game.cfg, game.problem?.text);
    game.shown = now;
    const [left, sign, right] = game.problem.text.split(' ');
    $('question').replaceChildren(`${left} `, h('b', { class: `c-${game.problem.op}` }, sign), ` ${right}`);
    $('answer').value = '';
  }

  function tick() {
    if (!game) return;
    const left = game.end - performance.now();
    if (left <= 0) return finish();
    const sec = Math.ceil(left / 1000);
    $('left').textContent = sec;
    $('game').classList.toggle('late', sec <= 10);
    $('left-unit').textContent = sec === 1 ? 'second left' : 'seconds left';
    $('time-bar').style.transform = `scaleX(${left / (game.dur * 1000)})`;
  }

  function typed() {
    if (!game) return;
    const now = performance.now();
    if (now >= game.end) return finish();
    if (!Core.isAnswer($('answer').value.trim(), game.problem)) return;
    const { op, text, answer } = game.problem;
    const ms = Math.round(now - game.shown);
    game.score++;
    const sum = (game.by[op] ||= [0, 0]);
    sum[0]++; sum[1] += ms;
    game.log.push({ text: `${text} = ${answer}`, ms });
    $('score').textContent = game.score;
    next(now);
  }

  function stop() {
    clearInterval(game.timer);
    const done = game;
    game = null;
    document.body.classList.remove('playing');
    return done;
  }
  function quit() { if (game) stop(); show('setup'); refresh(); }

  // ---------- result ----------

  function finish() {
    const g = stop();
    const before = Core.bestOf(same(g.cfg, g.dur));
    const now = new Date();
    const run = { id: Store.newId(), at: now.getTime(), day: Core.dayOf(now), dur: g.dur, score: g.score, cfg: g.cfg, by: g.by };
    if (g.score) Store.add(run);

    $('final').textContent = g.score;
    $('final').setAttribute('aria-label', `Score ${g.score}`);
    let line;
    if (!g.score) line = 'No right answers, so this one isn’t saved.';
    else if (!before) line = 'Your first score at this drill.';
    else if (g.score > before.score) line = `New best, ${g.score - before.score} more than your old one.`;
    else if (g.score === before.score) line = 'Level with your best.';
    else line = `${before.score - g.score} short of your best, ${before.score}.`;
    $('verdict').textContent = line;

    const streak = Core.streaks(Store.all(), Core.dayOf(now)).current;
    const rate = (g.score / (g.dur / 60)).toFixed(1).replace(/\.0$/, '');
    $('verdict-more').textContent = [
      `${Core.drillLabel(g.dur, g.cfg)}.`,
      g.score && g.dur !== 60 ? `${rate} a minute.` : '',
      g.score && streak > 1 ? `${streak} days in a row.` : '',
    ].filter(Boolean).join(' ');

    $('sheet').hidden = !g.score;
    if (g.score) {
      $('result-speed').replaceChildren(speedBars([run]));
      $('slowest').replaceChildren(...g.log.sort((a, b) => b.ms - a.ms).slice(0, 5).map((q) => h('li', null, h('span', null, q.text), h('b', null, `${(q.ms / 1000).toFixed(1)} s`))));
    }
    show('result');
    scrollTo(0, 0);
    // Focus the heading first: someone still typing must not press a button by accident.
    $('final').focus();
    setTimeout(() => { if (document.activeElement === $('final')) $('again').focus({ preventScroll: true }); }, 1000);
  }

  // ---------- wiring ----------

  function init() {
    $('durations').append(...Core.DURATIONS.map((d) => h('label', null, h('input', { type: 'radio', name: 'dur', id: `dur-${d}`, value: d }), h('span', null, Core.durLabel(d)))));
    writeForm();
    refresh();
    $('setup').addEventListener('input', () => { readForm(); showErrors(null); refresh(); });
    $('setup').addEventListener('submit', (e) => { e.preventDefault(); readForm(); start(); });
    $('reset').addEventListener('click', () => { settings = { ...structuredClone(Core.STANDARD), dur: settings.dur }; Store.setSettings(settings); writeForm(); showErrors(null); refresh(); $('start').focus(); });
    $('answer').addEventListener('input', typed);
    $('quit').addEventListener('click', quit);
    $('again').addEventListener('click', start);
    $('change').addEventListener('click', quit);
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && game) quit(); });
    // A click elsewhere on the page shouldn't cost anyone time.
    $('game').addEventListener('click', (e) => { if (!e.target.closest('button')) $('answer').focus(); });
    Store.onChange(() => { if (!$('setup').hidden) refresh(); });
  }

  return { init, leave: quit, get playing() { return !!game; } };
})();
