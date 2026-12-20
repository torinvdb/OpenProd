// One visual clock. Nothing here starts or delays the audio engine.
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ease = (n: number) => n * n * (3 - 2 * n);
export const contactMs = 480;
const rampMs = 300, coastMs = 520, rate = 360 / 1800;
export const parked = { swing: 0, lift: 0, angle: 0, speed: 0 };
type Pose = typeof parked;

export function pose(start: Pose, playing: boolean, elapsed: number): Pose {
  if (!playing && !start.swing && !start.lift && !start.speed) return start;
  const t = Math.max(0, elapsed);
  const rise = ease(clamp(t / 100));
  const swing = ease(clamp((t - 100) / 265));
  const fall = ease(clamp((t - 365) / (contactMs - 365)));
  const settle = clamp((t - contactMs) / 82);
  const lift = (start.lift + (1 - start.lift) * rise) * (1 - fall) + (settle < 1 ? 0.065 * Math.sin(settle * Math.PI) : 0);
  // Integrate platter velocity so a reversal never jumps back to zero degrees.
  const delay = playing ? contactMs : 0;
  const duration = playing ? rampMs : coastMs;
  const run = Math.max(0, t - delay);
  const u = clamp(run / duration);
  const target = Number(playing);
  const speed = start.speed + (target - start.speed) * u;
  const travel = Math.min(delay, t) * start.speed + duration * u * (start.speed + speed) / 2
    + Math.max(0, run - duration) * target;
  return { swing: start.swing + (target - start.swing) * swing, lift, speed, angle: (start.angle + rate * travel) % 360 };
}

type Motion = { start: Pose; at: number; on: boolean };
let motions = new Map<string, Motion>();
let frame = 0;

export function reducedMotion() {
  return document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// The shell is replaced on each render. Retain time and position by control ID,
// and discard entries for clips and views that have gone away.
export function syncRecords(root: HTMLElement) {
  cancelAnimationFrame(frame);
  const now = performance.now();
  const reduced = reducedMotion();
  const next = new Map<string, Motion>();
  const active: ((t: number) => boolean)[] = [];
  for (const el of root.querySelectorAll<HTMLElement>("[data-turn], .needle")) {
    const button = el.closest("button");
    const key = el.dataset.turn || button?.dataset.control || button?.textContent?.trim();
    if (!key) continue;
    const on = el.classList.contains("is-playing");
    const previous = motions.get(key);
    const start = previous ? pose(previous.start, previous.on, now - previous.at) : parked;
    const m = previous?.on === on ? previous : { start, at: now, on };
    next.set(key, m);
    const arm = el.querySelector<SVGElement>(".needle-arm,.ia-arm,.brand-arm");
    const discs = el.querySelectorAll<SVGElement>(".record-spin,.needle-disc,.pressing");
    if (button?.matches(".play, .launch")) button.setAttribute("aria-pressed", String(on));
    const intro = arm?.classList.contains("ia-arm");
    let settled = false;
    const draw = (time: number) => {
      const dt = time - m.at;
      const p = reduced ? { ...parked, swing: Number(on) } : pose(m.start, on, dt);
      if (arm && !settled) {
        settled = dt >= 562;
        arm.style.transform = `rotate(${-19 * (1 - p.swing)}deg) scale(${1 + p.lift * 0.03})`;
        if (intro) arm.style.filter = `drop-shadow(0 ${0.6 + p.lift * 2.5}px ${0.6 + p.lift}px #0009)`;
      }
      for (const disc of discs) disc.style.transform = `rotate(${p.angle}deg)`;
      return !reduced && (on || (m.start.swing > 0 || m.start.lift > 0 || m.start.speed > 0) && dt < 570);
    };
    if (draw(now)) active.push(draw);
  }
  motions = next;
  const tick = (t: number) => {
    for (let i = active.length - 1; i >= 0; i--) if (!active[i](t)) active.splice(i, 1);
    if (active.length) frame = requestAnimationFrame(tick);
  };
  if (active.length) frame = requestAnimationFrame(tick);
}
