import { detectKey, detectTempo, mono, waveform } from "./analysis.ts";
import { integratedLufs, toDb, truePeak } from "../master/loudness.ts";

self.onmessage = (e: MessageEvent<{ id: string; ch: Float32Array[]; sr: number }>) => {
  const { id, ch, sr } = e.data;
  const x = mono(ch);
  const tempo = detectTempo(x, sr);
  const key = detectKey(x, sr);
  const columns = Math.ceil((x.length / sr) * 100);
  const wf = waveform(ch, sr, columns);
  const loud = { lufs: Math.round(integratedLufs(ch, sr) * 10) / 10, peak: Math.round(toDb(truePeak(ch)) * 10) / 10 };
  (self as unknown as Worker).postMessage({ id, tempo, key, wf, loud }, [wf.low.buffer, wf.mid.buffer, wf.high.buffer]);
};
