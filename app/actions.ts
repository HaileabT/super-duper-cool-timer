"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";

function refresh() {
  revalidatePath("/", "layout");
}

export async function createTask(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const unit = String(formData.get("unit") ?? "").trim();
  const color = String(formData.get("color") ?? "#6366f1");
  db()
    .prepare("INSERT INTO tasks (name, unit, color, created_at) VALUES (?, ?, ?, ?)")
    .run(name, unit, color, Date.now());
  refresh();
}

export async function archiveTask(formData: FormData) {
  const id = Number(formData.get("id"));
  const archived = Number(formData.get("archived")) ? 1 : 0;
  db().prepare("UPDATE tasks SET archived = ? WHERE id = ?").run(archived, id);
  refresh();
}

export async function startTimer(taskId: number) {
  // only one timer at a time; ignore if already running
  db()
    .prepare("INSERT OR IGNORE INTO active_timer (id, task_id, started_at) VALUES (1, ?, ?)")
    .run(taskId, Date.now());
  refresh();
}

export async function stopTimer(progress: number, note: string) {
  const d = db();
  const active = d.prepare("SELECT task_id, started_at FROM active_timer WHERE id = 1").get() as
    | { task_id: number; started_at: number }
    | undefined;
  if (!active) return;
  const end = Date.now();
  const p = Number.isFinite(progress) && progress > 0 ? progress : 0;
  d.prepare(
    `INSERT INTO task_logs (task_id, started_at, ended_at, duration_sec, progress, note)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(active.task_id, active.started_at, end, Math.round((end - active.started_at) / 1000), p, note.trim());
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
