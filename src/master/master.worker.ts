import { master, type MasterOptions } from "./match.ts";

self.onmessage = (e: MessageEvent<{ ch: Float32Array[]; sr: number; opt: MasterOptions }>) => {
  try {
    const { out, report } = master(e.data.ch, e.data.sr, e.data.opt);
    (self as unknown as Worker).postMessage({ out, report }, out.map((c) => c.buffer));
  } catch (err) {
    (self as unknown as Worker).postMessage({ error: err instanceof Error ? err.message : String(err) });
  }
};
