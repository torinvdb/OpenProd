import { detectKey, detectTempo, mono, waveform } from "./analysis.ts";
import { integratedLufs, toDb, truePeak } from "../master/loudness.ts";

self.onmessage = (e: MessageEvent<{ id: string; ch: Float32Array[]; sr: number }>) => {
  const { id, ch, sr } = e.data;
  const x = mono(ch);
  const tempo = detectTempo(x, sr);
  let fit = 0;
  const key = detectKey(x, sr, score => { fit = score; });
  const edge = Math.floor(x.length / 3);
  const varying = edge > 12 * sr && Math.abs(detectTempo(x.subarray(0,edge),sr).bpm - detectTempo(x.subarray(-edge),sr).bpm) > 2;
  const fullScale = ch.some(c => c.some(v => Math.abs(v) >= 1));
  const columns = Math.ceil((x.length / sr) * 100);
  const wf = waveform(ch, sr, columns);
  const loud = { lufs: Math.round(integratedLufs(ch, sr) * 10) / 10, peak: Math.round(toDb(truePeak(ch)) * 10) / 10 };
  (self as unknown as Worker).postMessage({ id, tempo, key, wf, loud, fit, varying, fullScale }, [wf.low.buffer, wf.mid.buffer, wf.high.buffer]);
};
