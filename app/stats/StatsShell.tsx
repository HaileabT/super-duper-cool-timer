"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import Collapse from "../Collapse";
import TaskPicker from "../TaskPicker";

type T = { id: number; name: string; unit: string; color: string; archived: number };

const RANGES: [string, string][] = [["7", "7D"], ["30", "30D"], ["90", "90D"], ["365", "1Y"], ["all", "All"]];

/** Same workspace layout as the main page: filter rail on the left, scrolling content on the right. */
export default function StatsShell({ tasks, children }: { tasks: T[]; children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const urlSp = useSearchParams();
  const [pending, start] = useTransition();
  // the URL only updates once the server has answered; mirror it optimistically so the
  // controls (chips, sliding thumb, dates) respond instantly instead of lagging then jumping
  const [qs, setQs] = useOptimistic(urlSp.toString());
  const sp = new URLSearchParams(qs);

  const selected = (sp.get("tasks") ?? "").split(",").filter(Boolean).map(Number);
  const custom = sp.has("from") || sp.has("to");
  const range = custom ? "custom" : sp.get("range") ?? "30";
  const [showCustom, setShowCustom] = useState(custom);
  const idx = custom || showCustom ? RANGES.length : Math.max(0, RANGES.findIndex(([v]) => v === range));
  const dirty = selected.length > 0 || custom || range !== "30";

  const push = (mut: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(sp.toString());
    mut(p);
    const next = p.toString();
    start(() => {
      setQs(next);
      router.replace(next ? `${path}?${next}` : path, { scroll: false });
    });
  };

  const preset = (v: string) => {
    setShowCustom(false);
    push((p) => {
      p.delete("from");
      p.delete("to");
      p.set("range", v);
    });
  };

  const setDate = (key: "from" | "to", v: string) =>
    push((p) => {
      p.delete("range");
      if (v) p.set(key, v);
      else p.delete(key);
    });

  const reset = () => {
    setShowCustom(false);
    push((p) => {
      ["tasks", "from", "to", "range"].forEach((k) => p.delete(k));
    });
  };

  return (
    <div className="stats-layout">
      <div className={`lbar${pending ? " on" : ""}`} aria-hidden />
      <aside className="rail fil">
        <div className="rail-head">
          <span>Filters</span>
          <button className={`btn ghost sm reset${dirty ? " show" : ""}`} onClick={reset} tabIndex={dirty ? 0 : -1}>Reset</button>
        </div>

        <div className="fil-body">
          <div className="fgroup">
            <div className="fl">Tasks</div>
            <TaskPicker
              tasks={tasks}
              selected={selected}
              onChange={(ids) => push((p) => (ids.length ? p.set("tasks", ids.join(",")) : p.delete("tasks")))}
            />
          </div>

          <div className="fgroup">
            <div className="fl">Range</div>
            <div className="seg full" style={{ "--n": RANGES.length + 1, "--idx": idx } as React.CSSProperties}>
              <span className="seg-thumb" />
              {RANGES.map(([v, label]) => (
                <button key={v} className={!custom && !showCustom && range === v ? "on" : ""} onClick={() => preset(v)}>{label}</button>
              ))}
              <button className={custom || showCustom ? "on" : ""} onClick={() => setShowCustom(true)}>Custom</button>
            </div>
            <Collapse open={showCustom || custom}>
              <div className="dates">
                <label>From<input type="date" value={sp.get("from") ?? ""} max={sp.get("to") ?? undefined} onChange={(e) => setDate("from", e.target.value)} /></label>
                <label>To<input type="date" value={sp.get("to") ?? ""} min={sp.get("from") ?? undefined} onChange={(e) => setDate("to", e.target.value)} /></label>
              </div>
            </Collapse>
          </div>
        </div>
      </aside>

      <div className="stats-main">
        <div className="stats-body" aria-busy={pending}>{children}</div>
      </div>
    </div>
  );
}
