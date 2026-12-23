// The desktop shell. It shows the studio from app://openprod and gives the page no access to Node.
import { app, BrowserWindow, Menu, net, protocol, session, shell } from "electron";
import { existsSync } from "node:fs";
import { join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ORIGIN = "app://openprod";
const REPO = "https://github.com/torinvdb/OpenProd";
const HERE = fileURLToPath(new URL(".", import.meta.url));
// Packaged: next to this file. From a clone: the build in the repository.
const ROOT = [join(HERE, "dist"), join(HERE, "..", "dist")].find((d) => existsSync(join(d, "index.html")));

// The studio runs live code (unsafe-eval) and loads plugins from sites the user allowed (https).
// Inline scripts stay blocked, so text inside a song file can never run.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval' blob: https: http://localhost:* http://127.0.0.1:*",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' data: blob: https: http://localhost:* http://127.0.0.1:* ws://127.0.0.1:*",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

// What the studio uses: microphone, MIDI, output choice, folder export, full screen, saved songs, the OSC bridge.
const ALLOWED = new Set(["media", "midi", "midiSysex", "speaker-selection", "fileSystem", "fullscreen", "automatic-fullscreen",
  "persistent-storage", "clipboard-sanitized-write", "local-network", "local-network-access", "loopback-network"]);
const ours = (url) => typeof url === "string" && (url === ORIGIN || url.startsWith(`${ORIGIN}/`));

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

async function serve(request) {
  const url = new URL(request.url);
  const file = normalize(join(ROOT, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
  if (url.host !== "openprod" || !file.startsWith(ROOT + sep) || !existsSync(file)) return new Response("Not found", { status: 404 });
  const res = await net.fetch(pathToFileURL(file).href);
  const headers = new Headers(res.headers);
  headers.set("Content-Security-Policy", CSP);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(res.body, { status: res.status, headers });
}

const openOutside = (url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); };

function open() {
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 380, minHeight: 560,
    backgroundColor: "#071015", autoHideMenuBar: true, show: false,
    // Music keeps its timing while the window is hidden.
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false },
  });
  win.once("ready-to-show", () => win.show());
  win.loadURL(`${ORIGIN}/`);
}

app.on("web-contents-created", (_, page) => {
  page.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: "deny" }; });
  page.on("will-navigate", (e) => { if (!ours(e.url)) { e.preventDefault(); openOutside(e.url); } });
  page.on("will-attach-webview", (e) => e.preventDefault());
});

const link = (label, url) => ({ label, click: () => openOutside(url) });
const menu = Menu.buildFromTemplate([
  ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
  { role: "editMenu" },
  { label: "View", submenu: [{ role: "togglefullscreen" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }] },
  { role: "windowMenu" },
  { role: "help", submenu: [link("Guide", "https://torinvdb.github.io/OpenProd/docs/"), link("Newest version", `${REPO}/releases/latest`), link("Report a problem", `${REPO}/issues`)] },
]);

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { const [w] = BrowserWindow.getAllWindows(); if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
  app.on("activate", () => { if (app.isReady() && !BrowserWindow.getAllWindows().length) open(); });
  app.whenReady().then(() => {
    if (!ROOT) { console.error("The studio has not been built yet. Run `npm run build` in the OpenProd folder, then try again."); return app.exit(1); }
    Menu.setApplicationMenu(menu);
    protocol.handle("app", serve);
    const s = session.defaultSession;
    s.setPermissionCheckHandler((_, what, origin) => ours(origin) && ALLOWED.has(what));
    s.setSpellCheckerEnabled(false); // It would download word lists from Google.
    // "media" covers the camera too. The studio only listens.
    s.setPermissionRequestHandler((page, what, done, info) => done(ours(page?.getURL()) && ALLOWED.has(what) && !info.mediaTypes?.includes("video")));
    open();
  });
}
