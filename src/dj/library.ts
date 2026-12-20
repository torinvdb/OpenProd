// DJ library model plus exchange formats for other DJ software.

export type Cue = { n: number; sec: number; name?: string; end?: number }; // n = -1 for memory cues, end for loops
export type Anchor = { sec:number; bpm:number; meter:string; beat:number };
export type DjTrack = {
  relative?: string;
  grid?: Anchor[];
  average?: number;
  curated?: { key?:string; grid?:Anchor[]; average?:number };
  id: string;
  title: string;
  artist: string;
  file: string; // original file name
  duration: number;
  bpm: number;
  firstBeat: number; // seconds
  key: string; // Camelot code, for example "8A"
  keySource?: "score-tag" | "audio" | "embedded" | "manual" | "imported";
  gridSource?: "score-tag" | "audio" | "embedded" | "manual" | "imported";
  media?: import("./metadata.ts").Media;
  decoded?: { rate:number; channels:number };
  analysis?: { bpm:number; firstBeat:number; confidence:number; key:string; fit:number; varying:boolean; fullScale:boolean };
  score?: { bpm:number; firstBeat:number; key:string };
  keyName: string; // for example "Am"
  cues: Cue[];
  added: number;
  lufs?: number; // integrated loudness
  peak?: number; // true peak, dBTP
  format?: string; // file extension, lower case
  size?: number; // bytes
};

export type Playlist = { id: string; name: string; tracks: string[] };

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
const CUE_COLORS = [[230, 40, 40], [255, 140, 0], [240, 220, 0], [40, 200, 80], [0, 170, 230], [60, 80, 255], [180, 60, 230], [230, 60, 160]];

function locationUrl(folder: string, file: string) {
  const path = `${folder.replace(/\\/g, "/").replace(/\/$/, "")}/${file}`;
  const abs = path.startsWith("/") ? path : `/${path}`;
  return `file://localhost${abs.split("/").map(encodeURIComponent).join("/")}`;
}

// Rekordbox collection XML. Also read by Serato (via import tools), Engine DJ, VirtualDJ and djay.
export function toRekordboxXml(tracks: DjTrack[], folder: string, playlist = "OpenProd", extra: { name: string; ids: string[] }[] = []): string {
  const rows = tracks.map((t, i) => {
    const marks = t.cues.map((c) => {
      const col = c.n >= 0 ? CUE_COLORS[c.n % 8] : null;
      const loop = c.end !== undefined ? ` End="${c.end.toFixed(3)}"` : "";
      const color = col ? ` Red="${col[0]}" Green="${col[1]}" Blue="${col[2]}"` : "";
      return `<POSITION_MARK Name="${esc(c.name ?? "")}" Type="${c.end !== undefined ? 4 : 0}" Start="${c.sec.toFixed(3)}"${loop} Num="${c.n}"${color}/>`;
    }).join("");
    const grid = t.grid?.length ? t.grid : [{sec:t.firstBeat,bpm:t.bpm,meter:"4/4",beat:1}];
    const tempos = grid.map(a => `<TEMPO Inizio="${a.sec}" Bpm="${a.bpm}" Metro="${esc(a.meter)}" Battito="${a.beat}"/>`).join("");
    return `<TRACK TrackID="${i + 1}" Name="${esc(t.title)}" Artist="${esc(t.artist)}" TotalTime="${Math.round(t.duration)}" AverageBpm="${(t.average ?? t.bpm).toFixed(2)}" Tonality="${esc(t.keyName)}" Location="${esc(locationUrl(folder, t.relative ?? t.file))}">${tempos}${marks}</TRACK>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<DJ_PLAYLISTS Version="1.0.0">
  <PRODUCT Name="OpenProd" Version="0.2" Company="OpenProd"/>
  <COLLECTION Entries="${tracks.length}">
    ${rows.join("\n    ")}
  </COLLECTION>
  <PLAYLISTS>
    <NODE Type="0" Name="ROOT" Count="${1 + extra.length}">
      <NODE Name="${esc(playlist)}" Type="1" KeyType="0" Entries="${tracks.length}">${tracks.map((_, i) => `<TRACK Key="${i + 1}"/>`).join("")}</NODE>
      ${extra.map((p) => { const keys = p.ids.map((id) => tracks.findIndex((t) => t.id === id) + 1).filter((k) => k > 0); return `<NODE Name="${esc(p.name)}" Type="1" KeyType="0" Entries="${keys.length}">${keys.map((k) => `<TRACK Key="${k}"/>`).join("")}</NODE>`; }).join("\n      ")}
    </NODE>
  </PLAYLISTS>
</DJ_PLAYLISTS>
`;
}

// Paths are comparison keys only. Keep folder components, never open a location.
export function pathKey(raw: string) {
  const parts = raw.normalize("NFC").replaceAll("\\","/").split("/").filter(Boolean);
  if (raw.length > 4096 || parts.some(x => x === ".." || x === "." || /[\x00-\x1f]/.test(x))) throw Error("Invalid local path");
  return parts.join("/");
}

export function matchCollection(tracks:DjTrack[], rows:Partial<DjTrack>[]) {
  const chosen=new Map<DjTrack,Partial<DjTrack>>();
  const conflicts=new Set<DjTrack>();
  const index=new Map<string,DjTrack[]>(), counts=new Map<string,number>();
  for(const t of tracks){
    const list=index.get(t.file)??[];
    list.push(t);
    index.set(t.file,list);
  }
  for(const row of rows) if(row.file) counts.set(row.file,(counts.get(row.file)??0)+1);
  for(const row of rows){
    if(!row.file)continue;
    const list=index.get(row.file)??[];
    const remote=row.relative?.split("/").reverse()??[];
    let best=1, pick:DjTrack|undefined;
    for(const t of list){
      const local=t.relative?.split("/").reverse()??[];
      let n=0;
      while(n<local.length && local[n]===remote[n])n++;
      if(n>best){best=n;pick=t;}
      else if(n===best)pick=undefined;
    }
    // A loose file has no folder identity. Only one-to-one loose matches qualify.
    if(best===1 && list.length===1 && !list[0].relative && counts.get(row.file)===1)pick=list[0];
    if(!pick)continue;
    if(chosen.has(pick))conflicts.add(pick);
    chosen.set(pick,row);
  }
  for(const t of conflicts)chosen.delete(t);
  return chosen;
}

export function fromRekordboxXml(xml: string): Partial<DjTrack>[] {
  if (xml.length>4194304 || /<!|<\?(?!xml\s)/i.test(xml)) throw Error("Unsafe XML");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if(doc.documentElement.tagName!=="DJ_PLAYLISTS" || doc.querySelector("parsererror") ||
      !doc.querySelector("DJ_PLAYLISTS > COLLECTION")) throw Error("Invalid collection");
  const tracks=doc.querySelectorAll("DJ_PLAYLISTS > COLLECTION > TRACK");
  if(tracks.length>10000) throw Error("Collection too large");
  return Array.from(tracks).map((el) => {
    const loc = decodeURIComponent(el.getAttribute("Location") ?? "");
    if(!/^file:\/\/(localhost)?\//i.test(loc) || /[\x00-\x1f]/.test(loc)) throw Error("Invalid file location");
    const relative=pathKey(loc.replace(/^file:\/\/(localhost)?\//i,""));
    const average=Number(el.getAttribute("AverageBpm")??0);
    if(!Number.isFinite(average) || average<0 || average>400) throw Error("Invalid average");
    const nodes=el.querySelectorAll("TEMPO");
    if(nodes.length>4096)throw Error("Too many tempo anchors");
    let previous=-1;
    const grid=Array.from(nodes,node=>{
      const sec=Number(node.getAttribute("Inizio")??0), bpm=Number(node.getAttribute("Bpm")??average);
      const meter=node.getAttribute("Metro")??"4/4", beat=Number(node.getAttribute("Battito")??1);
      if(!Number.isFinite(sec) || sec<=previous || sec<0 || !(bpm>=20 && bpm<=400) ||
          !/^[1-9]\d?\/[1-9]\d?$/.test(meter) || !Number.isInteger(beat) || beat<1 || beat>parseInt(meter))
        throw Error("Invalid grid");
      previous=sec;
      return {sec,bpm,meter,beat};
    });
    const bpm=grid[0]?.bpm??average, firstBeat=grid[0]?.sec;
    if(el.querySelectorAll("POSITION_MARK").length>128) throw Error("Too many cues");
    return {
      title: el.getAttribute("Name") ?? "",
      artist: el.getAttribute("Artist") ?? "",
      file: relative.split("/").pop() ?? "", relative, grid, average:average||undefined,
      bpm, firstBeat,
      keyName: el.getAttribute("Tonality") ?? "",
      cues: Array.from(el.querySelectorAll("POSITION_MARK")).map((m) => ({
        n: Number(m.getAttribute("Num") ?? -1),
        sec: Number(m.getAttribute("Start") ?? 0),
        name: m.getAttribute("Name") ?? undefined,
        end: m.getAttribute("End") ? Number(m.getAttribute("End")) : undefined,
      })).filter(c=>Number.isInteger(c.n) && c.n>=-1 && c.n<8 && Number.isFinite(c.sec) && c.sec>=0 &&
        (c.end===undefined || (Number.isFinite(c.end) && c.end>c.sec))),
    };
  });
}

// Traktor collection.nml
export function toTraktorNml(tracks: DjTrack[], folder: string, volume = ""): string {
  const dir = "/:" + folder.replace(/\\/g, "/").split("/").filter(Boolean).join("/:") + "/:";
  const entries = tracks.map((t) => {
    const cues = [
      `<CUE_V2 NAME="AutoGrid" DISPL_ORDER="0" TYPE="4" START="${(t.firstBeat * 1000).toFixed(3)}" LEN="0" REPEATS="-1" HOTCUE="-1"/>`,
      ...t.cues.map((c) => `<CUE_V2 NAME="${esc(c.name ?? "")}" DISPL_ORDER="0" TYPE="${c.end !== undefined ? 5 : 0}" START="${(c.sec * 1000).toFixed(3)}" LEN="${c.end !== undefined ? ((c.end - c.sec) * 1000).toFixed(3) : 0}" REPEATS="-1" HOTCUE="${c.n}"/>`),
    ].join("");
    return `<ENTRY TITLE="${esc(t.title)}" ARTIST="${esc(t.artist)}"><LOCATION DIR="${esc(dir)}" FILE="${esc(t.file)}" VOLUME="${esc(volume)}" VOLUMEID=""/><INFO PLAYTIME="${Math.round(t.duration)}" KEY="${esc(t.keyName)}"/><TEMPO BPM="${t.bpm.toFixed(6)}" BPM_QUALITY="100.000000"/>${cues}</ENTRY>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>
<NML VERSION="19"><HEAD COMPANY="www.native-instruments.com" PROGRAM="Traktor"/>
<COLLECTION ENTRIES="${tracks.length}">${entries.join("\n")}</COLLECTION>
</NML>
`;
}

// Extended M3U. Serato, Engine DJ, VirtualDJ, Mixxx, Traktor and Rekordbox all import it.
export function toM3u(tracks: DjTrack[], folder: string): string {
  const base = folder.replace(/\\/g, "/").replace(/\/$/, "");
  if(/[\r\n]/.test(base) || tracks.some(t=>/[\r\n]/.test(t.file))) throw Error("Invalid playlist path");
  return "#EXTM3U\n" + tracks.map((t) => `#EXTINF:${Math.round(t.duration)},${(t.artist+" - "+t.title).replace(/[\r\n]/g," ")}\n${base}/${t.file}`).join("\n") + "\n";
}

// ---------- browser storage (IndexedDB) ----------

const DB = "openprod-library";
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = (e) => {
      if (e.oldVersion < 1) {
        r.result.createObjectStore("tracks", { keyPath: "id" });
        r.result.createObjectStore("audio");
      }
      if (e.oldVersion < 2) r.result.createObjectStore("playlists", { keyPath: "id" });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const tx = async <T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const d = await db();
  return new Promise<T>((res, rej) => {
    const r = f(d.transaction(store, mode).objectStore(store));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
};
export const library = {
  all: () => tx<DjTrack[]>("tracks", "readonly", (s) => s.getAll() as IDBRequest<DjTrack[]>),
  put: (t: DjTrack) => tx("tracks", "readwrite", (s) => s.put(t)),
  remove: async (id: string) => { await tx("tracks", "readwrite", (s) => s.delete(id)); await tx("audio", "readwrite", (s) => s.delete(id)); await tx("audio","readwrite",s=>s.delete("wave:"+id)); },
  generated: () => tx<{id:string;name:string}[]>("audio","readonly", s =>
    s.getAll(IDBKeyRange.bound("generated:", "generated:\uffff"))),
  async saveGenerated(id:string, name:string, audio:Blob) {
    const d = await db();
    try {
      await new Promise<void>((resolve,reject) => {
        const tr = d.transaction("audio","readwrite");
        tr.oncomplete = () => resolve();
        tr.onabort = () => reject(tr.error);
        const store = tr.objectStore("audio");
        store.add(audio,"sample:"+id);
        store.add({id,name},"generated:"+id);
      });
    } finally { d.close(); }
  },
  async putSamples(files: Map<string, Blob>) {
    if (!files.size) return;
    const d = await db();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = d.transaction("audio", "readwrite");
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        for (const [id, blob] of files) transaction.objectStore("audio").put(blob, "sample:" + id);
      });
    } finally { d.close(); }
  },
  putAudio: (id: string, data: Blob) => tx("audio", "readwrite", (s) => s.put(data, id)),
  audio: (id: string) => tx<Blob | undefined>("audio", "readonly", (s) => s.get(id) as IDBRequest<Blob | undefined>),
  playlists: () => tx<Playlist[]>("playlists", "readonly", (s) => s.getAll() as IDBRequest<Playlist[]>),
  putPlaylist: (p: Playlist) => tx("playlists", "readwrite", (s) => s.put(p)),
  removePlaylist: (id: string) => tx("playlists", "readwrite", (s) => s.delete(id)),
};

// Reads an M3U or M3U8 playlist into the file names it lists (paths are dropped; tracks match by name).
export function fromM3u(text: string): { name: string; files: string[] } {
  if(text.length>4194304)throw Error("Playlist too large");
  const files = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    .filter(l=>!/^([a-z]+:)?\/\//i.test(l) || /^file:\/\/(localhost)?\//i.test(l))
    .map((l) => decodeURIComponent(l.replace(/^file:\/\/(localhost)?/, "")).replace(/\\/g, "/").split("/").pop() ?? "");
  return { name: "", files: files.filter(Boolean) };
}

// Serato crate: "vrsn" header then one "otrk" per track holding a "ptrk" path, all UTF-16BE.
// Paths are relative to the root of the drive the crate lives on.
export function toSeratoCrate(paths: string[]): Uint8Array {
  const u16 = (s: string) => { const b = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { b[i * 2] = s.charCodeAt(i) >> 8; b[i * 2 + 1] = s.charCodeAt(i) & 255; } return b; };
  const tag = (name: string, body: Uint8Array) => {
    const out = new Uint8Array(8 + body.length);
    for (let i = 0; i < 4; i++) out[i] = name.charCodeAt(i);
    new DataView(out.buffer).setUint32(4, body.length);
    out.set(body, 8);
    return out;
  };
  const parts = [tag("vrsn", u16("1.0/Serato ScratchLive Crate")), ...paths.map((p) => tag("otrk", tag("ptrk", u16(p))))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export function fromSeratoCrate(b: Uint8Array): string[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out: string[] = [];
  const str = (o: number, n: number) => { let s = ""; for (let i = 0; i + 1 < n; i += 2) s += String.fromCharCode(v.getUint16(o + i)); return s; };
  const walk = (o: number, end: number, depth=0) => {
    if(depth>2 || end>b.length || b.length>4194304)throw Error("Invalid crate");
    while (o + 8 <= end) {
      const name = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]), len = v.getUint32(o + 4);
      if(len>end-o-8)throw Error("Truncated crate");
      if (name === "otrk") walk(o + 8, o + 8 + len,depth+1);
      else if (name === "ptrk") out.push(str(o + 8, len));
      o += 8 + len;
    }
  };
  walk(0, b.length);
  return out;
}
