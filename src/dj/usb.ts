// USB sticks and music folders: write a drive other DJ software can read, and read one back.
//
// Layout written to the chosen drive or folder:
//   OpenProd/Music/Artist - Title.ext            the audio, as imported (no re-encoding)
//   OpenProd/Playlists/<name>.m3u8               one per playlist, relative paths (Engine DJ, VirtualDJ, Mixxx, djay)
//   OpenProd/rekordbox.xml                       BPM, grid, key, hot cues and playlists for Rekordbox
//   OpenProd/collection.nml                      the same for Traktor
//   _Serato_/Subcrates/OpenProd%%<name>.crate    crates Serato shows when the drive is plugged in
// Pioneer CDJs read Rekordbox's own database, which only Rekordbox writes: import rekordbox.xml there and export to the stick.

import { toRekordboxXml, toSeratoCrate, toTraktorNml, fromM3u, fromSeratoCrate, fromRekordboxXml, type DjTrack, type Playlist } from "./library.ts";
import { zip } from "../io/zip.ts";

export const AUDIO_EXT = /\.(mp3|wav|wave|aif|aiff|aifc|flac|ogg|oga|opus|m4a|mp4|aac|webm|alac|caf)$/i;

const safe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/\s+/g, " ").trim().slice(0, 120) || "track";
const extOf = (name: string) => (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? "wav").toLowerCase();

export type UsbFile = { path: string; data: Blob | Uint8Array | string };

// Every file the export writes, by path relative to the drive root.
export async function usbFiles(tracks: DjTrack[], playlists: Playlist[], audio: (id: string) => Promise<Blob | undefined>, volume: string): Promise<{ files: UsbFile[]; missing: number }> {
  const files: UsbFile[] = [];
  const names = new Map<string, string>();
  const used = new Set<string>();
  let missing = 0;
  for (const t of tracks) {
    const blob = await audio(t.id);
    if (!blob) { missing++; continue; }
    let base = safe(t.artist ? `${(t.artist+" - "+t.title).replace(/[\r\n]/g," ")}` : t.title), name = `${base}.${extOf(t.file)}`;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base} (${k}).${extOf(t.file)}`;
    used.add(name.toLowerCase());
    names.set(t.id, name);
    files.push({ path: `OpenProd/Music/${name}`, data: blob });
  }
  const have: DjTrack[] = tracks.filter((t) => names.has(t.id)).map((t) => ({ ...t, relative: undefined, file: names.get(t.id)! }));
  const byId = new Map(have.map((t) => [t.id, t]));
  const lists = [{ id: "all", name: "All tracks", tracks: have.map((t) => t.id) }, ...playlists];
  for (const p of lists) {
    const ts = p.tracks.map((id) => byId.get(id)).filter((t): t is DjTrack => !!t);
    files.push({ path: `OpenProd/Playlists/${safe(p.name)}.m3u8`, data: "#EXTM3U\n" + ts.map((t) => `#EXTINF:${Math.round(t.duration)},${(t.artist+" - "+t.title).replace(/[\r\n]/g," ")}\n../Music/${t.file}`).join("\n") + "\n" });
    files.push({ path: `_Serato_/Subcrates/OpenProd%%${safe(p.name)}.crate`, data: toSeratoCrate(ts.map((t) => `OpenProd/Music/${t.file}`)) });
  }
  // Absolute paths for Rekordbox and Traktor assume macOS (/Volumes/NAME). On Windows, fix the drive letter in Rekordbox's settings.
  const root = `/Volumes/${volume}/OpenProd/Music`;
  files.push({ path: "OpenProd/rekordbox.xml", data: toRekordboxXml(have, root, "OpenProd", playlists.map((p) => ({ name: p.name, ids: p.tracks.filter((id) => byId.has(id)) }))) });
  files.push({ path: "OpenProd/collection.nml", data: toTraktorNml(have, "OpenProd/Music", volume) });
  return { files, missing };
}

type Dir = FileSystemDirectoryHandle;
export const canPickFolder = () => typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === "function";

export async function pickFolder(mode: "read" | "readwrite"): Promise<Dir> {
  return (window as unknown as { showDirectoryPicker: (o: object) => Promise<Dir> }).showDirectoryPicker({ mode, id: "openprod-usb" });
}

export async function writeTo(dir: Dir, files: UsbFile[], progress?: (done: number, total: number) => void) {
  let done = 0;
  for (const f of files) {
    const parts = f.path.split("/");
    let d = dir;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
    const w = await fh.createWritable();
    await w.write(f.data as Blob);
    await w.close();
    progress?.(++done, files.length);
  }
}

export async function zipOf(files: UsbFile[]): Promise<Uint8Array> {
  const enc = new TextEncoder(), out: Record<string, Uint8Array> = {};
  for (const f of files) out[f.path] = typeof f.data === "string" ? enc.encode(f.data) : f.data instanceof Uint8Array ? f.data : new Uint8Array(await f.data.arrayBuffer());
  return zip(out);
}

// ---------- reading a drive or folder ----------

export type FolderScan = { audio: File[]; playlists: { name: string; files: string[] }[]; rekordbox: ReturnType<typeof fromRekordboxXml> };

export async function readFolder(dir: Dir): Promise<File[]> {
  const out: File[] = [];
  const walk = async (d: Dir, path: string, depth: number) => {
    if (depth > 8) return;
    for await (const [name, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
      if (name.startsWith(".") || name === "PIONEER" || name === "System Volume Information") continue;
      if (h.kind === "directory") await walk(h as Dir, `${path}${name}/`, depth + 1);
      else {
        const f = await (h as FileSystemFileHandle).getFile();
        Object.defineProperty(f, "relPath", { value: `${path}${name}` });
        out.push(f);
      }
    }
  };
  await walk(dir, "", 0);
  return out;
}

export const relPath = (f: File) => (f as File & { relPath?: string }).relPath || f.webkitRelativePath || f.name;

// Sorts a list of files from a folder pick into audio, playlists and collection files.
export async function scanFiles(files: File[]): Promise<FolderScan> {
  const scan: FolderScan = { audio: [], playlists: [], rekordbox: [] };
  for (const f of files) {
    const p = relPath(f), lower = p.toLowerCase();
    if (AUDIO_EXT.test(f.name)) scan.audio.push(f);
    else if (f.size>4194304 && /\.(m3u8?|crate|xml)$/.test(lower)) throw Error("Collection too large");
    else if (/\.m3u8?$/.test(lower)) { const r = fromM3u(await f.text()); scan.playlists.push({ name: f.name.replace(/\.m3u8?$/i, ""), files: r.files }); }
    else if (lower.endsWith(".crate") && lower.includes("subcrates")) {
      const name = f.name.replace(/\.crate$/i, "").split("%%").pop()!;
      scan.playlists.push({ name, files: fromSeratoCrate(new Uint8Array(await f.arrayBuffer())).map((x) => x.split("/").pop()!) });
    } else if (lower.endsWith(".xml") && (await f.slice(0, 400).text()).includes("DJ_PLAYLISTS")) scan.rekordbox.push(...fromRekordboxXml(await f.text()));
  }
  // Skip the "All tracks" list we write ourselves.
  scan.playlists = scan.playlists.filter((p) => p.name !== "All tracks" && p.files.length);
  return scan;
}
