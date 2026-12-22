import { work, type Job } from "./clip-audio.ts";

self.onmessage = (e: MessageEvent<{ id: number; chans: Float32Array[]; sampleRate: number; job: Job }>) => {
  const { id, chans, sampleRate, job } = e.data;
  try {
    const out = work(chans, sampleRate, job);
    self.postMessage({ id, chans: out }, { transfer: out.map((c) => c.buffer) });
  } catch (err) { self.postMessage({ id, error: String(err) }); }
};
