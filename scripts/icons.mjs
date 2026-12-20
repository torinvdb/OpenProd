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
