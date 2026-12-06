"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  discardTimer,
  pauseTimer,
  resumeTimer,
  setGoal,
  startTimer,
  stopTimer,
} from "./actions";
import { play, setMuted, unlockAudio } from "./chime";
import Collapse from "./Collapse";
import { useConfirm } from "./Confirm";
import { Expand, Pause, Play, Shrink, Stop, Trash, VolumeOff, VolumeOn } from "./Icons";

type T = {
  id: number;
  name: string;
  unit: string;
  color: string;
  target_amount: number | null;
};
type Totals = Record<number, { progress: number; sec: number }>;
type Active = {
  task_id: number;
  started_at: number;
  goal_sec: number | null;
  paused_at: number | null;
  paused_ms: number;
} | null;
type Summary = { todaySec: number; weekSec: number; streak: number };

const PRESETS = [15, 25, 45, 60];
const MAX_GOAL_MIN = 720; // 12 hours
const PAUSE_REMIND_MIN = 10; // nudge when paused this long (and again every this many minutes)
const R = 150;
const CIRC = 2 * Math.PI * R;
// the arc is a row of lamps: one pitch = a lit sliver + a dark gap, 375 around the dial.
// Progress is quantised to whole lamps (rounded up), so the dial only repaints when a lamp lights.
const PITCH = (CIRC / 300) * 0.8;
const LAMPS = Math.round(CIRC / PITCH);

function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return `${h ? `${p(h)}:` : ""}${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const accent = (c: string) => ({ "--accent": c }) as React.CSSProperties;
const dur = (sec: number) => {
  const h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
};

/**
 * One screen for everything: the rail picks the task, the stage holds the dial.
 * Idle -> running -> stopping are just different states of the same dial and controls.
 */
export default function Timer({
  tasks,
  totals,
  active,
  summary,
  covered,
  children,
}: {
  tasks: T[];
  totals: Totals;
  active: Active;
  summary: Summary;
  covered?: boolean;
  children?: React.ReactNode;
}) {
  const [taskId, setTaskId] = useState<number | null>(tasks[0]?.id ?? null);
  const [goalMin, setGoalMin] = useState<number | null>(25); // chosen for the NEXT session
  const [custom, setCustom] = useState("");
  const [now, setNow] = useState<number | null>(null);
  const [stopping, setStopping] = useState(false);
  const [progress, setProgress] = useState("");
  const [note, setNote] = useState("");
  const [ringing, setRinging] = useState(false);
  const [fs, setFs] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [nudge, setNudge] = useState(false); // "still paused" reminder banner
  const alertedFor = useRef<number | null>(null); // goal_sec we've already alerted for
  const stoppedByUs = useRef(false); // Stop/Discard paused the clock; going back resumes it
  const nudgedAt = useRef<string | null>(null); // "<paused_at>:<n>" of the last pause reminder
  const [pending, start] = useTransition();
  const [ask, confirmDialog] = useConfirm();

  // remember last choices (per-viewer convenience only)
  useEffect(() => {
    try {
      const g = localStorage.getItem("htimer.goal");
      if (g !== null) setGoalMin(g === "" ? null : Number(g));
      const m = localStorage.getItem("htimer.muted") === "1";
      setMutedState(m);
      setMuted(m);
      const t = Number(localStorage.getItem("htimer.task"));
      if (t && tasks.some((x) => x.id === t)) setTaskId(t);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const i = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(i);
  }, [active]);

  // sound needs a gesture; unlock + preload on the first interaction after a load, so cues fire instantly
  useEffect(() => {
    const un = () => unlockAudio();
    window.addEventListener("pointerdown", un, { once: true });
    window.addEventListener("keydown", un, { once: true });
    return () => {
      window.removeEventListener("pointerdown", un);
      window.removeEventListener("keydown", un);
    };
  }, []);

  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const goalSec = active?.goal_sec ?? null;
  const paused = !!active?.paused_at;
  // the clock only counts unpaused time: frozen at paused_at while paused
  const elapsed =
    active && now !== null
      ? (active.paused_at ?? now) - active.started_at - active.paused_ms
      : 0;
  const pausedFor =
    active?.paused_at && now !== null ? Math.max(0, now - active.paused_at) : 0;
  const nudgeN = Math.floor(pausedFor / (PAUSE_REMIND_MIN * 60000));
  const reached = goalSec !== null && elapsed >= goalSec * 1000;
  const activeTask = active
    ? tasks.find((t) => t.id === active.task_id)
    : undefined;
  const sel = tasks.find((t) => t.id === (active ? active.task_id : taskId));

  // a finished/discarded session resets the stop form
  useEffect(() => {
    if (!active) {
      stoppedByUs.current = false;
      setStopping(false);
      setProgress("");
      setNote("");
    }
  }, [active]);

  // goal reached -> ring (once per goal value; adjusting the goal re-arms it)
  useEffect(() => {
    if (!active) {
      alertedFor.current = null;
      setRinging(false);
      return;
    }
    if (reached && alertedFor.current !== goalSec) {
      alertedFor.current = goalSec;
      setRinging(true);
      if (
        typeof Notification !== "undefined" &&
        Notification.permission === "granted"
      ) {
        new Notification("Goal reached", {
          body: `${activeTask?.name ?? "Timer"} — time to wrap up.`,
        });
      }
    }
  }, [active, reached, goalSec, activeTask?.name]);

  // paused for a while -> remind (sound + banner + notification), then again every interval
  useEffect(() => {
    // (a pause made by Stop is not an idle pause: no reminder while the save form is open)
    if (!active?.paused_at || stopping) {
      nudgedAt.current = null;
      setNudge(false);
      return;
    }
    const key = `${active.paused_at}:${nudgeN}`;
    if (nudgeN >= 1 && nudgedAt.current !== key) {
      nudgedAt.current = key;
      setNudge(true);
      void play("paused");
      if (
        typeof Notification !== "undefined" &&
        Notification.permission === "granted"
      ) {
        new Notification("Timer still paused", {
          body: `${activeTask?.name ?? "Timer"} has been paused for ${nudgeN * PAUSE_REMIND_MIN} min.`,
        });
      }
    }
  }, [active?.paused_at, nudgeN, stopping, activeTask?.name]);

  useEffect(() => {
    if (!ringing) return;
    void play("goal");
    const i = setInterval(() => void play("goal"), 3500);
    return () => clearInterval(i);
  }, [ringing]);

  useEffect(() => {
    if (!active) return;
    document.title = ringing
      ? "Goal reached!"
      : paused
        ? `Paused ${clock(elapsed)} · ${activeTask?.name ?? "htimer"}`
        : `${clock(elapsed)} · ${activeTask?.name ?? "htimer"}`;
    return () => {
      document.title = "htimer";
    };
  }, [active, ringing, paused, elapsed, activeTask?.name]);

  const toggleFs = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  };

  const toggleMute = () => {
    const m = !muted;
    setMutedState(m);
    setMuted(m);
    if (!m) unlockAudio();
    try {
      localStorage.setItem("htimer.muted", m ? "1" : "0");
    } catch {}
  };

  const pickGoal = (m: number | null) => {
    setGoalMin(m);
    setCustom("");
    try {
      localStorage.setItem("htimer.goal", m === null ? "" : String(m));
    } catch {}
  };

  const begin = () => {
    if (taskId === null) return;
    unlockAudio();
    try {
      localStorage.setItem("htimer.task", String(taskId));
    } catch {}
    if (
      typeof Notification !== "undefined" &&
      Notification.permission === "default"
    )
      void Notification.requestPermission();
    void play("start");
    start(() => startTimer(taskId, goalMin));
  };

  const mode: "idle" | "running" | "stopping" = !active
    ? "idle"
    : stopping
      ? "stopping"
      : "running";
  const goalMinNow = goalSec ? goalSec / 60 : 0;
  const bump = (m: number) => start(() => setGoal(goalMinNow + m));
  const frac = goalSec
    ? Math.min(1, elapsed / (goalSec * 1000))
    : (elapsed % 60000) / 60000;
  // round up, with at least one lamp lit while running: on a long goal the first lamp would
  // otherwise take minutes to arrive and the dial would look dead
  const lit = Math.min(1, Math.max(1, Math.ceil(frac * LAMPS)) / LAMPS);

  // Stop and Discard halt the clock straight away; backing out gives the time back.
  // (If it was already paused, it stays paused.)
  const stopSession = () => {
    setRinging(false);
    setNudge(false);
    setStopping(true);
    if (!paused) {
      stoppedByUs.current = true;
      start(() => pauseTimer());
    }
  };
  const keepGoing = () => {
    setStopping(false);
    if (stoppedByUs.current) {
      stoppedByUs.current = false;
      start(() => resumeTimer());
    }
  };
  const discard = async () => {
    const pausedHere = !paused;
    setRinging(false);
    if (pausedHere) await pauseTimer();
    const ok = await ask({
      title: "Discard this session?",
      body: `${clock(elapsed)} on ${activeTask?.name ?? "this task"} won't be saved.`,
      confirm: "Discard",
      cancel: "Keep going",
    });
    if (ok) start(() => discardTimer());
    else if (pausedHere) start(() => resumeTimer());
  };

  return (
    <div
      className={`home mode-${mode}${reached ? " reached" : ""}${ringing ? " ringing" : ""}${paused && !stopping ? " paused" : ""}${fs ? " fs-on" : ""}`}
      style={accent(sel?.color ?? "#9aa7b5")}
      inert={!!covered}
    >
      <aside className="rail" inert={fs}>
        <div className="rail-head">
          <span>Tasks</span>
          <button
            className="icon-btn add"
            title="New task"
            aria-label="New task"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("htimer:new-task"))
            }
          >
            +
          </button>
        </div>
        <div className="rail-list">
          {tasks.length === 0 && (
            <p className="empty">No tasks yet. Tap + to add your first one.</p>
          )}
          {tasks.map((t) => {
            const done = totals[t.id]?.progress ?? 0;
            const pct = t.target_amount
              ? Math.min(100, (done / t.target_amount) * 100)
              : null;
            const running = active?.task_id === t.id;
            return (
              <button
                key={t.id}
                className={`rt${t.id === (active ? active.task_id : taskId) ? " on" : ""}`}
                style={accent(t.color)}
                disabled={!!active && !running} // the task is locked while a session runs
                onClick={() => setTaskId(t.id)}
              >
                <span className="tbar" />
                <span className="rt-main">
                  <span className="rt-name">{t.name}</span>
                  <span className="rt-sub">
                    {t.unit || "time only"}
                    {totals[t.id] ? ` · ${dur(totals[t.id].sec)}` : ""}
                    {t.target_amount
                      ? ` · ${num(done)}/${num(t.target_amount)}`
                      : ""}
                  </span>
                  {pct !== null && (
                    <span className="meter-bar thin">
                      <span style={{ width: `${pct}%` }} />
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <div className="rail-foot">{children}</div>
      </aside>

      <section className="stage">
        <button
          className="icon stage-snd"
          onClick={toggleMute}
          title={
            muted
              ? "Sounds off — click to turn on"
              : "Sounds on — click to mute"
          }
          aria-label={muted ? "Turn sounds on" : "Turn sounds off"}
          aria-pressed={!muted}
        >
          {muted ? <VolumeOff /> : <VolumeOn />}
        </button>
        <button
          className="icon stage-fs"
          onClick={toggleFs}
          title="Toggle browser full screen"
          aria-label="Toggle full screen"
        >
          {fs ? <Shrink /> : <Expand />}
        </button>

        <div className="stage-task" key={sel?.id ?? "none"}>
          {sel ? (
            <>
              {sel.name}
              {sel.unit ? <span className="tag">{sel.unit}</span> : null}
            </>
          ) : (
            "Pick a task"
          )}
        </div>

        <div className="ring-wrap">
          {/* light spilled by the progress arc onto the bezel: follows the arc's sweep and colour */}
          <div
            className="rim"
            aria-hidden
            style={{ ["--sweep" as string]: `${active ? lit * 360 : 0}deg` }}
          />
          <svg viewBox="0 0 340 340" className="ring" aria-hidden>
            {/* unlit lamps */}
            <circle cx="170" cy="170" r={R} className="ring-track" />
            <g className="lamp">
              {/* glass: the coloured glow; core: the hot filament running down its middle */}
              {(["ring-arc", "ring-core"] as const).map((c) => (
                <circle
                  key={c}
                  cx="170"
                  cy="170"
                  r={R}
                  className={`${c}${!active ? " ghost" : goalSec ? "" : " free"}`}
                  strokeDasharray={CIRC}
                  strokeDashoffset={
                    active ? CIRC * (1 - lit) : goalMin ? 0 : CIRC
                  }
                  transform="rotate(-90 170 170)"
                />
              ))}
            </g>
            {/* static dark slits laid over track and arc: cheap lamp separation, no mask to evaluate */}
            <circle
              cx="170"
              cy="170"
              r={R}
              className="ring-gaps"
              strokeDasharray={`${PITCH / 2} ${PITCH / 2}`}
              transform="rotate(-90 170 170)"
            />
          </svg>
          <div className="ring-center">
            <div className="fs-clock" suppressHydrationWarning>
              {active ? clock(elapsed) : clock((goalMin ?? 0) * 60000)}
            </div>
            <div className="fs-sub">
              {!active
                ? goalMin
                  ? `${goalMin} min goal · ready`
                  : "no goal · open-ended"
                : stopping
                  ? "stopped"
                  : paused
                  ? `paused · ${clock(pausedFor)}`
                  : reached
                    ? `goal hit · +${clock(elapsed - goalSec! * 1000)} over`
                    : goalSec
                      ? `${clock(goalSec * 1000 - elapsed)} to go · goal ${clock(goalSec * 1000)}`
                      : "no goal set"}
            </div>
          </div>
        </div>

        <Collapse open={nudge && paused}>
          <div className="banner pause-banner" role="alert">
            <strong>STILL PAUSED · {nudgeN * PAUSE_REMIND_MIN} MIN</strong>
            <button onClick={() => start(() => resumeTimer())}>Resume</button>
            <button className="quiet" onClick={() => setNudge(false)}>
              Dismiss
            </button>
          </div>
        </Collapse>

        <Collapse open={ringing}>
          <div className="banner" role="alert">
            <strong>GOAL REACHED</strong>
            <button onClick={() => setRinging(false)}>Silence</button>
          </div>
        </Collapse>

        {/* controls: same slot, content swaps with a fade as the state changes */}
        <div key={mode} className="controls swap">
          {mode === "idle" && (
            <>
              <div className="chips">
                <span className="chips-label">Session goal</span>
                <button
                  className={`chip${goalMin === null ? " on" : ""}`}
                  onClick={() => pickGoal(null)}
                >
                  none
                </button>
                {PRESETS.map((m) => (
                  <button
                    key={m}
                    className={`chip${goalMin === m && !custom ? " on" : ""}`}
                    onClick={() => pickGoal(m)}
                  >
                    {m}m
                  </button>
                ))}
                <label
                  className={`chip-field${custom ? " on" : ""}`}
                  title="Custom goal in minutes (max 12 hours)"
                >
                  <input
                    type="number"
                    min="1"
                    max={MAX_GOAL_MIN}
                    step="1"
                    inputMode="numeric"
                    placeholder="custom"
                    value={custom}
                    onChange={(e) => {
                      const n = Math.floor(Number(e.target.value));
                      // clamp as you type so 12h is a hard ceiling
                      setCustom(
                        e.target.value === "" || !(n > 0)
                          ? e.target.value
                          : String(Math.min(n, MAX_GOAL_MIN)),
                      );
                      if (n > 0) setGoalMin(Math.min(n, MAX_GOAL_MIN));
                    }}
                  />
                  <span>min</span>
                </label>
              </div>
              <div className="transport">
                <button
                  className="tbtn primary"
                  disabled={pending || taskId === null}
                  onClick={begin}
                  title={goalMin ? `Start · ${goalMin} min goal` : "Start"}
                  aria-label="Start timer"
                >
                  <Play size={28} />
                </button>
              </div>
            </>
          )}

          {mode === "running" && (
            <>
              <div key={goalSec ? "g" : "n"} className="chips swap">
                <span className="chips-label">
                  {goalSec ? "Goal" : "Set goal"}
                </span>
                {goalSec ? (
                  <>
                    <button
                      className="chip"
                      disabled={pending || goalMinNow <= 5}
                      onClick={() => bump(-5)}
                    >
                      −5
                    </button>
                    <button
                      className="chip"
                      disabled={pending || goalMinNow + 5 > MAX_GOAL_MIN}
                      onClick={() => bump(5)}
                    >
                      +5
                    </button>
                    <button
                      className="chip"
                      disabled={pending || goalMinNow + 10 > MAX_GOAL_MIN}
                      onClick={() => bump(10)}
                    >
                      +10
                    </button>
                    <button
                      className="chip"
                      disabled={pending}
                      onClick={() => start(() => setGoal(null))}
                    >
                      clear
                    </button>
                  </>
                ) : (
                  PRESETS.map((m) => (
                    <button
                      key={m}
                      className="chip"
                      disabled={pending}
                      onClick={() =>
                        start(() => setGoal(Math.ceil(elapsed / 60000) + m))
                      }
                    >
                      +{m}m
                    </button>
                  ))
                )}
              </div>
              <div className="transport">
                <button
                  className={`tbtn${paused ? " primary" : ""}`}
                  disabled={pending}
                  onClick={() => {
                    setRinging(false);
                    start(() => (paused ? resumeTimer() : pauseTimer()));
                  }}
                  title={paused ? "Resume" : "Pause"}
                  aria-label={paused ? "Resume timer" : "Pause timer"}
                >
                  {paused ? <Play size={28} /> : <Pause size={28} />}
                </button>
                <button
                  className={`tbtn stop${reached ? " hot" : ""}`}
                  onClick={stopSession}
                  title={reached ? "Finish" : "Stop"}
                  aria-label={reached ? "Finish session" : "Stop timer"}
                >
                  <Stop size={26} />
                </button>
                {/* set apart from the transport pair: it is destructive, not a playback control */}
                <span className="transport-sep" aria-hidden />
                <button
                  className="icon-btn del"
                  disabled={pending}
                  title="Discard session"
                  aria-label="Discard session"
                  onClick={discard}
                >
                  <Trash size={18} />
                </button>
              </div>
            </>
          )}

          {mode === "stopping" && (
            <form
              className="fs-form"
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => {
                  await stopTimer(Number(progress) || 0, note);
                  void play("saved");
                });
              }}
            >
              {activeTask?.unit ? (
                <div className="stepper">
                  <div className="chips-label">How many {activeTask.unit}?</div>
                  <div className="stepper-row">
                    <button
                      type="button"
                      className="chip"
                      onClick={() =>
                        setProgress(
                          String(Math.max(0, (Number(progress) || 0) - 1)),
                        )
                      }
                    >
                      −
                    </button>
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
                    <button
                      type="button"
                      className="chip"
                      onClick={() =>
                        setProgress(String((Number(progress) || 0) + 1))
                      }
                    >
                      +
                    </button>
                  </div>
                  <div className="chips">
                    {[5, 10, 25].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="chip"
                        onClick={() =>
                          setProgress(String((Number(progress) || 0) + n))
                        }
                      >
                        +{n}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              <input
                className="note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Note (optional)"
              />
              <div className="fs-actions">
                <button className="btn big" disabled={pending}>
                  Save session
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={keepGoing}
                >
                  Keep going
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="strip">
          <div>
            <b>{dur(summary.todaySec)}</b>
            <span>today</span>
          </div>
          <div>
            <b>{dur(summary.weekSec)}</b>
            <span>last 7 days</span>
          </div>
          <div>
            <b>{summary.streak}d</b>
            <span>streak</span>
          </div>
        </div>
      </section>
      {confirmDialog}
    </div>
  );
}
