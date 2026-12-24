# Arithmetic drill

A timed mental arithmetic game in the style of Zetamac, with a daily streak and a progress graph.
Plain HTML, CSS and JavaScript: no build step and nothing to install.

## Run it

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` directly works too, but browsers keep
history separately for each address, so pick one way and stick with it.

## How it works

- **Drill:** choose operations, number ranges and a time (30 seconds to 10 minutes; 2 minutes by
  default). The next problem appears as soon as the answer is right. Esc ends a drill without saving it.
- **Streak:** any finished drill with at least one right answer fills in that day. A streak ends once
  a whole day is missed.
- **Graph:** compares only drills with the same time and settings, since other scores aren't comparable.
- **History:** saved in this browser. Export and import are at the bottom of the progress page. When
  hosted as a Claude artifact, it is saved to each viewer's private storage instead.

## Files

| File | What it holds |
|---|---|
| `js/core.js` | Problems, streaks and graph data; no page code |
| `js/store.js` | Saving and syncing history |
| `js/drill.js` | Settings, game and result |
| `js/progress.js` | Habit matrix, graph and history table |
| `js/dom.js`, `js/main.js` | Helpers and page switching |

Run the tests with `node --test`.
