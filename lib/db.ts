import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";

// Bump when open() changes the schema: the dev server keeps this handle across hot reloads,
// so without a new key it would keep using a connection that skipped the new migration.
const SCHEMA_VERSION = 3;
const globalForDb = globalThis as unknown as { __htimerDb?: { v: number; conn: DatabaseSync } };

function open(): DatabaseSync {
  // HTIMER_DB lets you point the app at another file (e.g. a demo database)
  const file = path.resolve(process.cwd(), process.env.HTIMER_DB ?? "data/htimer.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS tasks (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      unit       TEXT NOT NULL DEFAULT '',   -- what progress is measured in: pages, km, problems... '' = time only
      color      TEXT NOT NULL DEFAULT '#6366f1',
      archived   INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,           -- unix ms
      target_amount REAL,                    -- optional total completion amount, in unit (e.g. 400 pages)
      goal_min   INTEGER                     -- optional session time goal in minutes; rings when reached
    );

    CREATE TABLE IF NOT EXISTS task_logs (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id      INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      started_at   INTEGER NOT NULL,         -- unix ms
      ended_at     INTEGER NOT NULL,         -- unix ms
      duration_sec INTEGER NOT NULL,
      progress     REAL NOT NULL DEFAULT 0,  -- amount in the task's unit made during this session
      note         TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_logs_task ON task_logs(task_id, started_at);
    CREATE INDEX IF NOT EXISTS idx_logs_started ON task_logs(started_at);

    -- at most one running timer; survives reloads
    CREATE TABLE IF NOT EXISTS active_timer (
      id         INTEGER PRIMARY KEY CHECK (id = 1),
      task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      started_at INTEGER NOT NULL,
      goal_sec   INTEGER                     -- goal for this run (copied from task, extendable)
    );
  `);
  // migrate databases created before these columns existed
  const addCol = (table: string, col: string, ddl: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
  };
  addCol("tasks", "target_amount", "REAL");
  addCol("tasks", "goal_min", "INTEGER");
  addCol("active_timer", "goal_sec", "INTEGER");
  addCol("active_timer", "paused_at", "INTEGER");               // unix ms while paused, else NULL
  addCol("active_timer", "paused_ms", "INTEGER NOT NULL DEFAULT 0"); // total time spent paused in earlier pauses
  return db;
}

export function db(): DatabaseSync {
  if (globalForDb.__htimerDb?.v !== SCHEMA_VERSION) {
    globalForDb.__htimerDb?.conn.close();
    globalForDb.__htimerDb = { v: SCHEMA_VERSION, conn: open() };
  }
  return globalForDb.__htimerDb.conn;
}
