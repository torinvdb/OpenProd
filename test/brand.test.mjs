import { test } from "node:test";
import assert from "node:assert/strict";
import { recordSvg } from "../src/record.ts";
import { sanitize } from "../src/ui/theme.ts";

test("record mark is one svg with ids scoped by prefix", () => {
  const a = recordSvg({ id: "a" }), b = recordSvg({ id: "b", ring: false });
  assert.match(a, /^<svg[^>]*viewBox="0 0 100 100"/);
  assert.equal((a.match(/<svg/g) ?? []).length, 1);
  assert.ok(a.includes('id="a-label"') && !a.includes('id="b-label"'));
  assert.ok(!b.includes("<textPath"));
  assert.ok(a.includes('class="record-spin"'));
});

test("theme style: glass only when asked, opacity clamped", () => {
  assert.equal(sanitize({ colors: {} }).style, "solid");
  const g = sanitize({ style: "glass", opacity: 5, glow: -1, colors: {} });
  assert.equal(g.style, "glass");
  assert.equal(g.opacity, 0.95);
  assert.equal(g.glow, 0);
  assert.equal(sanitize({ style: "url(x)", colors: {} }).style, "solid");
});

import { iconSvg, wordmarkSvg } from "../src/brand.ts";
import { contactMs, parked, pose } from "../src/motion.ts";
import { readFileSync } from "node:fs";

test("standalone brand assets use the app geometry without fonts or theme variables", () => {
  for (const ink of ["light", "dark", "mono"]) {
    const svg = wordmarkSvg(ink);
    assert.equal(readFileSync(`public/wordmark-${ink}.svg`, "utf8").trim(), svg);
    assert.doesNotMatch(svg, /<text|var\(|<image/);
    assert.match(svg, /aria-label="OpenProd"/);
  }
  assert.equal(readFileSync("public/icon.svg", "utf8").trim(), iconSvg(true));
  assert.equal(iconSvg(true).match(/<circle/g).length, 4);
});

test("lift, swing, land, accelerate and coast without angle resets", () => {
  assert.deepEqual(pose(parked, true, 0), parked);
  assert.deepEqual(pose(parked, false, 170), parked);
  const lifted = pose(parked, true, 100);
  assert.equal(lifted.swing, 0);
  assert.equal(lifted.lift, 1);
  assert.equal(pose(parked, true, 365).swing, 1);
  const contact = pose(parked, true, contactMs);
  assert.equal(contact.speed, 0);
  assert.equal(contact.lift, 0);
  const running = pose(parked, true, contactMs + 300);
  assert.equal(running.speed, 1);
  assert.equal(running.angle, 30);
  assert.deepEqual(pose(running, false, 0), running);
  const off = pose(running, false, 600);
  assert.deepEqual(off, { ...parked, angle: 82 });
  const mid = pose(parked, true, 220);
  assert.deepEqual(pose(mid, false, 0), mid);
  assert.deepEqual(pose(mid, false, 600), parked);
});
