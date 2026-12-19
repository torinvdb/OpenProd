// Builds public/library/vcsl.json from a file listing of the Versilian Community Sample Library (CC0).
// Usage: git clone --filter=blob:none --no-checkout https://github.com/sgossner/VCSL vcsl
//        git -C vcsl ls-tree -r --name-only HEAD > files.txt
//        node scripts/vcsl-catalog.mjs files.txt $(git -C vcsl rev-parse HEAD)
import { readFileSync, writeFileSync } from "node:fs";

const [list, sha] = process.argv.slice(2);
if (!list || !sha) { console.error("usage: node scripts/vcsl-catalog.mjs files.txt <commit>"); process.exit(1); }
const files = readFileSync(list, "utf8").split("\n").filter((f) => /\.wav$/i.test(f));

const NOTE = /(?:^|[_\s-])([A-Ga-g])([#b]?)(-?\d)(?=[_\s.-]|$)/;
const PC = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
// VCSL names notes with C3 = MIDI 60, so most sets sit one octave up from the name.
// Exceptions were found by measuring the pitch of one sample per instrument.
const SHIFT_DEFAULT = 12;
const SHIFT = {
  "fm-piano": 0, "grand-piano-steinway-b-nosus": 0, "grand-piano-steinway-b-sus": 0,
  "pipe-organ-loud": 0, "concert-harp": 0, "concert-harp-mf1": 0, "clavisynth": 24, "renaissance-organ-4": 24,
};
// Bells with unclear or inconsistent labels are left out.
const DROP = new Set(["tubular-bells-1", "tubular-bells-2", "tubular-glockenspiel"]);
const DYN = ["ppp", "pp", "p", "mp", "mf", "f", "ff", "fff"];
const SKIP = /(^|[_\s-])(rel|release|rels|fx|noise|pedal|pedoff|pedon|key ?off|keyup|hammer|harmonic)(?=[_\s.\d-]|$)/i;

function parse(name) {
  const base = name.replace(/\.wav$/i, "");
  const m = base.match(NOTE);
  if (!m) return null;
  const midi = (Number(m[3]) + 1) * 12 + PC[m[1].toLowerCase()] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  // Loudness rank from vl1/v2, dynamics marks, or soft/loud words.
  let vel = 0;
  const v = base.match(/(?:^|_)(?:vl|v|f)(\d)(?:_|$)/i);
  if (v) vel = Number(v[1]);
  const d = base.toLowerCase().split(/[_\s-]/).find((t) => DYN.includes(t));
  if (d) vel = DYN.indexOf(d) + 1;
  if (/(^|_)(soft|quiet)(_|$)/i.test(base)) vel = 1;
  if (/(^|_)(loud|hard)(_|$)/i.test(base)) vel = Math.max(vel, 3);
  const rr = Number(base.match(/(?:rr|_r)(\d+)/i)?.[1] ?? base.match(/_(\d)$/)?.[1] ?? 1);
  const art = base.replace(m[0], "_").replace(/(?:^|_)(?:vl|v|f)\d(?=_|$)/gi, "_").replace(/(?:rr|_r)\d+/gi, "_")
    .replace(new RegExp(`(^|_)(${DYN.join("|")})(?=_|$)`, "gi"), "_").replace(/_\d+$/, "").replace(/_+/g, "_").replace(/^_|_$/g, "");
  return { midi, vel, rr, art };
}

const byInst = new Map();
for (const f of files) {
  const parts = f.split("/");
  if (parts.length < 4) continue;
  const key = parts.slice(0, 3).join("/");
  (byInst.get(key) ?? byInst.set(key, []).get(key)).push(f);
}

const CAT = (path, name) => {
  if (/Piano|Harpsichord|TX81Z|Clavi/.test(path + name)) return "Keys";
  if (/Organ|Harmonica/.test(name)) return "Organ & Reeds";
  if (/Aerophones/.test(path)) return "Winds";
  if (/Chordophones/.test(path)) return "Strings & Plucked";
  if (/Glock|Marimba|Vibra|Xylo|Balafon|Bells|Chimes|Kalimba|Mbira|Nyunga|Glasses/.test(name)) return "Mallets & Bells";
  return "Percussion";
};

const items = [];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
for (const [key, fs] of byInst) {
  const name = key.split("/")[2];
  const parsed = fs.map((f) => ({ f, p: parse(f.split("/").pop()) }));
  const pitched = parsed.filter((x) => x.p).length / fs.length > 0.6 && !/Cymbal|Bell Tree|Legacy Snares/.test(name);
  if (pitched) {
    const groups = new Map();
    for (const { f, p } of parsed) {
      if (!p || SKIP.test(f.split("/").pop()) || /\/(Release|Rel|FX|Noise)[^/]*\//i.test(f)) continue;
      const g = f.split("/").slice(3, -1).join(" ") + "|" + p.art;
      (groups.get(g) ?? groups.set(g, []).get(g)).push({ f, ...p });
    }
    const ranked = [...groups.entries()].map(([g, zs]) => [g, zs, new Set(zs.map((z) => z.midi)).size]).filter(([, , n]) => n >= 5).sort((a, b) => b[2] - a[2]).slice(0, 3);
    for (const [g, zs] of ranked) {
      const vels = [...new Set(zs.map((z) => z.vel))].sort((a, b) => a - b);
      const keep = vels.length <= 3 ? vels : [vels[0], vels[Math.floor(vels.length / 2)], vels[vels.length - 1]];
      const zones = [];
      for (const z of zs) {
        if (!keep.includes(z.vel)) continue;
        const layer = keep.indexOf(z.vel);
        if (zones.some((y) => y[1] === z.midi && y[2] === layer)) continue; // first round robin only
        zones.push([z.f, z.midi, layer]);
      }
      zones.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
      const art = g.split("|")[0] || g.split("|")[1].replace(/^[^_]*_?/, "");
      const label = ranked.length > 1 && art ? `${name} (${art.replace(/_/g, " ")})` : name;
      const id = slug(label);
      if (DROP.has(id)) continue;
      const shift = SHIFT[id] ?? SHIFT_DEFAULT;
      for (const z of zones) z[1] += shift;
      items.push({ id, name: label, cat: CAT(key, name), type: "inst", layers: keep.length, zones });
    }
  } else {
    const groups = new Map();
    for (const f of fs) {
      const base = f.split("/").pop().replace(/\.wav$/i, "");
      const art = base.replace(/(?:rr|_r)\d+/gi, "").replace(/(?:^|_)(?:vl|v)\d(?=_|$)/gi, "").replace(new RegExp(`(^|_)(${DYN.join("|")})\\d?(?=_|$)`, "gi"), "").replace(/[-_]?\d+$/, "").replace(/_+/g, "_").replace(/^_|_$/g, "");
      (groups.get(art) ?? groups.set(art, []).get(art)).push(f);
    }
    for (const [art, gf] of groups) {
      // Loudest-sounding take first: prefer v2/vl3/f/ff names, then the first round robin.
      const score = (f) => { const p = parse("X_C4_" + f.split("/").pop()); return (p?.vel ?? 0) * 10 - (p?.rr ?? 1); };
      const pick = [...gf].sort((a, b) => score(b) - score(a));
      const label = `${name}: ${art.replace(/_/g, " ").replace(/\b(Mid|Sum|Main)\b/g, "").trim() || "hit"}`;
      items.push({ id: slug(label), name: label, cat: CAT(key, name), type: "hit", files: pick.slice(0, 4) });
    }
  }
}
const seen = new Set();
for (let i = items.length - 1; i >= 0; i--) if (seen.has(items[i].id)) items.splice(i, 1); else seen.add(items[i].id);
items.sort((a, b) => a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name));
const out = {
  id: "vcsl", name: "Versilian Community Sample Library", license: "CC0-1.0",
  source: "https://github.com/sgossner/VCSL", base: `https://raw.githubusercontent.com/sgossner/VCSL/${sha}/`, items,
};
writeFileSync(new URL("../public/library/vcsl.json", import.meta.url), JSON.stringify(out));
console.log(`${items.filter((i) => i.type === "inst").length} instruments, ${items.filter((i) => i.type === "hit").length} one-shots`);
