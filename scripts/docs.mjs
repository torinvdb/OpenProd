// Builds the docs site (dist/docs) from the Markdown files in docs/. No dependencies.
// The Markdown stays readable on GitHub; this adds navigation, search and the studio's look.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "docs");
const OUT = join(ROOT, "dist", "docs");

export const NAV = [
  ["Start", [["index", "Overview"], ["install", "Install and run"], ["interface", "The interface"], ["example-songs", "Example songs"]]],
  ["Make music", [["session", "Session: clips and scenes"], ["recording", "Recording audio"], ["keyboard", "Playing and recording notes"], ["arrangement", "Arrangement and automation"], ["instruments", "Instruments and sounds"], ["mixer", "Mixer and effects"], ["plugins", "Plugins"], ["live-coding", "Live coding"], ["together", "Working together"]]],
  ["Finish", [["mastering", "Mastering"], ["export", "Export and formats"]]],
  ["DJ", [["dj", "Decks, sync and mixing"], ["library", "Library, playlists and USB"]]],
  ["Connect", [["integrations", "DAWs, DJ software, hardware"]]],
  ["Customize", [["themes", "Themes, visuals, accessibility"]]],
  ["Automate", [["scripting", "Scripting API"], ["agents", "AI agents and skills"], ["cli", "Command line"]]],
  ["Reference", [["shortcuts", "Keyboard shortcuts"], ["sounds", "Sound library and licenses"], ["troubleshooting", "Troubleshooting"], ["design", "Design and prior art"], ["marketing", "Brand and screenshots"]]],
];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const slugify = (s) => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^a-z0-9 -]/g, "").trim().replace(/\s+/g, "-");

function sitePath(url) {
  return url.replace(/^\.\.\/public\//, "../")
    .replace(/^\.\.\/(src|scripts)\//, "https://github.com/torinvdb/OpenProd/blob/main/$1/");
}

function inline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(esc(c)) - 1}\u0000`);
  s = esc(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, a, u) => `<img src="${sitePath(u)}" alt="${a}" loading="lazy">`);
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, u) => {
    const href = sitePath(u).replace(/^(?!https?:)([\w-]+)\.md(#.*)?$/, "$1.html$2").replace(/^\.\.\/README\.md$/, "index.html");
    const ext = /^https?:/.test(href) ? ' rel="noopener"' : "";
    return `<a href="${href}"${ext}>${t}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

export function markdown(md) {
  const lines = md.replace(/\r/g, "").split("\n");
  const out = [], toc = [];
  let i = 0, title = "";
  const para = [];
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(" "))}</p>`); para.length = 0; } };
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) {
      flush();
      const lang = l.slice(3).trim(), body = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) body.push(lines[i]);
      i++;
      out.push(`<div class="code"><button class="copy" type="button">Copy</button><pre${lang ? ` data-lang="${lang}"` : ""}><code>${esc(body.join("\n"))}</code></pre></div>`);
      continue;
    }
    const hm = l.match(/^(#{1,4})\s+(.*)$/);
    if (hm) {
      flush();
      const n = hm[1].length, text = hm[2], id = slugify(text);
      if (n === 1 && !title) title = text;
      if (n === 2 || n === 3) toc.push([n, id, text]);
      out.push(`<h${n} id="${id}">${inline(text)}${n > 1 ? ` <a class="anchor" href="#${id}" aria-label="Link to this section">#</a>` : ""}</h${n}>`);
      i++; continue;
    }
    if (/^\|/.test(l)) {
      flush();
      const rows = [];
      for (; i < lines.length && /^\|/.test(lines[i]); i++) rows.push(lines[i]);
      const cells = (r) => r.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
      const head = cells(rows[0]), body = rows.slice(2).map(cells);
      out.push(`<div class="table"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      flush();
      const ordered = /^\s*\d+\./.test(l), items = [];
      for (; i < lines.length && (/^\s*([-*]|\d+\.)\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length)); i++) {
        if (/^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ""));
        else items[items.length - 1] += " " + lines[i].trim();
      }
      out.push(`<${ordered ? "ol" : "ul"}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`);
      continue;
    }
    if (/^>\s?/.test(l)) {
      flush();
      const q = [];
      for (; i < lines.length && /^>\s?/.test(lines[i]); i++) q.push(lines[i].replace(/^>\s?/, ""));
      out.push(`<aside class="note">${inline(q.join(" "))}</aside>`);
      continue;
    }
    if (/^<p align|^<img|^<\/?(div|details|summary)/.test(l)) { flush(); out.push(l); i++; continue; }
    if (!l.trim()) { flush(); i++; continue; }
    para.push(l.trim());
    i++;
  }
  flush();
  return { html: out.join("\n"), toc, title };
}

const CSS = `
:root{--bg0:#0b0d10;--bg1:#12151a;--bg2:#181c22;--line:#262b33;--text:#e7eaee;--muted:#9aa3ad;--accent:#5fe3c0;--code:#0f1216;color-scheme:dark}
@media (prefers-color-scheme: light){:root{--bg0:#f6f7f9;--bg1:#fff;--bg2:#eef1f4;--line:#dde2e8;--text:#15191e;--muted:#5b6470;--accent:#076e58;--code:#f2f4f7;color-scheme:light}}
*{box-sizing:border-box}html{scroll-padding-top:70px}
body{margin:0;background:var(--bg0);color:var(--text);font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
a{color:var(--accent)}code{font:0.9em ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--bg2);padding:.1em .35em;border-radius:4px}
header.top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:14px;height:56px;padding:0 18px;background:color-mix(in srgb,var(--bg1) 86%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
header.top .logo{display:flex;align-items:center;gap:9px;color:var(--text);text-decoration:none;font-weight:700;font-size:18px}
header.top .logo img{width:132px;height:auto;display:block}header.top .grow{flex:1}
header.top a.btn{color:var(--bg0);background:var(--accent);padding:6px 14px;border-radius:999px;text-decoration:none;font-weight:600;font-size:14px}
header.top a.plain{color:var(--muted);text-decoration:none;font-size:14px}
#q{width:min(260px,30vw);background:var(--bg2);border:1px solid var(--line);color:var(--text);border-radius:8px;padding:6px 10px;font:inherit;font-size:14px}
.wrap{display:grid;grid-template-columns:250px minmax(0,1fr) 210px;max-width:1320px;margin:0 auto}
nav.side{position:sticky;top:56px;height:calc(100vh - 56px);overflow:auto;padding:18px 14px;border-right:1px solid var(--line)}
nav.side h4{margin:16px 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted)}
nav.side a{display:block;padding:4px 10px;border-radius:6px;color:var(--text);text-decoration:none;font-size:14.5px}
nav.side a:hover{background:var(--bg2)}nav.side a.on{background:color-mix(in srgb,var(--accent) 16%,transparent);color:var(--accent);font-weight:600}
nav.side a.hide{display:none}
main{padding:26px 40px 80px;min-width:0;overflow-wrap:anywhere}
main h1{font-size:34px;line-height:1.2;margin:.2em 0 .5em}main h2{margin-top:2em;padding-top:.4em;border-top:1px solid var(--line)}
main h2,main h3{position:relative}.anchor{opacity:0;text-decoration:none;margin-left:6px;font-weight:400}h2:hover .anchor,h3:hover .anchor,.anchor:focus{opacity:.6}
main img{max-width:100%;border-radius:10px;border:1px solid var(--line)}
.code{position:relative}.code pre{background:var(--code);border:1px solid var(--line);border-radius:10px;padding:14px 16px;overflow:auto;font-size:14px;line-height:1.5}
.code pre code{background:none;padding:0}.copy{position:absolute;top:8px;right:8px;background:var(--bg2);color:var(--muted);border:1px solid var(--line);border-radius:6px;font-size:12px;padding:2px 8px;cursor:pointer}
.table{overflow:auto}table{border-collapse:collapse;width:100%;font-size:15px;margin:1em 0}th,td{border:1px solid var(--line);padding:7px 10px;text-align:left;vertical-align:top}th{background:var(--bg2)}
aside.note{border-left:4px solid var(--accent);background:var(--bg2);padding:10px 14px;border-radius:0 8px 8px 0;margin:1em 0}
nav.toc{position:sticky;top:56px;height:calc(100vh - 56px);overflow:auto;padding:26px 14px;font-size:13.5px}
nav.toc b{display:block;color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px}
nav.toc a{display:block;color:var(--muted);text-decoration:none;padding:2px 0}nav.toc a.l3{padding-left:12px}nav.toc a:hover{color:var(--text)}
.pager{display:flex;justify-content:space-between;gap:12px;margin-top:48px;border-top:1px solid var(--line);padding-top:18px}
.pager a{border:1px solid var(--line);border-radius:10px;padding:10px 14px;text-decoration:none;color:var(--text);max-width:48%}.pager small{display:block;color:var(--muted)}
#menu{display:none;background:none;border:1px solid var(--line);color:var(--text);border-radius:8px;padding:4px 10px;font-size:15px}
@media (max-width:1100px){.wrap{grid-template-columns:230px minmax(0,1fr)}nav.toc{display:none}}
@media (max-width:760px){.wrap{display:block}nav.side{display:none;position:fixed;top:56px;left:0;right:0;bottom:0;height:auto;background:var(--bg1);z-index:4}body.nav nav.side{display:block}main{padding:18px 18px 60px}#q{display:none}body.nav #q{display:block;position:sticky;top:0;width:100%;font-size:16px;height:44px}
body.nav{overflow:hidden}body.nav nav.side{padding-top:10px;scroll-padding-top:60px}nav.side a{padding:11px 10px}
header.top .logo img{width:clamp(92px,28vw,128px)}#menu,header.top a.btn{min-height:44px;display:flex;align-items:center}
main h1{font-size:28px}header.top a.plain,header.top .logo span{display:none}header.top a.btn{padding:5px 10px;font-size:13px}header.top{gap:8px;padding:0 10px}}
`;

const JS = `
document.querySelectorAll(".copy").forEach((b)=>b.addEventListener("click",()=>{navigator.clipboard.writeText(b.nextElementSibling.textContent);b.textContent="Copied";setTimeout(()=>b.textContent="Copy",1200)}));
const menu=document.getElementById("menu"), q=document.getElementById("q"), side=document.getElementById("pages");
const mobile=matchMedia("(max-width:760px)");
function drawer(open){
  document.body.classList.toggle("nav",open);
  menu.setAttribute("aria-expanded",String(open));
  document.querySelector("main").inert=open;
}
function layout(){
  drawer(false);
  if(mobile.matches) side.prepend(q);
  else document.querySelector("header .plain").before(q);
}
mobile.addEventListener("change",layout);
layout();
menu.addEventListener("click",()=>drawer(!document.body.classList.contains("nav")));
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&document.body.classList.contains("nav")){drawer(false);menu.focus()}
});
q.addEventListener("input",()=>{const v=q.value.toLowerCase().trim();document.querySelectorAll("nav.side a").forEach((a)=>a.classList.toggle("hide",!!v&&!(a.dataset.k||"").includes(v)))});
`;

function page({ slug, title, html, toc, nav, prev, next, keys }) {
  const side = nav.map(([g, items]) => `<h4>${g}</h4>${items.map(([s, t]) => `<a href="${s}.html" data-k="${esc(keys[s] ?? t.toLowerCase())}"${s === slug ? ' class="on" aria-current="page"' : ""}>${t}</a>`).join("")}`).join("");
  const tocHtml = toc.length > 1 ? `<nav class="toc" aria-label="On this page"><b>On this page</b>${toc.map(([n, id, t]) => `<a class="l${n}" href="#${id}">${inline(t)}</a>`).join("")}</nav>` : "<div></div>";
  const pager = `<div class="pager">${prev ? `<a href="${prev[0]}.html"><small>Previous</small>${prev[1]}</a>` : "<span></span>"}${next ? `<a href="${next[0]}.html"><small>Next</small>${next[1]}</a>` : ""}</div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · OpenProd docs</title><meta name="description" content="OpenProd documentation: ${esc(title)}">
<meta property="og:title" content="${esc(title)} · OpenProd docs">
<meta property="og:type" content="website">
<meta property="og:image" content="https://torinvdb.github.io/OpenProd/social.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="OpenProd wordmark with record grooves">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="../icon.svg"><style>${CSS}</style></head><body>
<header class="top"><button id="menu" aria-label="Menu" aria-controls="pages" aria-expanded="false">Menu</button><a class="logo" href="index.html"><picture><source media="(prefers-color-scheme: light)" srcset="../wordmark-light.svg"><img src="../wordmark-dark.svg" alt="OpenProd"></picture><span style="color:var(--muted);font-weight:400"> docs</span></a><span class="grow"></span>
<input id="q" type="search" placeholder="Filter pages" aria-label="Filter pages"><a class="plain" href="https://github.com/torinvdb/OpenProd">GitHub</a><a class="btn" href="../">Open studio</a></header>
<div class="wrap"><nav class="side" id="pages" aria-label="Docs">${side}</nav><main>${html}${pager}</main>${tocHtml}</div><script>${JS}</script></body></html>`;
}

export function build() {
  mkdirSync(OUT, { recursive: true });
  const flat = NAV.flatMap(([, items]) => items);
  const parsed = new Map();
  for (const [slug] of flat) {
    const f = join(SRC, `${slug}.md`);
    if (!existsSync(f)) throw new Error(`docs/${slug}.md is listed in the docs nav but missing`);
    parsed.set(slug, markdown(readFileSync(f, "utf8")));
  }
  // Search keys: page title plus its section headings.
  const keys = Object.fromEntries([...parsed].map(([s, p]) => [s, [p.title, ...p.toc.map((t) => t[2])].join(" ").toLowerCase().replace(/[`*]/g, "")]));
  flat.forEach(([slug, label], i) => {
    const p = parsed.get(slug);
    writeFileSync(join(OUT, `${slug}.html`), page({ slug, title: p.title || label, html: p.html, toc: p.toc, nav: NAV, prev: flat[i - 1], next: flat[i + 1], keys }));
  });
  const media = join(SRC, "media");
  if (existsSync(media)) {
    mkdirSync(join(OUT, "media"), { recursive: true });
    for (const f of readdirSync(media)) {
      if (!/\.(png|jpe?g|svg|webp|gif|mp4)$/i.test(f)) continue;
      if ([...parsed.values()].some(p => p.html.includes(`"media/${f}"`))) copyFileSync(join(media, f), join(OUT, "media", f));
    }
  }
  console.log(`docs: ${flat.length} pages in dist/docs`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) build();
