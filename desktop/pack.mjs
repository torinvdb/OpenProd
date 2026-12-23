// Packages the built studio for the system it runs on. Output goes to desktop/out.
// Usage: node pack.mjs [--platform darwin|win32|linux] [--arch x64,arm64] [--dir]
//   --dir   stop at the unpacked app, without the installer
import { packager } from "@electron/packager";
import { flipFuses, FuseV1Options as Fuse, FuseVersion } from "@electron/fuses";
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO = join(HERE, "..");
const OUT = join(HERE, "out");
const at = (...p) => join(OUT, ...p);
const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: "inherit" });

const { values: opt } = parseArgs({ options: { platform: { type: "string", default: process.platform }, arch: { type: "string" }, dir: { type: "boolean", default: false } } });
const { platform } = opt;
const { version } = read(join(REPO, "package.json"));
const electron = read(join(HERE, "package.json")).devDependencies.electron;

if (!existsSync(join(REPO, "dist", "index.html"))) {
  console.error("The studio has not been built yet. Run `npm run build` in the OpenProd folder, then try again.");
  process.exit(1);
}

// The app is the shell and the built studio. The guide stays online, which saves 32 MB.
rmSync(OUT, { recursive: true, force: true });
mkdirSync(at("app"), { recursive: true });
cpSync(join(REPO, "dist"), at("app", "dist"), { recursive: true, filter: (f) => f !== join(REPO, "dist", "docs") });
cpSync(join(HERE, "main.mjs"), at("app", "main.mjs"));
writeFileSync(at("app", "package.json"), JSON.stringify({ name: "openprod", productName: "OpenProd", version, type: "module", main: "main.mjs" }));

const folders = await packager({
  dir: at("app"), out: at("unpacked"), quiet: true,
  name: "OpenProd", executableName: platform === "linux" ? "openprod" : "OpenProd",
  platform, arch: opt.arch ?? (platform === "darwin" ? "arm64,x64" : "x64"),
  electronVersion: electron,
  // Checksums come with the electron package, which package-lock.json pins.
  download: { checksums: createRequire(import.meta.url)("electron/checksums.json") },
  asar: true, prune: false,
  appVersion: version, appBundleId: "io.github.torinvdb.openprod", appCopyright: "MIT License",
  appCategoryType: "public.app-category.music",
  icon: join(HERE, "icon"),
  extendInfo: { NSMicrophoneUsageDescription: "OpenProd records your voice and instruments." },
  win32metadata: { CompanyName: "OpenProd", FileDescription: "OpenProd" },
});

for (const folder of folders) {
  const arch = folder.split("-").at(-1);
  chmodSync(folder, 0o755); // The packager leaves it readable by its owner only.
  const app = platform === "darwin" ? join(folder, "OpenProd.app") : folder;
  const exe = join(app, { darwin: "", win32: "OpenProd.exe", linux: "openprod" }[platform]);

  // The studio is in English, so the browser's other 50 languages can go.
  const languages = platform === "darwin" ? join(app, "Contents/Frameworks/Electron Framework.framework/Versions/A/Resources") : join(app, "locales");
  for (const f of readdirSync(languages)) if (/\.(lproj|pak)$/.test(f) && !/^en(-US)?\.(lproj|pak)$|^(resources|chrome_\d+_percent)\.pak$/.test(f)) rmSync(join(languages, f), { recursive: true });

  // Turn off the ways to make the app run other code, and check its files at startup.
  await flipFuses(exe, {
    version: FuseVersion.V1,
    [Fuse.RunAsNode]: false,
    [Fuse.EnableNodeOptionsEnvironmentVariable]: false,
    [Fuse.EnableNodeCliInspectArguments]: false,
    [Fuse.EnableEmbeddedAsarIntegrityValidation]: true,
    [Fuse.OnlyLoadAppFromAsar]: true,
    [Fuse.GrantFileProtocolExtraPrivileges]: false,
  });
  // Apple silicon only starts signed apps. "-" signs without a certificate.
  if (process.platform === "darwin") run("codesign", "--force", "--deep", "--sign", "-", app);
  if (opt.dir) continue;

  const base = `OpenProd-${version}-${{ darwin: "mac", win32: "windows", linux: "linux" }[platform]}-${arch}`;
  if (platform === "darwin") {
    symlinkSync("/Applications", join(folder, "Applications"));
    for (const f of readdirSync(folder)) if (!["OpenProd.app", "Applications"].includes(f)) rmSync(join(folder, f), { recursive: true });
    run("hdiutil", "create", "-volname", "OpenProd", "-srcfolder", folder, "-format", "ULMO", at(`${base}.dmg`));
  } else if (platform === "win32") {
    run(join(process.env["ProgramFiles(x86)"], "Inno Setup 6", "ISCC.exe"), "/Qp", `/DVersion=${version}`, `/DSource=${app}`, `/O${OUT}`, `/F${base}-setup`, join(HERE, "installer.iss"));
  } else {
    // Chromium's sandbox helper needs root as its owner, which only the package can give it.
    run("tar", "-C", join(folder, ".."), "--owner=0", "--group=0", "-I", "xz -T0", "--transform", `s/^OpenProd-linux-${arch}/OpenProd/`, "-cf", at(`${base}.tar.xz`), `OpenProd-linux-${arch}`);
    deb(folder, arch, at(`${base}.deb`));
  }
}

function deb(folder, arch, file) {
  const root = at("deb"), put = (path, text) => { mkdirSync(join(root, path, ".."), { recursive: true }); writeFileSync(join(root, path), text); };
  mkdirSync(join(root, "opt"), { recursive: true });
  renameSync(folder, join(root, "opt/openprod"));
  chmodSync(join(root, "opt/openprod/chrome-sandbox"), 0o4755);
  mkdirSync(join(root, "usr/bin"), { recursive: true });
  symlinkSync("/opt/openprod/openprod", join(root, "usr/bin/openprod"));
  mkdirSync(join(root, "usr/share/icons/hicolor/512x512/apps"), { recursive: true });
  cpSync(join(REPO, "public/icon-512.png"), join(root, "usr/share/icons/hicolor/512x512/apps/openprod.png"));
  put("usr/share/applications/openprod.desktop", `[Desktop Entry]
Type=Application
Name=OpenProd
Comment=Music studio: DAW, synths, live coding, DJ decks and mastering
Exec=/opt/openprod/openprod %U
Icon=openprod
Categories=AudioVideo;Audio;Music;
StartupWMClass=OpenProd
`);
  put("DEBIAN/control", `Package: openprod
Version: ${version}
Architecture: ${{ x64: "amd64", arm64: "arm64" }[arch]}
Maintainer: OpenProd <noreply@github.com>
Homepage: https://github.com/torinvdb/OpenProd
Section: sound
Priority: optional
Depends: libasound2t64 | libasound2, libatspi2.0-0t64 | libatspi2.0-0, libgbm1, libgtk-3-0t64 | libgtk-3-0, libnss3, libxss1, xdg-utils
Description: Free, open source music studio
 DAW, synths, live coding, DJ decks, mixing and mastering in one app.
`);
  run("dpkg-deb", "--root-owner-group", "-Zxz", "--build", root, file);
}
