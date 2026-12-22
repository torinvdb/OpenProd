// Run after npm run build. Serve under the GitHub Pages repository prefix.
import { chromium } from "playwright-core";
import { preview } from "vite";
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { iconPath } from "../src/ui/dom.ts";
import { NAV } from "../scripts/docs.mjs";

test("README and trailer handoff link to local source and graphics", () => {
  for (const path of ["README.md", "scripts/promo/satin/HANDOFF.md", "docs/marketing.md"]) {
    const md = readFileSync(path, "utf8");
    for (const [, ref] of md.matchAll(/(?:\]\(|src(?:set)?=")([^")#\s]+)/g)) {
      if (!ref.startsWith("https:")) assert.ok(existsSync(resolve(dirname(path), ref)), ref);
    }
  }
});

test("the trailer behind the README link is published", () => {
  const link = readFileSync("README.md", "utf8").match(/https:\/\/torinvdb\.github\.io\/OpenProd\/(docs\/media\/[\w-]+\.mp4)/);
  assert.ok(link && existsSync(resolve("dist", link[1])), link?.[1] ?? "no trailer link");
});

test("the published icon sheet uses the app paths in chooser order", () => {
  const sheet = readFileSync("docs/media/ui-icons.svg", "utf8");
  const paths = [...sheet.matchAll(/ d="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(paths, ["piano", "sequence", "soundwave", "headphones",
    "synth", "harp", "drums", "sample", "eq", "comp", "drive", "filter",
    "delay", "reverb", "chorus", "crusher"].map(iconPath));
});

test("Pages serves the guide, brand assets and current studio at the same prefix", async t => {
  const server = await preview({ base: "/OpenProd/", preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const root = server.resolvedUrls.local[0];
  assert.equal(new URL(root).pathname, "/OpenProd/");
  const browser = await chromium.launch(process.env.OPENPROD_CHROME
    ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
  t.after(() => browser.close());
  const issues = [];
  const pages = NAV.flatMap(([, items]) => items.map(([slug]) => slug));
  for (const [width, colorScheme] of [[1440,"dark"], [390,"light"], [320,"dark"]]) {
    const mobile = width < 760;
    const p = await browser.newPage({
      viewport: { width, height: 844 }, isMobile: mobile, hasTouch: mobile,
      colorScheme, reducedMotion: "reduce", serviceWorkers: "block"
    });
    p.setDefaultTimeout(5000);
    p.on("pageerror", e => issues.push(e.message));
    p.on("response", res => { if (res.status() >= 400) issues.push(res.url()); });
    await p.route("**/*", r => r.request().url().startsWith(root) ? r.continue() : r.abort());
    const shot = async label => {
      const folder = process.env.OPENPROD_PROOFS;
      if (folder) await p.screenshot({ path: folder + "/" + label + "-" + width + ".png" });
    };
    for (const slug of pages) {
      await p.goto(root + "docs/" + slug + ".html");
      const problems = await p.evaluate(async prefix => {
        const problems = [];
        for (const img of document.images) {
          img.loading = "eager";
          try { await img.decode(); } catch { problems.push(img.src); }
        }
        for (const link of document.links) {
          if (link.origin !== location.origin) continue;
          if (!link.href.startsWith(prefix)) problems.push(link.href);
          if (link.pathname === location.pathname && link.hash &&
              !document.getElementById(link.hash.slice(1))) problems.push(link.hash);
        }
        if (document.documentElement.scrollWidth > innerWidth) problems.push("overflow");
        return problems;
      }, root);
      for (const issue of problems) issues.push(width + " " + slug + " " + issue);
      assert.ok((await p.locator(".logo img").evaluate(img => img.currentSrc)).endsWith("wordmark-" + colorScheme + ".svg"));
      if (slug === "index" || slug === "marketing") await shot(slug);
    }
    const menu = p.locator("#menu");
    if (mobile) {
      await menu.tap();
      await p.keyboard.press("Escape");
      assert.equal(await menu.getAttribute("aria-expanded"), "false");
      await menu.tap();
    }
    await p.locator("#q").fill("brand");
    await p.locator("nav.side a[href='marketing.html']").click();
    await p.getByRole("heading", { name:"Brand and screenshots", exact:true }).waitFor();
    for (const href of await p.locator("main a[href^='../']").evaluateAll(links => links.map(a => a.href))) {
      const response = await p.request.get(href);
      assert.ok(response.ok() && response.headers()["content-type"].startsWith("image/"), href);
    }
    await p.getByRole("link", { name: "Open studio" }).click();
    await p.getByRole("button", { name: "Make a beat", exact: true }).waitFor();
    assert.equal(p.url(), root);
    assert.equal(await p.locator('meta[property="og:image"]').getAttribute("content"), "https://torinvdb.github.io/OpenProd/social.png");
    await p.close();
  }
  assert.deepEqual(issues, []);
});
