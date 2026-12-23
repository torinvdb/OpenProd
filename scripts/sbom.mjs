// Writes the software bill of materials (CycloneDX 1.6) for the desktop app to stdout.
//   scope "required"   what the app ships: Electron with its Chromium and Node.js, and the font
//   scope "excluded"   the tools that built it, from both lockfiles
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const json = (f) => JSON.parse(read(f));
const repo = "https://github.com/torinvdb/OpenProd";
const { version } = json("package.json");
const purl = (name, v) => `pkg:npm/${name.replace("@", "%40")}@${v}`;
const spdx = (l) => (/ (OR|AND|WITH) /.test(l) ? [{ expression: l }] : [{ license: { id: l } }]);

const tools = new Map();
for (const lock of ["package-lock.json", "desktop/package-lock.json"]) {
  for (const [path, p] of Object.entries(json(lock).packages)) {
    if (!path) continue;
    const name = p.name ?? path.split("node_modules/").at(-1), ref = purl(name, p.version);
    const [alg, sum] = p.integrity.split("-");
    tools.set(ref, {
      type: "library", "bom-ref": ref, name, version: p.version, purl: ref, scope: "excluded",
      hashes: [{ alg: alg.replace("sha", "SHA-"), content: Buffer.from(sum, "base64").toString("hex") }],
      ...(p.license && { licenses: spdx(p.license) }),
    });
  }
}

// Electron names the Chromium and Node.js versions it is built from in its DEPS file.
const electron = [...tools.values()].find((t) => t.name === "electron");
const res = await fetch(`https://raw.githubusercontent.com/electron/electron/v${electron.version}/DEPS`);
if (!res.ok) throw new Error(`Electron ${electron.version} DEPS: ${res.status}`);
const deps = await res.text();
const engine = (name, key, license) => {
  const v = deps.match(new RegExp(`'${key}':\\s*'v?([\\d.]+)'`))?.[1];
  if (!v) throw new Error(`No ${key} in Electron's DEPS`);
  const ref = `pkg:generic/${name}@${v}`;
  return { type: "framework", "bom-ref": ref, name, version: v, purl: ref, scope: "required", licenses: spdx(license) };
};
const engines = [engine("chromium", "chromium_version", "BSD-3-Clause"), engine("nodejs", "node_version", "MIT")];
Object.assign(electron, { type: "framework", scope: "required" });
const font = { type: "file", "bom-ref": "font-inter", name: "Inter", scope: "required", licenses: spdx("OFL-1.1"), externalReferences: [{ type: "website", url: "https://github.com/rsms/inter" }] };

const app = `pkg:generic/openprod@${version}`;
console.log(JSON.stringify({
  $schema: "http://cyclonedx.org/schema/bom-1.6.schema.json", bomFormat: "CycloneDX", specVersion: "1.6", version: 1,
  metadata: {
    timestamp: new Date(execFileSync("git", ["log", "-1", "--format=%cI"], { encoding: "utf8" }).trim()).toISOString(),
    component: { type: "application", "bom-ref": app, name: "openprod", version, purl: app, licenses: spdx("MIT"), externalReferences: [{ type: "vcs", url: repo }] },
  },
  components: [font, ...engines, ...tools.values()],
  dependencies: [
    { ref: app, dependsOn: [electron["bom-ref"], font["bom-ref"]] },
    { ref: electron["bom-ref"], dependsOn: engines.map((e) => e["bom-ref"]) },
  ],
}, null, 1));
