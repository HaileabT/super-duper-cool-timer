"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { searchLogs, type HistoryPage, type HistoryQuery } from "@/lib/queries";

// longest allowed session goal: 12 hours
const MAX_GOAL_MIN = 720;
const goalToSec = (m: number | null) => (m && m > 0 ? Math.round(Math.min(m, MAX_GOAL_MIN) * 60) : null);

function refresh() {
  revalidatePath("/", "layout");
}

function optNum(v: FormDataEntryValue | null): number | null {
  const n = Number(v);
  return v !== null && String(v).trim() !== "" && Number.isFinite(n) && n > 0 ? n : null;
}

function taskFields(formData: FormData) {
  const unit = String(formData.get("unit") ?? "").trim();
  return {
    name: String(formData.get("name") ?? "").trim(),
    unit,
    color: String(formData.get("color") ?? "#9aa7b5"),
    // a completion amount only makes sense when there is a unit
    target: unit ? optNum(formData.get("target_amount")) : null,
  };
}

export async function createTask(formData: FormData) {
  const f = taskFields(formData);
  if (!f.name) return;
  db()
    .prepare("INSERT INTO tasks (name, unit, color, created_at, target_amount) VALUES (?, ?, ?, ?, ?)")
    .run(f.name, f.unit, f.color, Date.now(), f.target);
  refresh();
}

export async function updateTask(formData: FormData) {
  const f = taskFields(formData);
  if (!f.name) return;
  db()
    .prepare("UPDATE tasks SET name = ?, unit = ?, color = ?, target_amount = ? WHERE id = ?")
    .run(f.name, f.unit, f.color, f.target, Number(formData.get("id")));
  refresh();
}

export async function archiveTask(formData: FormData) {
  const id = Number(formData.get("id"));
  const archived = Number(formData.get("archived")) ? 1 : 0;
  db().prepare("UPDATE tasks SET archived = ? WHERE id = ?").run(archived, id);
  refresh();
}

/** goalMin: this session's time goal in minutes (null = no goal) */
export async function startTimer(taskId: number, goalMin: number | null) {
  // only one timer at a time; ignore if already running
  const goalSec = goalToSec(goalMin);
  db()
    .prepare("INSERT OR IGNORE INTO active_timer (id, task_id, started_at, goal_sec) VALUES (1, ?, ?, ?)")
    .run(taskId, Date.now(), goalSec);
  refresh();
}

/** set (or clear with null) the running session's goal, as total minutes from its start */
export async function setGoal(goalMin: number | null) {
  db()
    .prepare("UPDATE active_timer SET goal_sec = ? WHERE id = 1")
    .run(goalToSec(goalMin));
  refresh();
}

/** pause the running timer; the clock stops until resumeTimer */
export async function pauseTimer() {
  db().prepare("UPDATE active_timer SET paused_at = ? WHERE id = 1 AND paused_at IS NULL").run(Date.now());
  refresh();
}

export async function resumeTimer() {
  db()
    .prepare("UPDATE active_timer SET paused_ms = paused_ms + (? - paused_at), paused_at = NULL WHERE id = 1 AND paused_at IS NOT NULL")
    .run(Date.now());
  refresh();
}

/** snooze: push the running timer's goal out by `addSec` from the elapsed (unpaused) time */
export async function extendGoal(addSec: number) {
  db()
    .prepare("UPDATE active_timer SET goal_sec = CAST((COALESCE(paused_at, ?) - started_at - paused_ms) / 1000 AS INTEGER) + ? WHERE id = 1")
    .run(Date.now(), Math.max(1, Math.round(addSec)));
  refresh();
}

export async function stopTimer(progress: number, note: string) {
  const d = db();
  const active = d.prepare("SELECT task_id, started_at, paused_at, paused_ms FROM active_timer WHERE id = 1").get() as
    | { task_id: number; started_at: number; paused_at: number | null; paused_ms: number }
    | undefined;
  if (!active) return;
  const end = Date.now();
  const p = Number.isFinite(progress) && progress > 0 ? progress : 0;
  d.prepare(
    `INSERT INTO task_logs (task_id, started_at, ended_at, duration_sec, progress, note)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(active.task_id, active.started_at, end, Math.round(((active.paused_at ?? end) - active.started_at - active.paused_ms) / 1000), p, note.trim());
  d.prepare("DELETE FROM active_timer WHERE id = 1").run();
  refresh();
}

export async function discardTimer() {
  db().prepare("DELETE FROM active_timer WHERE id = 1").run();
  refresh();
}

export async function deleteLog(formData: FormData) {
  db().prepare("DELETE FROM task_logs WHERE id = ?").run(Number(formData.get("id")));
  refresh();
}

/** filtered, paged session history for the History dialog */
export async function fetchHistory(h: HistoryQuery): Promise<HistoryPage> {
  return searchLogs(h);
}
