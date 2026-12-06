import { computeRangeStats, fmtDuration, fmtNum, listTasks, type RangeStats, type Stack } from "@/lib/queries";
import StatsShell from "./StatsShell";
import { ArrowDown, ArrowUp, Check } from "../Icons";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type Params = { tasks?: string; range?: string; from?: string; to?: string };

/** Stacked bar chart: each bar is split into per-task segments. */
function Bars({ items, colors }: { items: { label: string; stack: Stack }[]; colors: Record<number, string> }) {
  const totals = items.map((it) => Object.values(it.stack).reduce((a, b) => a + b, 0));
  const max = Math.max(...totals, 1);
  return (
    <div className="bars">
      {items.map((it, i) => (
        <div key={i} className="bar" title={`${it.label}: ${fmtDuration(totals[i])}`}>
          <div className="fill" style={{ height: `${(totals[i] / max) * 100}%`, ["--i" as string]: i }}>
            {Object.entries(it.stack).map(([id, v]) => (
              <span key={id} style={{ flexGrow: v, background: colors[Number(id)] ?? "var(--steel)" }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <span className="muted small">not enough data</span>;
  const max = Math.max(...values), min = Math.min(...values);
  const w = 120, h = 28;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / (max - min || 1)) * (h - 4) - 2}`).join(" ");
  return (
    <svg width={w} height={h} role="img" aria-label="pace trend">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

function Heatmap({ cells }: { cells: RangeStats["heat"] }) {
  const max = Math.max(...cells.map((c) => c.sec), 1);
  return (
    <div className="heat-box">
      <div className="heat-wrap" style={{ ["--weeks" as string]: cells.length / 7 }}>
        <div className="heat-days" aria-hidden>
          {["Mon", "", "Wed", "", "Fri", "", "Sun"].map((d, i) => <span key={i}>{d}</span>)}
        </div>
        <div className="heat">
          {cells.map((c, i) => {
            const lvl = c.sec === 0 ? 0 : Math.min(4, 1 + Math.floor((c.sec / max) * 3.999));
            return (
              <i
                key={c.day}
                className={`hc l${lvl}${c.inRange ? "" : " out"}`}
                style={{ ["--d" as string]: Math.floor(i / 7) }}
                title={c.inRange ? `${c.day}: ${c.sec ? fmtDuration(c.sec) : "no sessions"}` : undefined}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Legend({ tasks }: { tasks: RangeStats["tasks"] }) {
  if (tasks.length < 2) return null;
  return (
    <div className="legend">
      {tasks.map((t) => (
        <span key={t.id}><i className="dot" style={{ background: t.color }} />{t.name}</span>
      ))}
    </div>
  );
}

export default function StatsView({ q }: { q: Params }) {
  const s = computeRangeStats(q);
  // Past ~8 series a stacked chart is unreadable (and task colours start repeating):
  // keep the top 7 by time and fold the rest into a neutral "Other".
  const MAX_SERIES = 8;
  const active = s.rows.filter((r) => r.sec > 0);
  const fold = active.length > MAX_SERIES;
  const keep = new Set(active.slice(0, MAX_SERIES - 1).map((r) => r.task.id));
  const OTHER = 0;
  const foldStack = (st: Stack): Stack => {
    if (!fold) return st;
    const out: Stack = {};
    for (const [id, v] of Object.entries(st)) out[keep.has(Number(id)) ? Number(id) : OTHER] = (out[keep.has(Number(id)) ? Number(id) : OTHER] ?? 0) + v;
    return out;
  };
  const colors: Record<number, string> = Object.fromEntries(s.tasks.map((t) => [t.id, t.color]));
  colors[OTHER] = "#5d646d";
  const legendTasks = fold
    ? [...active.slice(0, MAX_SERIES - 1).map((r) => r.task), { id: OTHER, name: `Other (${active.length - (MAX_SERIES - 1)} tasks)`, color: colors[OTHER] } as RangeStats["tasks"][number]]
    : s.tasks;
  const delta = s.prevSec && s.prevSec > 0 ? ((s.totalSec - s.prevSec) / s.prevSec) * 100 : null;

  return (
    <StatsShell tasks={listTasks(true)}>
      <div className="rangeline">
        {s.fromDay} → {s.toDay} · {s.spanDays} day{s.spanDays === 1 ? "" : "s"} · {s.tasks.length} task{s.tasks.length === 1 ? "" : "s"}
      </div>

      {s.sessions === 0 ? (
        <p className="card muted empty">No sessions for this selection. Try a wider range or other tasks.</p>
      ) : (
        <>
          <section className="tiles">
            <div className="tile">
              <b>{fmtDuration(s.totalSec)}</b>
              <span>
                total time
                {delta !== null && (
                  <em className={delta >= 0 ? "up" : "down"}> {delta >= 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />} {Math.abs(Math.round(delta))}% vs prev</em>
                )}
              </span>
            </div>
            <div className="tile"><b>{s.sessions}</b><span>sessions · longest {fmtDuration(s.longestSessionSec)}</span></div>
            <div className="tile"><b>{s.activeDays}<small>/{s.spanDays}</small></b><span>active days · {Math.round((s.activeDays / s.spanDays) * 100)}%</span></div>
            <div className="tile"><b>{fmtDuration(s.avgPerActiveDay)}</b><span>per active day{s.bestDay ? ` · best ${fmtDuration(s.bestDay.sec)}` : ""}</span></div>
            <div className="tile"><b>{s.streak}d</b><span>current streak · best {s.longestStreak}d</span></div>
          </section>

          <section className="card">
            <h2>Time {s.weekly ? "per week" : "per day"}</h2>
            <Bars items={s.buckets.map((b) => ({ ...b, stack: foldStack(b.stack) }))} colors={colors} />
            <div className="axis"><span>{s.fromDay}</span><span>{s.toDay}</span></div>
            <Legend tasks={legendTasks} />
          </section>

          <section className="card">
            <h2>Activity</h2>
            <Heatmap cells={s.heat} />
            <div className="heat-key"><span>less</span>{[0, 1, 2, 3, 4].map((l) => <i key={l} className={`hc l${l}`} />)}<span>more</span></div>
          </section>

          <section className="grid2">
            <div className="card">
              <h2>By weekday</h2>
              <Bars items={s.weekday.map((stack, i) => ({ label: WEEKDAYS[i], stack: foldStack(stack) }))} colors={colors} />
              <div className="axis">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
            </div>
            <div className="card">
              <h2>By hour of day</h2>
              <Bars items={s.hourOfDay.map((stack, h) => ({ label: `${h}:00`, stack: foldStack(stack) }))} colors={colors} />
              <div className="axis"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div>
            </div>
          </section>

          <section className="card">
            <h2>Per task</h2>
            <table>
              <thead>
                <tr><th>Task</th><th>Time</th><th>Share</th><th>Progress</th><th>Pace</th><th>Completion</th><th>Avg session</th><th>Days</th><th>Streak</th><th>Pace trend</th></tr>
              </thead>
              <tbody>
                {s.rows.filter((r) => r.sessions > 0).map((r) => (
                  <tr key={r.task.id}>
                    <td><span className="dot" style={{ background: r.task.color }} /> {r.task.name}</td>
                    <td>{fmtDuration(r.sec)}</td>
                    <td>{Math.round((r.sec / s.totalSec) * 100)}%</td>
                    <td>{r.task.unit ? `${fmtNum(r.progress)} ${r.task.unit}` : "—"}</td>
                    <td>{r.rate !== null ? `${fmtNum(r.rate)} ${r.task.unit}/h` : "—"}</td>
                    <td>
                      {r.task.target_amount ? (
                        <>
                          {Math.min(100, Math.round((r.lifetimeProgress / r.task.target_amount) * 100))}%
                          {r.etaHours !== null
                            ? ` · ~${fmtDuration(r.etaHours * 3600)} left`
                            : r.lifetimeProgress >= r.task.target_amount && <Check size={14} className="done" />}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{fmtDuration(r.avgSessionSec)}</td>
                    <td>{r.activeDays}</td>
                    <td>{r.streak}d</td>
                    <td><Spark values={r.paceTrend} color={r.task.color} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </StatsShell>
  );
}
