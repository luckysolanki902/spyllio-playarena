const names = [
  "tile",
  "flip",
  "draw",
  "join",
  "tick",
  "go",
  "correct",
  "fail",
  "victory",
  "defeat",
  "tie",
  "theme",
] as const;
type Cue = (typeof names)[number];
export const defaults = { music: 16, effects: 55, reduce: false };
let prefs = defaults;
let ctx: AudioContext | undefined, music: GainNode, effects: GainNode;
const samples = new Map<Cue, AudioBuffer>();
let lastTap = 0,
  lastDraw = 0,
  duckTimer: number;
function levels() {
  if (!ctx) return;
  music.gain.setTargetAtTime(prefs.music * 0.007, ctx.currentTime, 0.12);
  effects.gain.setTargetAtTime(prefs.effects * 0.009, ctx.currentTime, 0.02);
}
export function configure(next: typeof defaults) {
  prefs = next;
  levels();
  document.documentElement.classList.toggle("still", next.reduce);
  try {
    localStorage.setItem("ghost.audio", JSON.stringify(next));
  } catch {}
}
export function unlock() {
  if (!window.AudioContext || document.hidden) return;
  if (!ctx) {
    const ac = (ctx = new AudioContext());
    music = ac.createGain();
    effects = ac.createGain();
    music.gain.value = 0;
    music.connect(ac.destination);
    effects.connect(ac.destination);
    levels();
    names.forEach(async (name) => {
      try {
        const data = await fetch("/audio/" + name + ".mp3");
        const buffer = await ac.decodeAudioData(await data.arrayBuffer());
        samples.set(name, buffer);
        if (name === "theme") {
          const loop = ac.createBufferSource();
          loop.buffer = buffer;
          loop.loop = true;
          loop.connect(music);
          loop.start();
        }
      } catch {
        /* The match works offline from the sound assets. */
      }
    });
  }
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
}
export function visibility() {
  if (document.hidden) void ctx?.suspend();
  else if (ctx) unlock();
}
function cue(name: Cue, gain = 1, rate = 1) {
  const sample = samples.get(name);
  if (
    !ctx ||
    !sample ||
    document.hidden ||
    !prefs.effects ||
    ctx.state !== "running"
  )
    return;
  if (name === "tile" && performance.now() - lastTap < 45) return;
  if (name === "tile") lastTap = performance.now();
  if (name === "draw" && performance.now() - lastDraw < 220) return;
  if (name === "draw") lastDraw = performance.now();
  if (
    ["victory", "defeat", "tie"].includes(name) ||
    name === "correct" ||
    name === "go"
  ) {
    music.gain.setTargetAtTime(prefs.music * 0.002, ctx.currentTime, 0.03);
    clearTimeout(duckTimer);
    duckTimer = window.setTimeout(levels, sample.duration * 900);
  }
  const source = ctx.createBufferSource(),
    level = ctx.createGain();
  source.buffer = sample;
  source.playbackRate.value = rate;
  level.gain.value = gain;
  source.connect(level);
  level.connect(effects);
  source.start();
}
export const sfx = {
  click: () => cue("tile", 0.46, 0.91),
  pop: () => cue("tile", 0.56, 0.98 + Math.random() * 0.12),
  correct: () => cue("correct", 0.72),
  win: () => cue("victory", 0.88),
  loss: () => cue("defeat", 0.78),
  tie: () => cue("tie", 0.78),
  fail: () => cue("fail", 0.65),
  flip: () => cue("flip", 0.46),
  join: () => cue("join", 0.65),
  tick: () => cue("tick", 0.48),
  go: () => cue("go", 0.76),
  send: () => cue("flip", 0.48, 1.22),
  hover: () => cue("tile", 0.14, 1.18),
  draw: () => cue("draw", 0.32, 0.9 + Math.random() * 0.2),
  guess: () => cue("correct"),
  reveal: () => cue("join", 0.52, 1.3),
};
