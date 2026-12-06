import { db } from "./db";

export type Task = {
  id: number;
  name: string;
  unit: string;
  color: string;
  archived: number;
  created_at: number;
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

export type ActiveTimer = { task_id: number; started_at: number } | null;

const DAY = 86_400_000;

export function listTasks(includeArchived = false): Task[] {
  return db()
    .prepare(`SELECT * FROM tasks ${includeArchived ? "" : "WHERE archived = 0"} ORDER BY name`)
    .all() as Task[];
}

export function getActiveTimer(): ActiveTimer {
  return (db().prepare("SELECT task_id, started_at FROM active_timer WHERE id = 1").get() as ActiveTimer) ?? null;
}

export function recentLogs(limit = 15): Log[] {
  return db()
    .prepare(
      `SELECT l.*, t.name AS task_name, t.unit, t.color
       FROM task_logs l JOIN tasks t ON t.id = l.task_id
       ORDER BY l.started_at DESC LIMIT ?`,
    )
    .all(limit) as Log[];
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
