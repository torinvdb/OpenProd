// Makes factory sounds away from the page, so loading a kit never holds up the screen or the notes.
import { renderFactory } from "./factory.ts";

self.onmessage = (e: MessageEvent<{ n: number; id: string; sr: number }>) => {
  const { n, id, sr } = e.data;
  const r = renderFactory(id, sr);
  self.postMessage({ n, r }, { transfer: [...new Set(r?.ch.map((c) => c.buffer as ArrayBuffer) ?? [])] });
};
