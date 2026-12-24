// Small DOM helpers. Text always goes in as text nodes, never as markup.
const $ = (id) => document.getElementById(id);

function fill(node, props, kids) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'style') node.style.cssText = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.flat().filter((c) => c != null && c !== false));
  return node;
}
const h = (tag, props, ...kids) => fill(document.createElement(tag), props, kids);
const svg = (tag, props, ...kids) => fill(document.createElementNS('http://www.w3.org/2000/svg', tag), props, kids);

const Tip = {
  // `lines` puts the value first, then its context. x and y are viewport pixels.
  show(x, y, lines) {
    const tip = $('tip');
    tip.replaceChildren(...lines.map((t, i) => h(i ? 'span' : 'b', null, t)));
    tip.hidden = false;
    const w = tip.offsetWidth, ht = tip.offsetHeight;
    const top = y - ht - 12;
    tip.style.left = `${Math.min(Math.max(8, x - w / 2), document.documentElement.clientWidth - w - 8)}px`;
    tip.style.top = `${top < 8 ? y + 20 : top}px`;
  },
  hide() { $('tip').hidden = true; },
};

let toastTimer;
function toast(text, action, run) {
  const box = $('toast');
  box.replaceChildren(text);
  if (action) box.append(h('button', { type: 'button', onclick: () => { box.hidden = true; run(); } }, action));
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, action ? 8000 : 4000);
}

// Seconds-per-answer bars, used on the result sheet and on the progress page.
function speedBars(runs) {
  const rows = Core.opSpeed(runs);
  const max = Math.max(...rows.map((r) => r.seconds));
  return h('ul', { class: 'bars' }, rows.map((r) => h('li', { class: `c-${r.id}` },
    h('span', null, r.name),
    h('i', null, h('u', { style: `width:${Math.max(2, (r.seconds / max) * 100)}%` })),
    h('b', null, `${r.seconds.toFixed(1)} s`))));
}
