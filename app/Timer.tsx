"use client";

import { useEffect, useState, useTransition } from "react";
import { discardTimer, startTimer, stopTimer } from "./actions";

type T = { id: number; name: string; unit: string; color: string };

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

export default function Timer({
  tasks,
  active,
}: {
  tasks: T[];
  active: { task_id: number; started_at: number } | null;
}) {
  const [taskId, setTaskId] = useState<number | "">(tasks[0]?.id ?? "");
  const [now, setNow] = useState<number | null>(null);
  const [stopping, setStopping] = useState(false);
  const [progress, setProgress] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const i = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(i);
  }, [active]);

  const activeTask = active ? tasks.find((t) => t.id === active.task_id) : undefined;

  if (active) {
    const elapsed = now === null ? 0 : now - active.started_at;
    return (
      <section className="card timer" style={{ borderColor: activeTask?.color }}>
        <div className="muted">{activeTask?.name ?? "Task"}</div>
        <div className="clock" suppressHydrationWarning>
          {clock(elapsed)}
        </div>
        {!stopping ? (
          <div className="row">
            <button className="primary stop" onClick={() => setStopping(true)}>
              Stop
            </button>
            <button className="ghost" disabled={pending} onClick={() => confirm("Discard this session?") && start(() => discardTimer())}>
              Discard
            </button>
          </div>
        ) : (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                await stopTimer(Number(progress) || 0, note);
                setStopping(false);
                setProgress("");
                setNote("");
              });
            }}
          >
            {activeTask?.unit ? (
              <label>
                Progress made ({activeTask.unit})
                <input
                  autoFocus
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  value={progress}
                  onChange={(e) => setProgress(e.target.value)}
                  placeholder="0"
                />
              </label>
            ) : null}
            <label>
              Note (optional)
              <input value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="row">
              <button className="primary" disabled={pending}>
                Save session
              </button>
              <button type="button" className="ghost" onClick={() => setStopping(false)}>
                Keep running
              </button>
            </div>
          </form>
        )}
      </section>
    );
  }

  return (
    <section className="card timer">
      <div className="clock idle">00:00:00</div>
      {tasks.length ? (
        <div className="row">
          <select value={taskId} onChange={(e) => setTaskId(Number(e.target.value))}>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.unit ? ` (${t.unit})` : ""}
              </option>
            ))}
          </select>
          <button className="primary" disabled={pending || taskId === ""} onClick={() => start(() => startTimer(Number(taskId)))}>
            Start
          </button>
        </div>
      ) : (
        <p className="muted">Create a task below to get started.</p>
      )}
    </section>
  );
}
