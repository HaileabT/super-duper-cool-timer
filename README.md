# htimer

A timer first, with progress tracking on top. Pick a task, start the clock, and when you stop, say how much you got done in that task's own unit (pages, km, problems…). Every session is logged, and the stats are built from those logs.

Single-page Next.js app, SQLite storage, no accounts, no external services. Everything stays on your machine.

## Quick start

```bash
./start.sh
```

The script detects your desktop, installs dependencies, builds if needed, finds a free port (starting at 3000), starts the app and opens it in your default browser. Options:

| Flag | Effect |
| --- | --- |
| `--dev` | run the dev server instead of the production build |
| `--no-open` | don't open a browser |
| `--port N` | start looking for a free port at N |
| `--link` | add a `~/bin/htimer` command and an app-menu entry (Linux) |

Requirements: **Node 22.5+** (the app uses the built-in `node:sqlite`) and npm.

Manual setup works too:

```bash
npm install
npm run dev          # http://localhost:3000
# or
npm run build && npm start
```

## Using it

- **Tasks** live in the left rail. Tap **+** to add one. A task can have a unit (pages, km…) and an optional total to complete, which feeds completion % and an ETA. Colours label tasks everywhere.
- **Start** a session from the dial. Choose a goal (none, 15/25/45/60 min or a custom value, max 12 h). While running you can nudge the goal by −5/+5/+10 minutes, or clear it.
- **Goal reached**: a sound plays and a banner appears until you silence it. Keep going or finish.
- **Pause** stops the clock. If a timer stays paused for 10 minutes you get a sound, a banner and (if allowed) a browser notification, repeated every 10 minutes.
- **Stop** and enter the progress and an optional note. Paused time is not counted in the session.
- **Discard** drops a session without saving.
- **History** (rail, bottom) lists sessions with task, date-range and text filters; sessions can be deleted.
- **Stats** (rail, bottom) opens a sheet with task and range filters (7D, 30D, 90D, 1Y, All, custom dates): totals with change vs the previous period, stacked time charts, a heatmap, weekday and hour-of-day breakdowns, and a per-task table (share, pace, completion, ETA, pace trend). Filters live in the URL, so views can be bookmarked.
- The speaker button mutes sounds; the corner button toggles browser full screen.

## Data

Everything is stored in a SQLite file at `data/htimer.db` (created on first run, git-ignored). Three tables: `tasks`, `task_logs` and `active_timer` (so a running timer survives reloads). Older databases are migrated automatically on start.

| Env var | Purpose |
| --- | --- |
| `HTIMER_DB` | use another database file instead of `data/htimer.db` |
| `NEXT_DIST_DIR` | use another Next.js build directory (lets two instances run side by side) |

## Demo data

To see the stats with a year of realistic data without touching your real database:

```bash
npm run demo:seed    # (re)creates data/demo.db with deterministic sample data
npm run demo         # serves it on http://localhost:3001
```

`demo:seed --reset` refuses to run against the real database.

## Project layout

```
app/
  page.tsx            home: rail + dial, stats sheet when ?view=stats
  Timer.tsx           the dial, goal and pause handling, sounds
  Manager.tsx         Tasks and History dialogs
  TaskPicker.tsx      multi-select task filter
  Confirm.tsx         in-app confirmation dialog
  stats/              stats sheet, filter rail and charts
  actions.ts          server actions (start/pause/stop, tasks, history)
  chime.ts            sound playback (Web Audio)
lib/
  db.ts               SQLite connection and migrations
  queries.ts          stats and history queries
scripts/seed-demo.ts  demo data generator
public/sfx/           sound effects
start.sh              launcher (installs, builds, starts, opens browser)
```

## Look and feel

Brushed-metal theme: a recessed dial in a steel bezel, a progress arc drawn as thin analog lamps with a filament core and a rim light on the bezel, and engraved-style all-caps lettering in Oxanium inside the dial. Everything animates; `prefers-reduced-motion` turns the motion off.

## Sound credits

`public/sfx` contains Pixabay sound effects (microinteractions), used under the [Pixabay Content License](https://pixabay.com/service/license-summary/): free to use, not CC0, and not to be redistributed on their own. See `public/sfx/NOTICE.txt`.

## Tech

Next.js 16 (App Router, server actions), React 19, TypeScript, SQLite via `node:sqlite`. Plain CSS, no UI library.
