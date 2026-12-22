import type { Project } from "../core/project.ts";

// Earlier versions of every song, kept in IndexedDB on this device. Autosave overwrites the song,
// so this is the way back after a bad edit or a closed tab.
export type Version = { id?: number; song: string; at: number; name: string; manual: boolean; json: string };
const KEEP = 40, EVERY = 3 * 60_000;
const last = new Map<string, number>();
let db: Promise<IDBDatabase> | null = null;

function open() {
  return (db ??= new Promise((res, rej) => {
    const r = indexedDB.open("openprod-history", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("versions", { keyPath: "id", autoIncrement: true }).createIndex("song", "song");
    r.onsuccess = () => res(r.result);
    r.onerror = () => { db = null; rej(r.error); };
  }));
}

const done = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// Autosaves keep one version every few minutes. A manual save always keeps one.
export async function keepVersion(song: string, p: Project, manual: boolean) {
  if (typeof indexedDB === "undefined") return;
  const now = Date.now();
  if (!manual && now - (last.get(song) ?? 0) < EVERY) return;
  last.set(song, now);
  const json = JSON.stringify(p);
  try {
    // Ask the browser not to clear this site's storage when the disk fills up.
    void navigator.storage?.persist?.();
    const all = await versions(song);
    if (all[0]?.json === json) return;
    const st = (await open()).transaction("versions", "readwrite").objectStore("versions");
    st.add({ song, at: now, name: p.name, manual, json } satisfies Version);
    for (const v of all.slice(KEEP - 1)) st.delete(v.id!);
  } catch { /* history is a safety net; saving the song still worked */ }
}

export async function versions(song: string): Promise<Version[]> {
  const st = (await open()).transaction("versions").objectStore("versions");
  return ((await done(st.index("song").getAll(song))) as Version[]).sort((a, b) => b.at - a.at);
}

export async function forget(song: string) {
  const all = await versions(song), st = (await open()).transaction("versions", "readwrite").objectStore("versions");
  for (const v of all) st.delete(v.id!);
}
