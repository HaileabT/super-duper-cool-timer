import { archiveTask, createTask, deleteLog } from "./actions";
import Timer from "./Timer";
import { fmtDuration, fmtNum, getActiveTimer, listTasks, recentLogs } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default function Home() {
  const tasks = listTasks(true);
  const live = tasks.filter((t) => !t.archived);
  const active = getActiveTimer();
  const logs = recentLogs(15);

  return (
    <>
      <Timer tasks={live} active={active} />

      <section className="card">
        <h2>New task</h2>
        <form action={createTask} className="row wrap">
          <input name="name" placeholder="e.g. Read The Brothers Karamazov" required />
          <input name="unit" placeholder="progress unit (pages, km, problems… blank = time only)" />
          <input name="color" type="color" defaultValue="#6366f1" title="Color" />
          <button className="primary">Add</button>
        </form>
      </section>

      <section className="card">
        <h2>Tasks</h2>
        {tasks.length === 0 && <p className="muted">No tasks yet.</p>}
        <ul className="list">
          {tasks.map((t) => (
            <li key={t.id} className={t.archived ? "dim" : ""}>
              <span className="dot" style={{ background: t.color }} />
              <span className="grow">
                {t.name} <span className="muted">{t.unit ? `· ${t.unit}` : "· time only"}</span>
              </span>
              <form action={archiveTask}>
                <input type="hidden" name="id" value={t.id} />
                <input type="hidden" name="archived" value={t.archived ? 0 : 1} />
                <button className="ghost small">{t.archived ? "Restore" : "Archive"}</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>Recent sessions</h2>
        {logs.length === 0 && <p className="muted">Nothing logged yet.</p>}
        <ul className="list">
          {logs.map((l) => (
            <li key={l.id}>
              <span className="dot" style={{ background: l.color }} />
              <span className="grow">
                <strong>{l.task_name}</strong>{" "}
                <span className="muted">
                  {new Date(l.started_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                </span>
                {l.note && <div className="muted small">{l.note}</div>}
              </span>
              <span>
                {fmtDuration(l.duration_sec)}
                {l.unit ? ` · ${fmtNum(l.progress)} ${l.unit}` : ""}
              </span>
              <form action={deleteLog}>
                <input type="hidden" name="id" value={l.id} />
                <button className="ghost small" title="Delete">
                  ✕
                </button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
