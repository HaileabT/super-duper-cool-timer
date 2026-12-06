"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import Collapse from "./Collapse";
import { useConfirm } from "./Confirm";
import { archiveTask, createTask, deleteLog, fetchHistory, updateTask } from "./actions";
import TaskPicker from "./TaskPicker";
import { Close, Trash } from "./Icons";

type Task = {
  id: number; name: string; unit: string; color: string; archived: number;
  target_amount: number | null;
};
type Log = {
  id: number; started_at: number; duration_sec: number; progress: number; note: string;
  task_name: string; unit: string; color: string;
};
type Totals = Record<number, { progress: number; sec: number }>;

const SWATCHES = ["#9aa7b5", "#d08a5a", "#d4b25c", "#4fb3a9", "#e0634a", "#5b8def", "#9b7be0", "#9bcf53"];

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const dur = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : m ? `${m}m` : `${s}s`;
};
const accent = (c: string) => ({ "--accent": c }) as React.CSSProperties;

function dayLabel(ms: number) {
  const d = new Date(ms);
  const t = new Date();
  const k = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  if (k(d) === k(t)) return "Today";
  t.setDate(t.getDate() - 1);
  if (k(d) === k(t)) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

function Dialog({ title, sub, open, onClose, toolbar, children }: { title: string; sub?: string; open: boolean; onClose: () => void; toolbar?: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [smooth, setSmooth] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // The dialog is as tall as its content, which changes with filters. CSS can't transition
  // height:auto, so the body's height is measured from its content and set explicitly; the
  // CSS transition on it does the animating. The first fit after opening is not animated.
  useEffect(() => {
    const d = ref.current, body = bodyRef.current, inner = innerRef.current;
    if (!open || !d || !body || !inner) return;
    setSmooth(false);
    const fit = () => {
      const h = inner.offsetHeight;
      if (!h) return;
      const cs = getComputedStyle(body);
      const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const dialogMax = Math.min(window.innerHeight * 0.86, 760);
      const chrome = d.offsetHeight - body.offsetHeight; // header + toolbar + borders
      body.style.height = `${Math.round(Math.min(h + pad, Math.max(120, dialogMax - chrome)))}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(inner);
    window.addEventListener("resize", fit);
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => (raf2 = requestAnimationFrame(() => setSmooth(true))));
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <header className="dlg-head">
        <div>
          <h2>{title}</h2>
          {sub && <div className="dlg-sub">{sub}</div>}
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close"><Close size={16} /></button>
      </header>
      {toolbar && <div className="dlg-toolbar">{toolbar}</div>}
      <div className={`dlg-body${smooth ? " smooth" : ""}`} ref={bodyRef}>
        <div className="dlg-inner" ref={innerRef}>{children}</div>
      </div>
    </dialog>
  );
}

function TaskForm({ task, onDone }: { task?: Task; onDone: () => void }) {
  const [unit, setUnit] = useState(task?.unit ?? "");
  const colors = task && !SWATCHES.includes(task.color) ? [task.color, ...SWATCHES] : SWATCHES;
  return (
    <form
      className="tform"
      action={async (fd) => {
        await (task ? updateTask(fd) : createTask(fd));
        onDone();
      }}
    >
      {task && <input type="hidden" name="id" value={task.id} />}
      <label className="span2">Name<input name="name" defaultValue={task?.name} required autoFocus placeholder="e.g. Read The Brothers Karamazov" /></label>
      <label>Progress unit<input name="unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="pages, km… (blank = time only)" /></label>
      <label>Completion amount
        <input name="target_amount" type="number" step="any" min="0" defaultValue={task?.target_amount ?? ""} disabled={!unit.trim()} placeholder={unit.trim() ? `total ${unit.trim()}` : "needs a unit"} />
      </label>
      <fieldset className="span2 swatches">
        <legend>Color</legend>
        {colors.map((c) => (
          <label key={c} className="swatch" style={{ background: c }}>
            <input type="radio" name="color" value={c} defaultChecked={c === (task?.color ?? SWATCHES[0])} />
            <span />
          </label>
        ))}
      </fieldset>
      <div className="row span2 end">
        <button type="button" className="btn ghost sm" onClick={onDone}>Cancel</button>
        <button className="btn solid sm">{task ? "Save changes" : "Add task"}</button>
      </div>
    </form>
  );
}

function TaskItem({
  t, totals, editing, leaving, onEdit, onDone, onArchive,
}: {
  t: Task; totals: Totals; editing: boolean; leaving: boolean;
  onEdit: () => void; onDone: () => void; onArchive: (fd: FormData) => void;
}) {
  const done = totals[t.id]?.progress ?? 0;
  const pct = t.target_amount ? Math.min(100, (done / t.target_amount) * 100) : null;
  return (
    <li className={`item${leaving ? " leaving" : ""}`}>
      <div className="item-in">
        <div className={`tcard${t.archived ? " dim" : ""}`} style={accent(t.color)}>
          <span className="tbar" />
          <div className="tmain">
            <div className="tname">{t.name}</div>
            <div className="tmeta">
              <span className="tag">{t.unit || "time only"}</span>
              {totals[t.id] && <span className="tag">{dur(totals[t.id].sec)} logged</span>}
              {t.target_amount ? <span className="tag">{num(done)} / {num(t.target_amount)} {t.unit}</span> : null}
            </div>
            {pct !== null && <div className="meter-bar thin"><div style={{ width: `${pct}%` }} /></div>}
          </div>
          <div className="tact">
            <button className="btn ghost sm" onClick={editing ? onDone : onEdit}>{editing ? "Close" : "Edit"}</button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onArchive(new FormData(e.currentTarget));
              }}
            >
              <input type="hidden" name="id" value={t.id} />
              <input type="hidden" name="archived" value={t.archived ? 0 : 1} />
              <button className="btn ghost sm">{t.archived ? "Restore" : "Archive"}</button>
            </form>
          </div>
        </div>
        <Collapse open={editing}>
          <div className="tedit nested"><TaskForm task={t} onDone={onDone} /></div>
        </Collapse>
      </div>
    </li>
  );
}

const HISTORY_RANGES: [string, string][] = [["7", "7D"], ["30", "30D"], ["90", "90D"], ["all", "All"]];

export default function Manager({ tasks, totals }: { tasks: Task[]; totals: Totals }) {
  const [ask, confirmDialog] = useConfirm();
  const [dlg, setDlg] = useState<"tasks" | "history" | null>(null);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [leaving, setLeaving] = useState<Set<string>>(new Set());

  // history: filters live here, results are fetched (and paged) from the server
  const [hf, setHf] = useState<{ tasks: number[]; range: string; q: string }>({ tasks: [], range: "all", q: "" });
  const [hist, setHist] = useState<{ logs: Log[]; total: number; totalSec: number }>({ logs: [], total: 0, totalSec: 0 });
  const [histLoading, setHistLoading] = useState(false);
  const [histLoaded, setHistLoaded] = useState(false); // avoids flashing "nothing logged" before the first fetch
  const reqId = useRef(0);

  const loadHistory = async (append: boolean) => {
    const id = ++reqId.current;
    setHistLoading(true);
    try {
      const r = await fetchHistory({ ...hf, offset: append ? hist.logs.length : 0 });
      if (id !== reqId.current) return; // a newer request superseded this one
      setHistLoaded(true);
      setHist((p) => ({ logs: append ? [...p.logs, ...r.logs] : r.logs, total: r.total, totalSec: r.totalSec }));
    } finally {
      if (id === reqId.current) setHistLoading(false);
    }
  };

  // (re)load whenever the dialog opens or a filter changes; debounce typing
  useEffect(() => {
    if (dlg !== "history") return;
    const t = setTimeout(() => void loadHistory(false), hf.q ? 250 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dlg, hf]);
  const [, run] = useTransition();
  const close = () => {
    setDlg(null);
    setTimeout(() => setEditing(null), 350); // let the dialog finish animating out first
  };

  // the sidebar's "+" button asks us (via an event) to open the tasks dialog on a fresh form
  useEffect(() => {
    const open = () => {
      setDlg("tasks");
      setEditing("new");
    };
    window.addEventListener("htimer:new-task", open);
    return () => window.removeEventListener("htimer:new-task", open);
  }, []);

  // play the exit animation, then perform the server action
  const exit = (key: string, action: () => Promise<void>) => {
    setLeaving((p) => new Set(p).add(key));
    setTimeout(() => run(action), 320);
  };
  // once fresh data arrives the row is either gone or re-mounted elsewhere
  useEffect(() => setLeaving(new Set()), [tasks]);

  const live = tasks.filter((t) => !t.archived);
  const archived = tasks.filter((t) => t.archived);

  // group history by local day
  const groups: { label: string; sec: number; items: Log[] }[] = [];
  for (const l of hist.logs) {
    const label = dayLabel(l.started_at);
    let g = groups[groups.length - 1];
    if (!g || g.label !== label) groups.push((g = { label, sec: 0, items: [] }));
    g.items.push(l);
    g.sec += l.duration_sec;
  }

  const renderTask = (t: Task) => (
    <TaskItem
      key={t.id}
      t={t}
      totals={totals}
      editing={editing === t.id}
      leaving={leaving.has(`t${t.id}`)}
      onEdit={() => setEditing(t.id)}
      onDone={() => setEditing(null)}
      onArchive={(fd) => exit(`t${t.id}`, () => archiveTask(fd))}
    />
  );

  return (
    <>
      <div className="dock">
        <button className="btn" onClick={() => setDlg("history")}>History</button>
        <Link className="btn" href="/?view=stats" scroll={false}>Stats</Link>
      </div>

      <Dialog title="Tasks" sub={`${live.length} active${archived.length ? ` · ${archived.length} archived` : ""}`} open={dlg === "tasks"} onClose={close}>
        <button className="btn solid" onClick={() => setEditing(editing === "new" ? null : "new")}>
          {editing === "new" ? "Cancel" : "+ New task"}
        </button>
        <Collapse open={editing === "new"}>
          <div className="tedit"><TaskForm onDone={() => setEditing(null)} /></div>
        </Collapse>
        {live.length === 0 && editing !== "new" && <p className="empty">No tasks yet. Add one to start timing.</p>}
        <ul className="tlist">{live.map(renderTask)}</ul>
        {archived.length > 0 && (
          <>
            <div className="sect">Archived</div>
            <ul className="tlist">{archived.map(renderTask)}</ul>
          </>
        )}
      </Dialog>

      <Dialog
        title="History"
        sub={`${hist.total} session${hist.total === 1 ? "" : "s"} · ${dur(hist.totalSec)}`}
        open={dlg === "history"}
        onClose={close}
        toolbar={
          <div className="hbar">
            <div className={`lbar${histLoading ? " on" : ""}`} aria-hidden />
            <TaskPicker tasks={tasks} selected={hf.tasks} onChange={(ids) => setHf((f) => ({ ...f, tasks: ids }))} />
            <div className="hbar-row">
              <div className="seg" style={{ "--n": HISTORY_RANGES.length, "--idx": Math.max(0, HISTORY_RANGES.findIndex(([v]) => v === hf.range)) } as React.CSSProperties}>
                <span className="seg-thumb" />
                {HISTORY_RANGES.map(([v, label]) => (
                  <button key={v} className={hf.range === v ? "on" : ""} onClick={() => setHf((f) => ({ ...f, range: v }))}>{label}</button>
                ))}
              </div>
              <input className="hsearch" type="search" placeholder="Search notes or task…" value={hf.q} onChange={(e) => setHf((f) => ({ ...f, q: e.target.value }))} />
            </div>
          </div>
        }
      >
        {hist.logs.length === 0 && histLoaded && !histLoading && (
          <p className="empty">
            {hf.tasks.length || hf.q || hf.range !== "all" ? "No sessions match these filters." : "Nothing logged yet. Finish a session and it shows up here."}
          </p>
        )}
        <div className="hist" aria-busy={histLoading}>
          {groups.map((g) => (
            <section key={g.label} className="day">
              <div className="day-head"><span>{g.label}</span><span>{dur(g.sec)}</span></div>
              <ul className="hlist">
                {g.items.map((l) => (
                  <li key={l.id} className={`item${leaving.has(`l${l.id}`) ? " leaving" : ""}`}>
                    <div className="item-in">
                      <div className="hrow" style={accent(l.color)}>
                        <span className="tbar" />
                        <div className="hmain">
                          <div className="hname">{l.task_name}</div>
                          <div className="hsub">
                            {new Date(l.started_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            {l.note ? ` · ${l.note}` : ""}
                          </div>
                        </div>
                        <div className="hnum">
                          <b>{dur(l.duration_sec)}</b>
                          {l.unit && <span className="tag solid">{num(l.progress)} {l.unit}</span>}
                        </div>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const fd = new FormData(e.currentTarget);
                            if (!(await ask({ title: "Delete this session?", body: `${l.task_name} · ${dur(l.duration_sec)} will be removed from your history and stats.`, confirm: "Delete" }))) return;
                            exit(`l${l.id}`, async () => {
                              await deleteLog(fd);
                              setHist((p) => ({ logs: p.logs.filter((x) => x.id !== l.id), total: p.total - 1, totalSec: p.totalSec - l.duration_sec }));
                            });
                          }}
                        >
                          <input type="hidden" name="id" value={l.id} />
                          <button className="icon-btn del" title="Delete session" aria-label="Delete session"><Trash size={16} /></button>
                        </form>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        {hist.logs.length < hist.total && (
          <button className="btn ghost" disabled={histLoading} onClick={() => void loadHistory(true)}>
            {histLoading ? "Loading…" : `Load more (${hist.total - hist.logs.length} remaining)`}
          </button>
        )}
      </Dialog>
      {confirmDialog}
    </>
  );
}
