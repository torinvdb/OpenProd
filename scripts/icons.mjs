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
  // Desktop icons: both formats are a short header followed by the PNG files.
  const png = async (size) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0">${svg.replace("<svg ", `<svg style="display:block" width="${size}" height="${size}" `)}</body>`);
    return page.screenshot({ omitBackground: true });
  };
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const mac = [];
  for (const [type, size] of [["ic07", 128], ["ic08", 256], ["ic09", 512], ["ic10", 1024]]) { const b = await png(size); mac.push(Buffer.from(type), u32(b.length + 8), b); }
  const macBody = Buffer.concat(mac);
  writeFileSync(new URL("../desktop/icon.icns", import.meta.url), Buffer.concat([Buffer.from("icns"), u32(macBody.length + 8), macBody]));
  const sizes = [16, 32, 48, 256], win = [], dir = Buffer.alloc(6 + 16 * sizes.length);
  dir.writeUInt16LE(1, 2); dir.writeUInt16LE(sizes.length, 4);
  let offset = dir.length;
  for (const [i, size] of sizes.entries()) {
    const b = await png(size), e = 6 + 16 * i;
    dir[e] = dir[e + 1] = size % 256; // 0 means 256
    dir.writeUInt16LE(1, e + 4); dir.writeUInt16LE(32, e + 6); dir.writeUInt32LE(b.length, e + 8); dir.writeUInt32LE(offset, e + 12);
    offset += b.length; win.push(b);
  }
  writeFileSync(new URL("../desktop/icon.ico", import.meta.url), Buffer.concat([dir, ...win]));
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(`<body style="margin:0">${socialSvg()}</body>`);
  await page.screenshot({ path: new URL("../public/social.png", import.meta.url).pathname });
  await browser.close();
}

// Use the exact app outlines for the reference sheet in the guide.
const { iconPath } = await import("../src/ui/dom.ts");
const symbols = [
  ["piano","Make a beat"], ["sequence","Produce a track"], ["soundwave","Engineer sounds"], ["headphones","DJ"],
  ["synth","Synth"], ["harp","Harp"], ["drums","Drums"], ["sample","Sample"],
  ["eq","EQ"], ["comp","Compressor"], ["drive","Drive"], ["filter","Filter"],
  ["delay","Delay"], ["reverb","Reverb"], ["chorus","Chorus"], ["crusher","Bitcrusher"]
];
const tiles = symbols.map(([name, label], i) => {
  const x = 84 + i % 4 * 168;
  const y = 38 + Math.floor(i / 4) * 88;
  return `  <g transform="translate(${x} ${y})">
    <path transform="translate(-15 -15) scale(1.25)" fill="none" stroke="${i < 4 ? "#5fe3c0" : "#c0d3e3"}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="${iconPath(name)}"/>
    <text y="37">${label}</text>
  </g>`;
});
writeFileSync(new URL("../docs/media/ui-icons.svg", import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 672 368" text-anchor="middle" fill="#edf4f7" font-family="system-ui,sans-serif" font-size="15">
  <rect width="672" height="368" fill="#0b1117" rx="12"/>
${tiles.join("\n")}
</svg>\n`);
