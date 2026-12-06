// Event sounds: Pixabay microinteraction files in public/sfx, see public/sfx/NOTICE.txt.
const FILES = {
  start: "/sfx/pluck-short.mp3", // timer started (pluck.mp3 cut to its dry part: the tail was mostly reverb)
  goal: "/sfx/upbeat.mp3", // session goal reached (repeats until silenced)
  saved: "/sfx/short_ambience.mp3", // session saved
  paused: "/sfx/pluck.mp3", // reminder: the timer has been paused for a while
} as const;

export type Cue = keyof typeof FILES;

let ctx: AudioContext | null = null;
let muted = false;
const buffers = new Map<Cue, AudioBuffer>();
const loading = new Map<Cue, Promise<AudioBuffer | null>>();

function load(cue: Cue): Promise<AudioBuffer | null> {
  const hit = loading.get(cue);
  if (hit) return hit;
  const p = (async () => {
    if (!ctx) return null;
    try {
      const res = await fetch(FILES[cue]);
      const buf = await ctx.decodeAudioData(await res.arrayBuffer());
      buffers.set(cue, buf);
      return buf;
    } catch {
      loading.delete(cue); // allow a retry later
      return null;
    }
  })();
  loading.set(cue, p);
  return p;
}

/** Must be called from a user gesture at least once so later sounds are allowed to play. */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    (Object.keys(FILES) as Cue[]).forEach((c) => void load(c)); // preload so cues fire instantly
  } catch {}
}

export function setMuted(m: boolean) {
  muted = m;
}

export async function play(cue: Cue) {
  if (muted || !ctx) return;
  const buf = buffers.get(cue) ?? (await load(cue));
  if (!buf || muted || !ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
}
