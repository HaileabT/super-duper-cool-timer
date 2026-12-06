"use client";

import { useEffect, useRef, useState } from "react";
import Collapse from "./Collapse";
import { Chevron } from "./Icons";

export type PickTask = { id: number; name: string; unit: string; color: string; archived: number };

/**
 * Compact multi-select. Stays one line tall however many tasks exist: a summary button that
 * expands (inline, animated) into a searchable, scrollable checklist. Empty selection = all tasks.
 */
export default function TaskPicker({
  tasks, selected, onChange,
}: { tasks: PickTask[]; selected: number[]; onChange: (ids: number[]) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const root = useRef<HTMLDivElement>(null);

  // close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.preventDefault(), e.stopPropagation(), setOpen(false));
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);

  const chosen = selected.length ? tasks.filter((t) => selected.includes(t.id)) : tasks;
  const summary =
    selected.length === 0
      ? `All tasks (${tasks.length})`
      : chosen.length <= 2
        ? chosen.map((t) => t.name).join(", ")
        : `${chosen.length} of ${tasks.length} tasks`;

  const shown = tasks.filter((t) => t.name.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: number) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <div className="tpick" ref={root}>
      <button type="button" className={`tpick-btn${open ? " open" : ""}`} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="tpick-dots">
          {chosen.slice(0, 6).map((t) => <i key={t.id} className="dot" style={{ background: t.color }} />)}
        </span>
        <span className="tpick-label">{summary}</span>
        <span className="caret" aria-hidden><Chevron size={16} /></span>
      </button>

      <Collapse open={open}>
        <div className="tpick-panel">
          <div className="tpick-tools">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${tasks.length} tasks…`} />
            {q.trim() && shown.length > 0 && (
              <button type="button" className="btn ghost sm" onClick={() => onChange(shown.map((t) => t.id))}>Only these</button>
            )}
            <button type="button" className="btn ghost sm" disabled={selected.length === 0} onClick={() => onChange([])}>All</button>
          </div>
          <div className="tpick-list">
            {shown.map((t) => (
              <label key={t.id} className={`topt${selected.includes(t.id) ? " on" : ""}`}>
                <input type="checkbox" checked={selected.includes(t.id)} onChange={() => toggle(t.id)} />
                <i className="dot" style={{ background: t.color }} />
                <span className="topt-name">{t.name}</span>
                {t.archived ? <em>archived</em> : t.unit ? <em>{t.unit}</em> : null}
              </label>
            ))}
            {shown.length === 0 && <p className="empty">No task matches “{q}”.</p>}
          </div>
        </div>
      </Collapse>
    </div>
  );
}
