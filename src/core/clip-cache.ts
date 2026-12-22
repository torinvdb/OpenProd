import type { ClipAudio, Project } from "./project.ts";
import { clipsOf } from "./project.ts";
import { jobKey, jobOf, type Job } from "./clip-audio.ts";

const LIMIT = 48; // processed clips kept in memory

// Stretched, tuned, transposed and reversed versions of clips, made in a worker and kept.
export class ClipCache {
  private made = new Map<string, AudioBuffer>();
  private busy = new Map<string, Promise<void>>();
  private wait = new Map<number, (m: { chans?: Float32Array[]; error?: string }) => void>();
  private worker: Worker | null = null;
  private n = 0;
  onReady: (() => void) | null = null;
  private source: (id: string) => AudioBuffer | undefined;
  constructor(source: (id: string) => AudioBuffer | undefined) { this.source = source; }

  get working() { return this.busy.size; }

  // The buffer to play now. `ready` is false while the processed version is still being made.
  get(a: ClipAudio, p: Project): { buffer: AudioBuffer; ready: boolean } | null {
    const src = this.source(a.s);
    if (!src) return null;
    const job = jobOf(a, p.bpm, p.key);
    if (!job) return { buffer: src, ready: true };
    const key = jobKey(a.s, job), hit = this.made.get(key);
    if (hit) { this.made.delete(key); this.made.set(key, hit); return { buffer: hit, ready: true }; }
    void this.make(key, src, job);
    return { buffer: src, ready: false };
  }

  // Makes everything a project needs, before an export.
  async prepare(p: Project) {
    const jobs: Promise<void>[] = [];
    for (const t of p.tracks) for (const c of clipsOf(t)) {
      const src = c.audio && this.source(c.audio.s), job = c.audio && jobOf(c.audio, p.bpm, p.key);
      if (src && job) { const key = jobKey(c.audio!.s, job); if (!this.made.has(key)) jobs.push(this.make(key, src, job)); }
    }
    await Promise.all(jobs);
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
          while (this.made.size > LIMIT) this.made.delete(this.made.keys().next().value!);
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
