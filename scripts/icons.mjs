// Writes public/icon.svg from the record mark in src/record.ts, with fixed label colors
// (CSS variables do not exist in a standalone icon file).
// PNG icons: open public/icon.svg in a browser and export, or run `node scripts/icons.mjs --png` with Chrome installed.
import { writeFileSync } from "node:fs";
import { recordSvg } from "../src/record.ts";

const svg = recordSvg({ id: "icon", labelA: "#7ff5e0", labelB: "#5cc8ff", grooves: 22 });
writeFileSync(new URL("../public/icon.svg", import.meta.url), svg.replace('class="record"', 'width="512" height="512"'));
console.log("wrote public/icon.svg");

if (process.argv.includes("--png")) {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  for (const [size, pad, file] of [[192, 0, "icon-192.png"], [512, 0, "icon-512.png"], [512, 0.12, "icon-maskable.png"]]) {
    await page.setViewportSize({ width: size, height: size });
    const inner = Math.round(size * (1 - pad * 2));
    await page.setContent(`<body style="margin:0;display:grid;place-items:center;width:${size}px;height:${size}px;background:${pad ? "#071015" : "transparent"}">${svg.replace('class="record"', `width="${inner}" height="${inner}"`)}</body>`);
    await page.screenshot({ path: new URL(`../public/${file}`, import.meta.url).pathname, omitBackground: !pad });
    console.log("wrote", file);
  }
  await browser.close();
}
