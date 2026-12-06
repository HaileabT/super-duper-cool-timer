import { db } from "./db";

/** node:sqlite rows have a null prototype; Next can't pass those to client components */
const plain = <T>(rows: unknown[]): T[] => rows.map((r) => ({ ...(r as object) })) as T[];

export type Task = {
  id: number;
  name: string;
  unit: string;
  color: string;
  archived: number;
  created_at: number;
  target_amount: number | null;
  goal_min: number | null;
};

export type Log = {
  id: number;
  task_id: number;
  started_at: number;
  ended_at: number;
  duration_sec: number;
  progress: number;
  note: string;
  task_name: string;
  unit: string;
  color: string;
};

export type ActiveTimer = {
  task_id: number;
  started_at: number;
  goal_sec: number | null;
  paused_at: number | null; // set while paused
  paused_ms: number; // time spent in earlier pauses; elapsed = (paused_at ?? now) - started_at - paused_ms
} | null;

const DAY = 86_400_000;

export function listTasks(includeArchived = false): Task[] {
  return plain<Task>(
    db()
      .prepare(`SELECT * FROM tasks ${includeArchived ? "" : "WHERE archived = 0"} ORDER BY name`)
      .all(),
  );
}

export function getActiveTimer(): ActiveTimer {
  const row = db().prepare("SELECT task_id, started_at, goal_sec, paused_at, paused_ms FROM active_timer WHERE id = 1").get();
  return row ? ({ ...row } as NonNullable<ActiveTimer>) : null;
}

export function recentLogs(limit = 15): Log[] {
  return plain<Log>(
    db()
      .prepare(
        `SELECT l.*, t.name AS task_name, t.unit, t.color
         FROM task_logs l JOIN tasks t ON t.id = l.task_id
         ORDER BY l.started_at DESC LIMIT ?`,
      )
      .all(limit),
  );
}

/** local-date key (YYYY-MM-DD) for a unix-ms timestamp */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function startOfToday(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export type TaskStats = {
  task: Task;
  sessions: number;
  totalSec: number;
  totalProgress: number;
  /** progress per hour across all sessions */
  rate: number | null;
  avgSessionSec: number;
  activeDays: number;
  /** current run of consecutive days (ending today or yesterday) with a session */
  streak: number;
  lastAt: number | null;
  /** hours of work left at the current pace, if the task has a target and a pace */
  etaHours: number | null;
  /** progress/hour for each of the last sessions, oldest first (for a sparkline) */
  paceTrend: number[];
};

export type Stats = {
  todaySec: number;
  weekSec: number;
  totalSec: number;
  totalSessions: number;
  overallStreak: number;
  longestStreak: number;
  /** last 30 days, oldest first */
  daily: { day: string; sec: number; byTask: Record<number, number> }[];
  consistency30: number; // fraction of last 30 days with at least one session
  weekday: number[]; // seconds by weekday, Mon..Sun
  hourOfDay: number[]; // seconds by start hour 0..23
  tasks: TaskStats[];
};

function streaks(days: Set<string>): { current: number; longest: number } {
  const sorted = [...days].sort();
  let longest = 0;
  let run = 0;
  let prev: number | null = null;
  for (const k of sorted) {
    const t = new Date(k + "T00:00:00").getTime();
    run = prev !== null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = t;
  }
  // current: walk back from today (or yesterday if nothing logged yet today)
  let cur = 0;
  let cursor = startOfToday();
  if (!days.has(dayKey(cursor))) cursor -= DAY;
  while (days.has(dayKey(cursor))) {
    cur++;
    cursor -= DAY;
  }
  return { current: cur, longest };
}

export function computeStats(): Stats {
  const logs = db()
    .prepare("SELECT task_id, started_at, duration_sec, progress FROM task_logs ORDER BY started_at")
    .all() as Pick<Log, "task_id" | "started_at" | "duration_sec" | "progress">[];
  const tasks = listTasks(true);

  const today0 = startOfToday();
  const weekStart = today0 - 6 * DAY;

  const daily = Array.from({ length: 30 }, (_, i) => ({
    day: dayKey(today0 - (29 - i) * DAY),
    sec: 0,
    byTask: {} as Record<number, number>,
  }));
  const dailyIdx = new Map(daily.map((d, i) => [d.day, i]));

  const weekday = Array(7).fill(0);
  const hourOfDay = Array(24).fill(0);
  const allDays = new Set<string>();
  let todaySec = 0,
    weekSec = 0,
    totalSec = 0;

  const per = new Map<number, typeof logs>();
  for (const l of logs) {
    totalSec += l.duration_sec;
    if (l.started_at >= today0) todaySec += l.duration_sec;
    if (l.started_at >= weekStart) weekSec += l.duration_sec;
    const k = dayKey(l.started_at);
    allDays.add(k);
    const d = new Date(l.started_at);
    weekday[(d.getDay() + 6) % 7] += l.duration_sec;
    hourOfDay[d.getHours()] += l.duration_sec;
    const i = dailyIdx.get(k);
    if (i !== undefined) {
      daily[i].sec += l.duration_sec;
      daily[i].byTask[l.task_id] = (daily[i].byTask[l.task_id] ?? 0) + l.duration_sec;
    }
    if (!per.has(l.task_id)) per.set(l.task_id, []);
    per.get(l.task_id)!.push(l);
  }

  const taskStats: TaskStats[] = tasks.map((task) => {
    const ls = per.get(task.id) ?? [];
    const sec = ls.reduce((a, l) => a + l.duration_sec, 0);
    const prog = ls.reduce((a, l) => a + l.progress, 0);
    const days = new Set(ls.map((l) => dayKey(l.started_at)));
    return {
      task,
      sessions: ls.length,
      totalSec: sec,
      totalProgress: prog,
      rate: task.unit && sec > 0 ? prog / (sec / 3600) : null,
      avgSessionSec: ls.length ? sec / ls.length : 0,
      activeDays: days.size,
      streak: streaks(days).current,
      lastAt: ls.length ? ls[ls.length - 1].started_at : null,
      etaHours:
        task.target_amount && task.unit && sec > 0 && prog > 0 && prog < task.target_amount
          ? (task.target_amount - prog) / (prog / (sec / 3600))
          : null,
      paceTrend: task.unit
        ? ls.filter((l) => l.duration_sec > 0).slice(-20).map((l) => l.progress / (l.duration_sec / 3600))
        : [],
    };
  });

  const s = streaks(allDays);
  return {
    todaySec,
    weekSec,
    totalSec,
    totalSessions: logs.length,
    overallStreak: s.current,
    longestStreak: s.longest,
    daily,
    consistency30: daily.filter((d) => d.sec > 0).length / 30,
    weekday,
    hourOfDay,
    tasks: taskStats.sort((a, b) => b.totalSec - a.totalSec),
  };
}

export function fmtDuration(sec: number): string {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m) return `${m}m`;
  return `${sec}s`;
}

export function fmtNum(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** lifetime progress/time per task, for completion bars */
export function taskTotals(): Record<number, { progress: number; sec: number }> {
  const rows = db()
    .prepare("SELECT task_id, SUM(progress) AS progress, SUM(duration_sec) AS sec FROM task_logs GROUP BY task_id")
    .all() as { task_id: number; progress: number; sec: number }[];
  return Object.fromEntries(rows.map((r) => [r.task_id, { progress: r.progress, sec: r.sec }]));
}

/* ───────────────────────── filtered stats (task + date range) ───────────────────────── */

export type Stack = Record<number, number>; // task id -> seconds

export type RangeStats = {
  tasks: Task[]; // the tasks included, for legends/colours
  fromDay: string;
  toDay: string;
  spanDays: number;
  weekly: boolean; // buckets are weeks when the range is long
  buckets: { label: string; stack: Stack }[];
  weekday: Stack[]; // Mon..Sun
  hourOfDay: Stack[]; // 0..23
  heat: { day: string; sec: number; inRange: boolean }[]; // column-major: week by week, Mon..Sun
  totalSec: number;
  prevSec: number | null; // same-length period just before; null for "all time"
  sessions: number;
  activeDays: number;
  avgPerActiveDay: number;
  bestDay: { day: string; sec: number } | null;
  longestSessionSec: number;
  streak: number;
  longestStreak: number;
  rows: {
    task: Task;
    sessions: number;
    sec: number;
    progress: number; // in range
    lifetimeProgress: number; // for completion vs target
    rate: number | null;
    avgSessionSec: number;
    activeDays: number;
    streak: number;
    etaHours: number | null;
    paceTrend: number[];
  }[];
};

const addDays = (ms: number, n: number) => {
  const d = new Date(ms);
  d.setDate(d.getDate() + n);
  return d.getTime();
};
const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const daysBetween = (a: number, b: number) => Math.round((b - a) / DAY);
function parseDay(s?: string): number | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = new Date(s + "T00:00:00").getTime();
  return Number.isNaN(t) ? null : t;
}

export function computeRangeStats(q: { tasks?: string; range?: string; from?: string; to?: string }): RangeStats {
  const allTasks = listTasks(true);
  const ids = (q.tasks ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const selected = ids.length ? allTasks.filter((t) => ids.includes(t.id)) : allTasks;
  const selIds = new Set(selected.map((t) => t.id));

  type L = { task_id: number; started_at: number; duration_sec: number; progress: number };
  const logs = (
    db().prepare("SELECT task_id, started_at, duration_sec, progress FROM task_logs ORDER BY started_at").all() as L[]
  ).filter((l) => selIds.has(l.task_id));

  // resolve the date range to whole local days [from0, to0]
  const today0 = startOfDay(Date.now());
  const cf = parseDay(q.from);
  const ct = parseDay(q.to);
  let from0: number, to0: number;
  let isAll = false;
  if (cf !== null || ct !== null) {
    to0 = Math.min(ct ?? today0, today0);
    from0 = Math.min(cf ?? addDays(to0, -29), to0);
  } else if (q.range === "all") {
    isAll = true;
    to0 = today0;
    from0 = logs.length ? startOfDay(logs[0].started_at) : addDays(today0, -29);
  } else {
    const n = [7, 30, 90, 365].includes(Number(q.range)) ? Number(q.range) : 30;
    to0 = today0;
    from0 = addDays(today0, -(n - 1));
  }
  const toEnd = addDays(to0, 1);
  const spanDays = daysBetween(from0, to0) + 1;
  const weekly = spanDays > 120;
  const nBuckets = weekly ? Math.ceil(spanDays / 7) : spanDays;

  const buckets = Array.from({ length: nBuckets }, (_, i) => ({
    label: (weekly ? "week of " : "") + dayKey(addDays(from0, i * (weekly ? 7 : 1))),
    stack: {} as Stack,
  }));
  const weekday: Stack[] = Array.from({ length: 7 }, () => ({}));
  const hourOfDay: Stack[] = Array.from({ length: 24 }, () => ({}));
  const add = (s: Stack, id: number, v: number) => (s[id] = (s[id] ?? 0) + v);

  const dayTotals = new Map<string, number>();
  const rangeDays = new Set<string>();
  let totalSec = 0, sessions = 0, longestSessionSec = 0;
  const per = new Map<number, L[]>();
  const lifetimeProg = new Map<number, number>();
  const prevFrom = addDays(from0, -spanDays);
  let prevSec = 0;

  for (const l of logs) {
    lifetimeProg.set(l.task_id, (lifetimeProg.get(l.task_id) ?? 0) + l.progress);
    if (l.started_at >= prevFrom && l.started_at < from0) prevSec += l.duration_sec;
    if (l.started_at < from0 || l.started_at >= toEnd) continue;
    const k = dayKey(l.started_at);
    const d = new Date(l.started_at);
    const bi = Math.min(nBuckets - 1, Math.floor(daysBetween(from0, startOfDay(l.started_at)) / (weekly ? 7 : 1)));
    add(buckets[bi].stack, l.task_id, l.duration_sec);
    add(weekday[(d.getDay() + 6) % 7], l.task_id, l.duration_sec);
    add(hourOfDay[d.getHours()], l.task_id, l.duration_sec);
    dayTotals.set(k, (dayTotals.get(k) ?? 0) + l.duration_sec);
    rangeDays.add(k);
    totalSec += l.duration_sec;
    sessions++;
    longestSessionSec = Math.max(longestSessionSec, l.duration_sec);
    if (!per.has(l.task_id)) per.set(l.task_id, []);
    per.get(l.task_id)!.push(l);
  }

  // heatmap: whole weeks (Mon..Sun), at most the last 53 weeks of the range
  const heatFrom = Math.max(from0, addDays(to0, -(53 * 7 - 1)));
  const gridStart = addDays(heatFrom, -((new Date(heatFrom).getDay() + 6) % 7));
  const heat: RangeStats["heat"] = [];
  for (let t = gridStart; t <= to0 || heat.length % 7 !== 0; t = addDays(t, 1)) {
    const k = dayKey(t);
    heat.push({ day: k, sec: dayTotals.get(k) ?? 0, inRange: t >= heatFrom && t <= to0 });
  }

  const allDays = new Set(logs.map((l) => dayKey(l.started_at)));
  const s = streaks(allDays);
  let bestDay: RangeStats["bestDay"] = null;
  for (const [day, sec] of dayTotals) if (!bestDay || sec > bestDay.sec) bestDay = { day, sec };

  const rows = selected
    .map((task) => {
      const ls = per.get(task.id) ?? [];
      const sec = ls.reduce((a, l) => a + l.duration_sec, 0);
      const progress = ls.reduce((a, l) => a + l.progress, 0);
      const life = lifetimeProg.get(task.id) ?? 0;
      const lifeDays = new Set(logs.filter((l) => l.task_id === task.id).map((l) => dayKey(l.started_at)));
      const pace = ls.filter((l) => l.duration_sec > 0).map((l) => l.progress / (l.duration_sec / 3600));
      // 3-session rolling mean so the sparkline shows direction, not noise
      const smooth = pace.map((_, i) => {
        const w = pace.slice(Math.max(0, i - 2), i + 1);
        return w.reduce((a, b) => a + b, 0) / w.length;
      });
      const rate = task.unit && sec > 0 ? progress / (sec / 3600) : null;
      return {
        task,
        sessions: ls.length,
        sec,
        progress,
        lifetimeProgress: life,
        rate,
        avgSessionSec: ls.length ? sec / ls.length : 0,
        activeDays: new Set(ls.map((l) => dayKey(l.started_at))).size,
        streak: streaks(lifeDays).current,
        etaHours: task.target_amount && rate && life < task.target_amount ? (task.target_amount - life) / rate : null,
        paceTrend: task.unit ? smooth.slice(-24) : [],
      };
    })
    .sort((a, b) => b.sec - a.sec);

  return {
    tasks: selected,
    fromDay: dayKey(from0),
    toDay: dayKey(to0),
    spanDays,
    weekly,
    buckets,
    weekday,
    hourOfDay,
    heat,
    totalSec,
    prevSec: isAll ? null : prevSec,
    sessions,
    activeDays: rangeDays.size,
    avgPerActiveDay: rangeDays.size ? totalSec / rangeDays.size : 0,
    bestDay,
    longestSessionSec,
    streak: s.current,
    longestStreak: s.longest,
    rows,
  };
}

/* ───────────────────────── history search (filters + paging) ───────────────────────── */

export type HistoryQuery = { tasks: number[]; range: string; q: string; offset: number };
export type HistoryPage = { logs: Log[]; total: number; totalSec: number };
const HISTORY_PAGE = 40;

export function searchLogs(h: HistoryQuery): HistoryPage {
  const where: string[] = [];
  const args: (string | number)[] = [];
  const tasks = h.tasks.filter((n) => Number.isInteger(n) && n > 0);
  if (tasks.length) {
    where.push(`l.task_id IN (${tasks.map(() => "?").join(",")})`);
    args.push(...tasks);
  }
  const n = Number(h.range);
  if ([7, 30, 90, 365].includes(n)) {
    where.push("l.started_at >= ?");
    args.push(addDays(startOfDay(Date.now()), -(n - 1)));
  }
  const q = h.q.trim().slice(0, 100);
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
    where.push("(l.note LIKE ? ESCAPE '\\' OR t.name LIKE ? ESCAPE '\\')");
    args.push(like, like);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const from = "FROM task_logs l JOIN tasks t ON t.id = l.task_id";
  const agg = db().prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(l.duration_sec), 0) AS s ${from} ${w}`).get(...args) as {
    n: number;
    s: number;
  };
  const logs = plain<Log>(
    db()
      .prepare(
        `SELECT l.*, t.name AS task_name, t.unit, t.color ${from} ${w}
         ORDER BY l.started_at DESC LIMIT ? OFFSET ?`,
      )
      .all(...args, HISTORY_PAGE, Math.max(0, Math.floor(h.offset))),
  );
  return { logs, total: agg.n, totalSec: agg.s };
}
