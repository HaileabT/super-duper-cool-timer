// Fills a database with ~4 months of realistic sessions.
//   HTIMER_DB=data/demo.db node scripts/seed-demo.ts
import { db } from "../lib/db.ts";

const d = db();
// --reset wipes and reseeds, so "today" is current again. Demo databases only.
if (process.argv.includes("--reset")) {
  if (!process.env.HTIMER_DB || /(^|\/)htimer\.db$/.test(process.env.HTIMER_DB)) {
    console.log("--reset is only allowed with HTIMER_DB pointing at a demo database (not the real one)");
    process.exit(1);
  }
  d.exec(
    "DELETE FROM active_timer; DELETE FROM task_logs; DELETE FROM tasks; DELETE FROM sqlite_sequence WHERE name IN ('tasks','task_logs');",
  );
}
if ((d.prepare("SELECT COUNT(*) AS n FROM task_logs").get() as { n: number }).n > 0) {
  console.log("database already has sessions; refusing to seed");
  process.exit(1);
}

// deterministic PRNG so the demo looks the same every time
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());

const DAY = 86_400_000;
const DAYS = 120;

type Spec = {
  name: string; unit: string; color: string; target: number | null;
  hour: number; // typical start hour
  p: number[]; // chance of a session per weekday Mon..Sun
  mins: number; // typical session length
  pace0: number; pace1: number; // progress per hour at start -> end of period (improvement)
};
const specs: Spec[] = [
  { name: "Read The Brothers Karamazov", unit: "pages", color: "#d4b25c", target: 840, hour: 21.5, p: [.8, .7, .8, .7, .6, .5, .7], mins: 40, pace0: 28, pace1: 41 },
  { name: "Morning run", unit: "km", color: "#e0634a", target: 600, hour: 6.5, p: [.7, .1, .7, .1, .6, .9, .3], mins: 45, pace0: 8.2, pace1: 10.4 },
  { name: "Deep work: coding", unit: "problems", color: "#5b8def", target: 300, hour: 10, p: [.9, .9, .8, .85, .6, .1, .1], mins: 75, pace0: 1.6, pace1: 2.9 },
  { name: "Spanish", unit: "lessons", color: "#4fb3a9", target: 120, hour: 12.5, p: [.7, .6, .7, .6, .5, .4, .5], mins: 25, pace0: 1.8, pace1: 2.6 },
  { name: "Write novel", unit: "words", color: "#9b7be0", target: 50000, hour: 5.5, p: [.5, .5, .4, .5, .4, .8, .8], mins: 55, pace0: 650, pace1: 980 },
  { name: "Piano", unit: "", color: "#9aa7b5", target: null, hour: 18.5, p: [.5, .6, .4, .6, .3, .5, .6], mins: 30, pace0: 0, pace1: 0 },
];

const addTask = d.prepare("INSERT INTO tasks (name, unit, color, created_at, target_amount) VALUES (?, ?, ?, ?, ?)");
const addLog = d.prepare(
  "INSERT INTO task_logs (task_id, started_at, ended_at, duration_sec, progress, note) VALUES (?, ?, ?, ?, ?, ?)",
);
const notes = ["", "", "", "good focus", "distracted early", "great flow", "short on time", "phone off", "tired but did it"];

const now = Date.now();
d.exec("BEGIN");
for (const sp of specs) {
  const id = Number(addTask.run(sp.name, sp.unit, sp.color, now - (DAYS + 10) * DAY, sp.target).lastInsertRowid);
  for (let i = DAYS; i >= 0; i--) {
    const day = new Date(now - i * DAY);
    day.setHours(0, 0, 0, 0);
    const wd = (day.getDay() + 6) % 7;
    // a two-week slump mid-way, plus a vacation week, to make streaks/consistency interesting
    const slump = i > 55 && i < 70 ? 0.35 : i > 90 && i < 97 ? 0 : 1;
    const ramp = 0.75 + 0.25 * (1 - i / DAYS); // gradually more consistent
    if (rnd() > sp.p[wd] * slump * ramp && i !== 0) continue;
    const sessions = rnd() < 0.15 ? 2 : 1;
    for (let k = 0; k < sessions; k++) {
      const hour = sp.hour + (k ? 6 : 0) + gauss() * 0.7;
      const start = day.getTime() + Math.max(0, Math.min(23.5, hour)) * 3_600_000;
      if (start > now - 600_000) continue; // never in the future
      const durMin = Math.max(8, sp.mins * (1 + gauss() * 0.3) * (k ? 0.6 : 1));
      const durSec = Math.round(durMin * 60);
      const t = 1 - i / DAYS;
      const pace = sp.pace0 + (sp.pace1 - sp.pace0) * t;
      const progress = sp.unit ? Math.max(0, Math.round(pace * (durSec / 3600) * (1 + gauss() * 0.18) * 10) / 10) : 0;
      addLog.run(id, Math.round(start), Math.round(start) + durSec * 1000, durSec, progress, notes[Math.floor(rnd() * notes.length)]);
    }
  }
}
d.exec("COMMIT");
const n = d.prepare("SELECT COUNT(*) AS n, SUM(duration_sec) / 3600.0 AS h FROM task_logs").get() as { n: number; h: number };
console.log(`seeded ${specs.length} tasks, ${n.n} sessions, ${n.h.toFixed(0)}h`);
