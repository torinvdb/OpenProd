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
