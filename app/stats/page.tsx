import { computeStats, fmtDuration, fmtNum } from "@/lib/queries";

export const dynamic = "force-dynamic";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Bars({ values, labels, color = "#6366f1" }: { values: number[]; labels: string[]; color?: string }) {
  const max = Math.max(...values, 1);
  return (
    <div className="bars">
      {values.map((v, i) => (
        <div key={i} className="bar" title={`${labels[i]}: ${fmtDuration(v)}`}>
          <div className="fill" style={{ height: `${(v / max) * 100}%`, background: color }} />
        </div>
      ))}
    </div>
  );
}

function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <span className="muted small">not enough data</span>;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const w = 120,
    h = 28;
  const pts = values
    .map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / (max - min || 1)) * (h - 4) - 2}`)
    .join(" ");
  return (
    <svg width={w} height={h} role="img" aria-label="pace trend">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" />
    </svg>
  );
}

export default function Stats() {
  const s = computeStats();
  if (s.totalSessions === 0) return <p className="card muted">No sessions yet — run the timer first.</p>;

  return (
    <>
      <section className="tiles">
        <div className="tile"><b>{fmtDuration(s.todaySec)}</b><span>today</span></div>
        <div className="tile"><b>{fmtDuration(s.weekSec)}</b><span>last 7 days</span></div>
        <div className="tile"><b>{fmtDuration(s.totalSec)}</b><span>all time · {s.totalSessions} sessions</span></div>
        <div className="tile"><b>{s.overallStreak}d</b><span>current streak (best {s.longestStreak}d)</span></div>
        <div className="tile"><b>{Math.round(s.consistency30 * 100)}%</b><span>days active, last 30</span></div>
      </section>

      <section className="card">
        <h2>Daily time — last 30 days</h2>
        <Bars values={s.daily.map((d) => d.sec)} labels={s.daily.map((d) => d.day)} />
      </section>

      <section className="grid2">
        <div className="card">
          <h2>By weekday</h2>
          <Bars values={s.weekday} labels={WEEKDAYS} />
          <div className="axis">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
        </div>
        <div className="card">
          <h2>By hour of day</h2>
          <Bars values={s.hourOfDay} labels={s.hourOfDay.map((_, h) => `${h}:00`)} />
          <div className="axis"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div>
        </div>
      </section>

      <section className="card">
        <h2>Per task</h2>
        <table>
          <thead>
            <tr><th>Task</th><th>Time</th><th>Progress</th><th>Pace</th><th>Avg session</th><th>Days</th><th>Streak</th><th>Pace trend</th></tr>
          </thead>
          <tbody>
            {s.tasks.filter((t) => t.sessions > 0).map((t) => (
              <tr key={t.task.id}>
                <td><span className="dot" style={{ background: t.task.color }} /> {t.task.name}</td>
                <td>{fmtDuration(t.totalSec)}</td>
                <td>{t.task.unit ? `${fmtNum(t.totalProgress)} ${t.task.unit}` : "—"}</td>
                <td>{t.rate !== null ? `${fmtNum(t.rate)} ${t.task.unit}/h` : "—"}</td>
                <td>{fmtDuration(t.avgSessionSec)}</td>
                <td>{t.activeDays}</td>
                <td>{t.streak}d</td>
                <td><Spark values={t.paceTrend} color={t.task.color} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
