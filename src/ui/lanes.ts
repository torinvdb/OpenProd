import { uid, clipOf, type Placement, type Track } from "../core/project.ts";

// Edits on the blocks of one timeline track. No screen code, so tests can use them.

// Clears room on a track for something new: blocks underneath are trimmed, split or removed.
export function carve(t: Track, start: number, end: number, keep?: Set<Placement>) {
  for (const pl of [...t.lane]) {
    if (keep?.has(pl)) continue;
    const a = pl.start, b = pl.start + pl.len;
    if (b <= start + 1e-6 || a >= end - 1e-6) continue;
    if (a < start - 1e-6 && b > end + 1e-6) t.lane.push({ ...pl, start: end, len: b - end, off: (pl.off ?? 0) + end - a });
    if (a < start - 1e-6) pl.len = start - a;
    else if (b > end + 1e-6) { pl.off = (pl.off ?? 0) + end - a; pl.start = end; pl.len = b - end; }
    else t.lane.splice(t.lane.indexOf(pl), 1);
  }
}

// Cuts a block in two at a beat. Both halves play the same clip from different points.
export function split(t: Track, pl: Placement, beat: number): Placement | null {
  const into = beat - pl.start;
  if (into <= 1e-6 || into >= pl.len - 1e-6) return null;
  const right: Placement = { ...pl, start: beat, len: pl.len - into, off: (pl.off ?? 0) + into };
  pl.len = into;
  t.lane.push(right);
  return right;
}

// Gives a block its own copy of the clip, so editing it leaves the other blocks alone.
export function makeUnique(t: Track, pl: Placement) {
  const c = clipOf(t, pl.clip);
  if (!c) return null;
  const copy = { ...structuredClone(c), id: uid("c") };
  (t.pool ??= []).push(copy);
  pl.clip = copy.id;
  return copy;
}

// Timeline-only clips that no block uses any more.
export function sweep(t: Track) {
  if (t.pool) t.pool = t.pool.filter((c) => t.lane.some((p) => p.clip === c.id));
}
