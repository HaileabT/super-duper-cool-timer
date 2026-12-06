import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";

const globalForDb = globalThis as unknown as { __htimerDb?: DatabaseSync };

function open(): DatabaseSync {
  const dir = path.join(process.cwd(), "data");
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, "htimer.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS tasks (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      unit       TEXT NOT NULL DEFAULT '',   -- what progress is measured in: pages, km, problems... '' = time only
      color      TEXT NOT NULL DEFAULT '#6366f1',
      archived   INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL            -- unix ms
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
      started_at INTEGER NOT NULL
    );
  `);
  return db;
}

export function db(): DatabaseSync {
  return (globalForDb.__htimerDb ??= open());
}
