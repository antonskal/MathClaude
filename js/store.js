// Drill history. Always written to this browser first; when the page is hosted on claude.ai it
// also syncs to the viewer's own private rows, one document per day: {runs: {id: run or null}}.
const Store = (() => {
  const KEY = 'arithmetic-drill:v1:';
  let bucket = 'local';
  let runs = new Map();
  let pending = new Map(); // id -> {day, val}; val null means removed
  let col = null;          // remote collection, once connected
  let flushing = false;
  let status = 'local';    // local | connecting | synced | unsynced | memory
  const listeners = [];

  const emit = () => listeners.forEach((f) => f());

  function read(name) {
    const out = { runs: new Map(), pending: new Map() };
    try {
      const raw = JSON.parse(localStorage.getItem(KEY + name) || 'null') || {};
      for (const r of raw.runs || []) { const c = Core.clean(r); if (c) out.runs.set(c.id, c); }
      for (const [id, p] of raw.pending || []) out.pending.set(id, { day: p.day, val: p.val && Core.clean(p.val) });
    } catch { /* unreadable or blocked storage: start empty */ }
    return out;
  }
  function save() {
    try {
      localStorage.setItem(KEY + bucket, JSON.stringify({ runs: [...runs.values()], pending: [...pending] }));
    } catch { if (!col) status = 'memory'; }
  }

  function change(list) { // [{day, id, val}]
    for (const { day, id, val } of list) {
      if (val) runs.set(id, val); else runs.delete(id);
      if (status !== 'local' && status !== 'memory') pending.set(id, { day, val });
    }
    save(); emit(); flush();
  }

  // Merges one run into its day, so two devices on the same day don't overwrite each other.
  async function push(day, id, val) {
    const ref = col.doc(day);
    const body = { runs: { [id]: val } };
    try { await ref.update(body); }
    catch (e) {
      if (e?.code !== 'invalid_argument' || (await ref.get()).exists) throw e;
      await ref.set(body);
    }
  }
  async function flush() {
    if (!col || flushing) return;
    flushing = true;
    try {
      while (pending.size) {
        const [id, p] = pending.entries().next().value;
        await push(p.day, id, p.val);
        if (pending.get(id) === p) pending.delete(id);
        save();
      }
      if (status === 'unsynced') status = 'synced';
    } catch { status = 'unsynced'; }
    flushing = false;
    emit();
  }

  function receive(snap) {
    const next = new Map();
    for (const doc of snap.docs) {
      for (const r of Object.values(doc.data()?.runs || {})) { const c = Core.clean(r); if (c) next.set(c.id, c); }
    }
    // A cached view may be missing rows, so it can only add.
    if (snap.metadata.fromCache) for (const [id, r] of runs) next.set(id, r);
    for (const [id, p] of pending) if (p.val) next.set(id, p.val); else next.delete(id);
    runs = next;
    if (!snap.metadata.fromCache) status = 'synced';
    save(); emit(); flush();
  }

  async function connect() {
    if (!self.claude?.use) return;
    status = 'connecting'; emit();
    const slow = setTimeout(() => { if (status === 'connecting') { status = 'unsynced'; emit(); } }, 10000);
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]).catch(() => []);
    const id = db && user ? await user.id() : null;
    if (!id) { clearTimeout(slow); status = 'local'; pending.clear(); save(); emit(); return; }

    // Drills finished before the account was known move into this person's copy.
    const early = runs;
    const mine = read(id);
    try { localStorage.removeItem(KEY + 'local'); } catch { /* nothing stored */ }
    bucket = id; runs = mine.runs; pending = mine.pending;
    for (const r of early.values()) { runs.set(r.id, r); pending.set(r.id, { day: r.day, val: r }); }
    col = db.collection(`data/users/${id}`);
    save(); emit();
    col.onSnapshot((s) => { clearTimeout(slow); receive(s); }, () => { clearTimeout(slow); status = 'unsynced'; emit(); });
  }

  addEventListener('storage', (e) => { // another tab saved something
    if (e.key !== KEY + bucket || col) return;
    runs = read(bucket).runs; emit();
  });
  addEventListener('online', flush);

  return {
    start() { runs = read(bucket).runs; connect(); },
    onChange: (f) => listeners.push(f),
    all: () => [...runs.values()],
    has: (id) => runs.has(id),
    add: (r) => change([{ day: r.day, id: r.id, val: r }]),
    addMany: (rs) => change(rs.map((r) => ({ day: r.day, id: r.id, val: r }))),
    remove: (r) => change([{ day: r.day, id: r.id, val: null }]),
    get status() { return status; },
    get unsent() { return pending.size; },
    newId: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8).padEnd(6, '0'),
    getSettings() { try { return JSON.parse(localStorage.getItem(KEY + 'settings')); } catch { return null; } },
    setSettings(s) { try { localStorage.setItem(KEY + 'settings', JSON.stringify(s)); } catch { /* not remembered */ } },
  };
})();
