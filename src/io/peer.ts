// A direct line between two browsers. There is no server: the two sides swap one invite and one reply by hand,
// through any chat or mail.
export type Line = {
  send(m: unknown): void;
  file(id: string, blob: Blob): Promise<void>;
  close(): void;
  onMessage: (m: unknown) => void;
  onFile: (id: string, blob: Blob) => void;
  wants: (id: string, size: number) => boolean; // asked before a file is taken in
  onOpen: () => void;
  onClose: () => void;
  readonly open: boolean;
};

// Tells a browser its own address on the internet. Without it, people have to be on the same network.
const FINDER = "stun:stun.l.google.com:19302";
const PIECE = 16000, FULL = 1 << 20, MAX_TEXT = 200e6;

const pack = async (text: string) => {
  const b = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
async function unpack(code: string): Promise<RTCSessionDescriptionInit> {
  const b = Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const text = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  return { type: text[0] === "o" ? "offer" : "answer", sdp: text.slice(1) };
}
// Accepts a whole link or message with the code somewhere in it.
export const codeIn = (text: string, kind: "invite" | "reply") => text.match(kind === "invite" ? /OPI[A-Za-z0-9_-]{40,}/ : /OPR[A-Za-z0-9_-]{40,}/)?.[0] ?? "";

function connect(far: boolean) {
  const pc = new RTCPeerConnection(far ? { iceServers: [{ urls: FINDER }] } : {});
  const talk = pc.createDataChannel("talk", { negotiated: true, id: 1 }), files = pc.createDataChannel("files", { negotiated: true, id: 2 });
  files.binaryType = "arraybuffer";
  files.bufferedAmountLowThreshold = FULL / 2;
  let text = "", getting: { id: string; type: string; size: number; got: number; parts: ArrayBuffer[]; keep: boolean } | null = null, queue = Promise.resolve(), shut = false;
  const line: Line = {
    onMessage() {}, onFile() {}, wants: () => false, onOpen() {}, onClose() {},
    get open() { return talk.readyState === "open" && files.readyState === "open"; },
    send(m) {
      if (talk.readyState !== "open") return;
      const s = JSON.stringify(m);
      for (let i = 0; i < s.length || i === 0; i += PIECE) talk.send((i + PIECE < s.length ? "+" : ".") + s.slice(i, i + PIECE));
    },
    file(id, blob) {
      // One file after the other, and never more waiting than the line can take.
      return (queue = queue.then(async () => {
        if (files.readyState !== "open") return;
        files.send(JSON.stringify({ id, type: blob.type, size: blob.size }));
        for (let i = 0; i < blob.size; i += PIECE) {
          if (files.bufferedAmount > FULL) await new Promise<void>((r) => { files.onbufferedamountlow = () => r(); files.addEventListener("close", () => r(), { once: true }); });
          if (files.readyState !== "open") return;
          files.send(await blob.slice(i, i + PIECE).arrayBuffer());
        }
      }).catch(() => { /* the line closed */ }));
    },
    close() { if (shut) return; shut = true; pc.close(); line.onClose(); },
  };
  talk.onmessage = (e) => {
    if (typeof e.data !== "string" || (text.length + e.data.length > MAX_TEXT)) return line.close();
    text += e.data.slice(1);
    if (e.data[0] === "+") return;
    const s = text;
    text = "";
    let m: unknown;
    try { m = JSON.parse(s); } catch { return line.close(); }
    line.onMessage(m);
  };
  files.onmessage = (e) => {
    if (typeof e.data === "string") {
      try {
        const { id, type, size } = JSON.parse(e.data);
        if (typeof id !== "string" || !Number.isInteger(size) || size <= 0) throw 0;
        getting = { id, type: String(type), size, got: 0, parts: [], keep: line.wants(id, size) };
      } catch { line.close(); }
      return;
    }
    if (!getting) return;
    getting.got += e.data.byteLength;
    if (getting.keep) getting.parts.push(e.data);
    if (getting.got > getting.size) return line.close();
    if (getting.got === getting.size) { const g = getting; getting = null; if (g.keep) line.onFile(g.id, new Blob(g.parts, { type: /^audio\//.test(g.type) ? g.type : "audio/wav" })); }
  };
  const opened = () => { if (line.open) line.onOpen(); };
  talk.onopen = files.onopen = opened;
  talk.onclose = files.onclose = () => line.close();
  pc.onconnectionstatechange = () => { if (pc.connectionState === "failed" || pc.connectionState === "closed") line.close(); };
  return { pc, line };
}

// Waits until the browser knows its addresses, so one code carries everything.
const ready = (pc: RTCPeerConnection) => new Promise<void>((done) => {
  if (pc.iceGatheringState === "complete") return done();
  setTimeout(done, 5000);
  pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") done(); });
});

export async function invite(far: boolean) {
  const { pc, line } = connect(far);
  await pc.setLocalDescription(await pc.createOffer());
  await ready(pc);
  return { line, code: "OPI" + await pack("o" + pc.localDescription!.sdp), accept: async (reply: string) => pc.setRemoteDescription(await unpack(reply.slice(3))) };
}

export async function join(code: string, far: boolean) {
  const { pc, line } = connect(far);
  await pc.setRemoteDescription(await unpack(code.slice(3)));
  await pc.setLocalDescription(await pc.createAnswer());
  await ready(pc);
  return { line, reply: "OPR" + await pack("a" + pc.localDescription!.sdp) };
}
