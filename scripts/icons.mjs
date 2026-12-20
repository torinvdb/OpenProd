// Rebuild from the same paths as the app. Use --png with an installed Chrome.
import { writeFileSync } from "node:fs";
import { iconSvg, wordmarkSvg, socialSvg } from "../src/brand.ts";

const svg = iconSvg();
const write = (file, body) => writeFileSync(new URL(`../public/${file}`, import.meta.url), body + "\n");
write("icon.svg", iconSvg(true));
for (const variant of ["dark", "light", "mono"]) write(`wordmark-${variant}.svg`, wordmarkSvg(variant));

if (process.argv.includes("--png")) {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch(process.env.OPENPROD_CHROME ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
  const page = await browser.newPage();
  for (const [size, pad, file] of [[192, 0, "icon-192.png"], [512, 0, "icon-512.png"], [512, 0.12, "icon-maskable.png"]]) {
    await page.setViewportSize({ width: size, height: size });
    const inner = Math.round(size * (1 - pad * 2));
    await page.setContent(`<body style="margin:0;display:grid;place-items:center;width:${size}px;height:${size}px;background:${pad ? "#071015" : "transparent"}">${svg.replace("<svg ", `<svg width="${inner}" height="${inner}" `)}</body>`);
    await page.screenshot({ path: new URL(`../public/${file}`, import.meta.url).pathname, omitBackground: !pad });
    console.log("wrote", file);
  }
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(`<body style="margin:0">${socialSvg()}</body>`);
  await page.screenshot({ path: new URL("../public/social.png", import.meta.url).pathname });
  await browser.close();
}
