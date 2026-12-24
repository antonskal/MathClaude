// The progress page: streak, habit matrix, score graph, speed and history.
const Progress = (() => {
  const RANGES = [['30', '30 days'], ['90', '90 days'], ['all', 'All time']];
  const MODES = [['day', 'By day'], ['drill', 'By drill']];
  const view = { drill: null, range: 'all', mode: 'day', modeChosen: false, back: 0, rows: 10 };

  const fmt = (options) => { const f = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options }); return (n) => f.format(new Date(n * Core.DAY)); };
  const fullDay = fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const shortDay = fmt({ day: 'numeric', month: 'short' });
  const monthYear = fmt({ month: 'short', year: '2-digit' });
  const month = fmt({ month: 'short' });
  const weekName = fmt({ weekday: 'short' });
  const whenText = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
  const spent = (sec) => (sec < 3600 ? `${Math.round(sec / 60)} min` : `${(sec / 3600).toFixed(1).replace(/\.0$/, '')} h`);
  const today = () => Core.dayOf(new Date());

  // ---------- streak and matrix ----------

  let cells = [], spots = [], active = -1, streak;

  function drawStreak(runs) {
    streak = Core.streaks(runs, today());
    const s = streak;
    $('streak').textContent = s.current;
    $('streak-unit').textContent = s.current === 1 ? 'day in a row' : 'days in a row';
    $('streak-more').textContent = !runs.length
      ? (Store.status === 'connecting' ? 'Loading your history…' : 'Finish your first drill to fill in today’s square.')
      : s.doneToday ? 'Today is done.'
        : s.current ? `Finish a drill today to make it ${s.current + 1}.` : 'Finish a drill today to start a new streak.';
    $('facts').replaceChildren(...[
      ['Longest streak', plural(s.longest, 'day')], ['Days practiced', s.days.toLocaleString()],
      ['Drills finished', runs.length.toLocaleString()], ['Time practiced', spent(runs.reduce((t, r) => t + r.dur, 0))],
    ].map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v))));
  }

  function drawMatrix(runs) {
    const m = Core.matrix(runs, today(), 53, view.back);
    cells = m.cells;
    const kids = [h('span', { class: 'wd', style: 'grid-row:1' })];
    for (let d = 0; d < 7; d++) kids.push(h('span', { class: 'wd', style: `grid-row:${d + 2}` }, d % 2 ? '' : weekName(m.first + d)));
    let last = '';
    for (let w = 0; w < 53; w++) {
      const name = month(m.first + w * 7);
      // Skip a label with no room before the next month's.
      if (name !== last && (w || month(m.first + 21) === name) && w < 52) kids.push(h('span', { style: `grid-row:1;grid-column:${w + 2}/span ${Math.min(3, 53 - w)}` }, name));
      last = name;
    }
    spots = cells.map((c, i) => h('i', { class: `l${c.level}${c.today ? ' today' : ''}${c.future ? ' future' : ''}`, 'data-i': i, style: `grid-row:${(i % 7) + 2};grid-column:${Math.floor(i / 7) + 2}` }));
    active = -1;
    const box = $('weeks');
    box.replaceChildren(...kids, ...spots);
    box.setAttribute('aria-label', `Habit matrix, ${fullDay(m.first)} to ${fullDay(Math.min(m.first + 370, Core.dayNum(today())))}. Arrow keys move between days.`);
    box.scrollLeft = box.scrollWidth;
    $('pager').hidden = !m.older && !view.back;
    $('older').disabled = !m.older;
    $('newer').disabled = !view.back;
  }

  function point(i) {
    spots[active]?.classList.remove('on');
    active = i;
    const c = cells[i];
    if (!c || c.future) { active = -1; return Tip.hide(); }
    spots[i].classList.add('on');
    const box = spots[i].getBoundingClientRect();
    const run = streak.at.get(c.n);
    Tip.show(box.left + box.width / 2, box.top, [
      c.drills ? `${plural(c.drills, 'drill')}, ${spent(c.seconds)}` : c.today ? 'Not done yet' : 'No drills',
      fullDay(c.n),
      ...(run && run[1] > 1 ? [`Day ${run[0]} of ${run[1]} in a row`] : []),
    ]);
  }

  // ---------- graph ----------

  let points = [], place = null, mark = null, picked = -1;

  function drawChart() {
    const box = $('chart');
    picked = -1; mark = null; place = null;
    if (!points.length) { box.replaceChildren(h('p', { class: 'none' }, 'No drills of this kind in this period.')); return; }
    const W = box.clientWidth, H = box.clientHeight;
    if (!W) return;
    const byDay = view.mode === 'day';
    const all = points.flatMap((p) => p.scores);
    const ticks = Core.axis(Math.min(...all), Math.max(...all));
    const L = 14 + 8 * String(ticks.at(-1)).length, R = 48, T = 30, B = 30;
    const x0 = points[0].x, x1 = points.at(-1).x;
    const X = (v) => (x0 === x1 ? (L + W - R) / 2 : L + 8 + ((v - x0) / (x1 - x0)) * (W - R - L - 16));
    const Y = (v) => T + (1 - (v - ticks[0]) / (ticks.at(-1) - ticks[0])) * (H - T - B);
    const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' });

    for (const t of ticks) el.append(svg('line', { class: 'grid', x1: L, x2: W - R, y1: Y(t), y2: Y(t) }), svg('text', { x: L - 8, y: Y(t) + 4, 'text-anchor': 'end' }, String(t)));
    el.append(svg('text', { x: 0, y: 12 }, 'Score'));

    const span = x1 - x0;
    const step = Math.max(1, Math.ceil(span / Math.max(1, Math.floor((W - L - R) / 90))));
    for (let v = x1; v >= x0; v -= step) {
      el.append(svg('text', { x: X(v), y: H - 6, 'text-anchor': 'middle' }, byDay ? (span > 330 ? monthYear(v) : shortDay(v)) : String(v)));
    }

    const r = all.length > 150 ? 3 : 5;
    const dots = svg('g', { class: 'dots' });
    for (const p of points) for (const s of p.scores) dots.append(svg('circle', { cx: X(p.x), cy: Y(s), r }));
    el.append(dots, svg('path', { class: 'line', d: points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.avg).toFixed(1)}`).join('') }));

    const end = points.at(-1);
    el.append(svg('circle', { class: 'end', cx: X(end.x), cy: Y(end.avg), r: 5 }), svg('text', { class: 'strong', x: X(end.x) + 12, y: Y(end.avg) + 5 }, String(Math.round(end.avg))));
    if (all.length > 1) {
      const top = Math.max(...all);
      const at = X(points.find((p) => p.scores.includes(top)).x);
      const anchor = at > W - 90 ? 'end' : at < 70 ? 'start' : 'middle';
      el.append(svg('text', { class: 'strong', x: at, y: Y(top) - 12, 'text-anchor': anchor }, `Best ${top}`));
    }

    mark = svg('g', { visibility: 'hidden' }, svg('line', { class: 'hair', y1: T, y2: H - B }), svg('circle', { class: 'end', r: 6 }));
    el.append(mark);
    place = (p) => [X(p.x), Y(p.avg)];
    box.replaceChildren(el);
    box.setAttribute('aria-label', `Scores over time, ${plural(all.length, 'drill')}. Arrow keys move along the graph. The drills table lists every score.`);
  }

  function pick(i) {
    if (!place) return;
    picked = i;
    if (i < 0) { mark.setAttribute('visibility', 'hidden'); return Tip.hide(); }
    const p = points[i];
    const [x, y] = place(p);
    mark.setAttribute('visibility', 'visible');
    mark.firstChild.setAttribute('x1', x); mark.firstChild.setAttribute('x2', x);
    mark.lastChild.setAttribute('cx', x); mark.lastChild.setAttribute('cy', y);
    const box = $('chart').getBoundingClientRect();
    const avg = String(+p.avg.toFixed(1));
    Tip.show(box.left + x, box.top + y, view.mode === 'day'
      ? [p.scores.length > 1 ? `Average ${avg}` : `Score ${avg}`, ...(p.scores.length > 1 ? [`${plural(p.scores.length, 'drill')}, best ${Math.max(...p.scores)}`] : []), fullDay(p.x)]
      : [`Score ${p.scores[0]}`, `Average of last 5: ${avg}`, `Drill ${p.x}, ${fullDay(Core.dayNum(p.day))}`]);
  }

  // ---------- everything under the filters shares one slice of runs ----------

  const keyOf = (r) => Core.drillKey(r.dur, r.cfg);

  function drawSlice(all) {
    $('slice').hidden = !all.length;
    if (!all.length) { $('finding').textContent = 'Your scores will be graphed here.'; return; }

    const kinds = new Map();
    for (const r of Core.byTime(all).reverse()) { const k = keyOf(r); kinds.set(k, { r, n: (kinds.get(k)?.n || 0) + 1 }); }
    if (!kinds.has(view.drill)) view.drill = kinds.keys().next().value; // the one played last
    $('f-drill').replaceChildren(...[...kinds].map(([k, { r, n }]) => h('option', { value: k, selected: k === view.drill }, `${Core.drillLabel(r.dur, r.cfg)} (${n})`)));

    const from = view.range === 'all' ? -Infinity : Core.dayNum(today()) - Number(view.range) + 1;
    const runs = all.filter((r) => keyOf(r) === view.drill && Core.dayNum(r.day) >= from);
    const t = Core.trend(runs);
    const move = t && (t.change > 0 ? `up ${t.change} from` : t.change < 0 ? `down ${-t.change} from` : 'the same as');
    $('finding').textContent = t
      ? `Your last ${t.k} drills average ${t.late}, ${move} your first ${t.k}${view.range === 'all' ? '' : ' in this period'}.`
      : runs.length ? `Finish ${plural(4 - runs.length, 'more drill')} to see your trend.` : 'Nothing in this period yet.';

    // A day or two of drills would be a single column of dots, so start with one step per drill.
    if (!view.modeChosen) {
      view.mode = new Set(runs.map((r) => r.day)).size < 3 ? 'drill' : 'day';
      $(`f-mode-${view.mode}`).checked = true;
    }
    $('legend').replaceChildren(h('span', null, h('i'), 'Each drill'), h('span', null, h('u'), view.mode === 'day' ? 'Average for the day' : 'Average of the last 5 drills'));
    points = Core.series(runs, view.mode);
    drawChart();

    $('speed').replaceChildren(runs.length ? speedBars(runs) : 'No answers in this period.');
    const list = Core.byTime(runs).reverse();
    $('rows').replaceChildren(...list.slice(0, view.rows).map((r) => h('tr', null,
      h('td', null, whenText.format(new Date(r.at))), h('td', null, String(r.score)), h('td', null, (r.score / (r.dur / 60)).toFixed(1)),
      h('td', null, h('button', { type: 'button', class: 'link', onclick: () => remove(r) }, 'Remove')))));
    $('more').hidden = list.length <= view.rows;
    $('more').textContent = `Show all ${list.length}`;
  }

  function remove(r) {
    Store.remove(r);
    toast(`Removed the score of ${r.score}.`, 'Undo', () => Store.add(r));
  }

  // ---------- backup ----------

  async function exportAll() {
    const text = JSON.stringify({ app: 'arithmetic-drill', version: 1, runs: Core.byTime(Store.all()) }, null, 1);
    const filename = `arithmetic-drill-${today()}.json`;
    if (self.claude?.use) {
      const downloads = await claude.use('downloads');
      if (!downloads) return toast('Downloads aren’t available here.');
      try { await downloads.save({ filename, data: text }); } catch { toast('The file wasn’t saved.'); }
      return;
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    h('a', { href: url, download: filename }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function importFile(file) {
    let list;
    try { list = JSON.parse(await file.text()).runs; } catch { /* handled below */ }
    if (!Array.isArray(list)) return toast('That file isn’t an exported drill history.');
    const fresh = list.map(Core.clean).filter((r) => r && !Store.has(r.id));
    Store.addMany(fresh);
    toast(fresh.length ? `Added ${plural(fresh.length, 'drill')}.` : 'Nothing new in that file.');
  }

  const SAVED = {
    local: 'Your history is saved in this browser.',
    connecting: 'Loading your saved history…',
    synced: 'Your history is saved privately to your account.',
    memory: 'This browser is blocking storage, so your history will be lost when you close the page.',
  };

  function render() {
    if ($('page-progress').hidden) return;
    Tip.hide();
    const runs = Store.all();
    drawStreak(runs);
    drawMatrix(runs);
    drawSlice(runs);
    $('saved').textContent = SAVED[Store.status] || (Store.unsent ? `${plural(Store.unsent, 'change')} saved in this browser, waiting to sync.` : 'Can’t reach your saved history right now. This may be out of date.');
    $('export').hidden = !runs.length;
  }

  // ---------- wiring ----------

  function seg(id, options, key) {
    $(id).append(...options.map(([v, text]) => h('label', null, h('input', { type: 'radio', name: id, id: `${id}-${v}`, value: v, checked: view[key] === v }), h('span', null, text))));
    $(id).addEventListener('change', (e) => { view[key] = e.target.value; view.rows = 10; render(); });
  }

  // Shared by the matrix and the graph: hover, tap, arrow keys, and leaving.
  function explore(box, hit, move, clear) {
    for (const type of ['pointermove', 'pointerdown']) box.addEventListener(type, (e) => { const i = hit(e); if (i >= 0) move(i); else clear(); });
    box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') clear(); });
    box.addEventListener('blur', clear);
  }

  function init() {
    seg('f-range', RANGES, 'range');
    seg('f-mode', MODES, 'mode');
    $('f-mode').addEventListener('change', () => { view.modeChosen = true; }, true);
    $('f-drill').addEventListener('change', (e) => { view.drill = e.target.value; view.rows = 10; render(); });
    $('more').addEventListener('click', () => { view.rows = Infinity; render(); });
    $('older').addEventListener('click', () => { view.back += 53; render(); });
    $('newer').addEventListener('click', () => { view.back -= 53; render(); });
    $('export').addEventListener('click', exportAll);
    $('import').addEventListener('click', () => $('import-file').click());
    $('import-file').addEventListener('change', (e) => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ''; });
    $('matrix-key').append(...['0', '1', '2', '3–4', '5+'].map((t, i) => h('li', null, h('i', { class: `l${i}` }), t)));

    explore($('weeks'), (e) => Number(e.target.dataset.i ?? -1), point, () => point(-1));
    $('weeks').addEventListener('keydown', (e) => {
      const by = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!by) return;
      e.preventDefault();
      const now = cells.findLastIndex((c) => !c.future);
      const i = active < 0 ? now : Math.min(now, Math.max(0, active + by));
      spots[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      point(i);
    });

    explore($('chart'), (e) => {
      if (!place) return -1;
      const x = e.clientX - $('chart').getBoundingClientRect().left;
      let best = 0;
      points.forEach((p, i) => { if (Math.abs(place(p)[0] - x) < Math.abs(place(points[best])[0] - x)) best = i; });
      return best;
    }, pick, () => pick(-1));
    $('chart').addEventListener('keydown', (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by || !points.length) return;
      e.preventDefault();
      pick(picked < 0 ? points.length - 1 : Math.min(points.length - 1, Math.max(0, picked + by)));
    });

    let width = 0;
    const resize = new ResizeObserver(() => { const w = $('chart').clientWidth; if (w && w !== width) { width = w; drawChart(); } });
    resize.observe($('chart'));
    addEventListener('scroll', Tip.hide, { passive: true });
    // Left open overnight, the page should know that it's a new day.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
    Store.onChange(render);
  }

  return { init, render };
})();
