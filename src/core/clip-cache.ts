import { clipOf, type Project } from "./project.ts";
import { jobKey, partsOf, planOf, type Job, type Part } from "./clip-audio.ts";
import { flatTime, timeMap, type TimeMap } from "./time.ts";

const LIMIT = 300e6; // bytes of processed audio kept in memory

// What the engine needs to play one part of a clip. `read` gives the second of `buffer` heard at a beat of the clip.
export type Playable = { buffer: AudioBuffer; rate: number; read: (beat: number) => number };

// Stretched, tuned, transposed and reversed versions of clips, made in a worker and kept.
export class ClipCache {
  private made = new Map<string, AudioBuffer>();
  private busy = new Map<string, Promise<void>>();
  private wait = new Map<number, (m: { chans?: Float32Array[]; error?: string }) => void>();
  private worker: Worker | null = null;
  private n = 0;
  private keep: Set<string> | null = null; // what an export under way still needs
  onReady: (() => void) | null = null;
  private source: (id: string) => AudioBuffer | undefined;
  constructor(source: (id: string) => AudioBuffer | undefined) { this.source = source; }

  get working() { return this.busy.size; }

  // The buffer to play now. Until the processed version is ready, the plain recording stands in.
  get(part: Part, base: number, time: TimeMap, key: Project["key"]): Playable | null {
    const src = this.source(part.audio.s);
    if (!src) return null;
    const plan = planOf(part.audio, part.from, part.to, base, time, key);
    if (!plan.job) return { buffer: src, rate: plan.rate, read: plan.read };
    const id = jobKey(part.audio.s, plan.job), hit = this.made.get(id);
    if (hit) { this.made.delete(id); this.made.set(id, hit); return { buffer: hit, rate: plan.rate, read: plan.read }; }
    void this.make(id, src, plan.job);
    return { buffer: src, rate: plan.rawRate, read: plan.raw };
  }

  // Makes everything a project needs before an export, and holds on to it until `done`.
  async prepare(p: Project, mode: "session" | "arrange" = "arrange") {
    const need = new Map<string, [AudioBuffer, Job]>(), time = mode === "arrange" ? timeMap(p) : flatTime(p.bpm);
    for (const t of p.tracks) for (const pl of t.lane) {
      const clip = clipOf(t, pl.clip), origin = pl.start - (pl.off ?? 0);
      if (!clip?.audio || clip.len <= 0) continue;
      for (let k = Math.max(0, Math.floor((pl.start - origin) / clip.len)); origin + k * clip.len < pl.start + pl.len; k++) for (const part of partsOf(clip.audio, clip.len)) {
        const src = this.source(part.audio.s), job = planOf(part.audio, part.from, part.to, origin + k * clip.len, time, p.key).job;
        if (src && job) need.set(jobKey(part.audio.s, job), [src, job]);
      }
    }
    this.keep = new Set(need.keys());
    await Promise.all([...need].filter(([k]) => !this.made.has(k)).map(([k, [src, job]]) => this.make(k, src, job)));
  }
  done() { this.keep = null; this.trim(); }

  private trim() {
    let size = 0;
    for (const b of this.made.values()) size += b.length * b.numberOfChannels * 4;
    for (const [k, b] of this.made) {
      if (size <= LIMIT) return;
      if (this.keep?.has(k)) continue;
      this.made.delete(k);
      size -= b.length * b.numberOfChannels * 4;
    }
  }

  private make(key: string, src: AudioBuffer, job: Job): Promise<void> {
    const on = this.busy.get(key);
    if (on) return on;
    this.worker ??= this.start();
    const id = this.n++;
    const done = new Promise<void>((res) => {
      this.wait.set(id, (m) => {
        this.busy.delete(key);
        if (m.chans) {
          const b = new AudioBuffer({ numberOfChannels: m.chans.length, length: m.chans[0].length, sampleRate: src.sampleRate });
          m.chans.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
          this.made.set(key, b);
          this.trim();
        }
        res();
        this.onReady?.();
      });
    });
    this.busy.set(key, done);
    const chans = Array.from({ length: src.numberOfChannels }, (_, i) => src.getChannelData(i).slice());
    this.worker.postMessage({ id, chans, sampleRate: src.sampleRate, job }, chans.map((c) => c.buffer));
    return done;
  }

  private start() {
    const w = new Worker(new URL("./clip.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e) => { const f = this.wait.get(e.data.id); this.wait.delete(e.data.id); f?.(e.data); };
    return w;
  }
}
