import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { PRESETS } from "../src/ui/theme.ts";
import { markdown, NAV } from "../scripts/docs.mjs";

test("theme presets have unique names and valid colors", () => {
  const names = new Set();
  for (const t of PRESETS) {
    assert.ok(!names.has(t.name), `duplicate theme ${t.name}`);
    names.add(t.name);
    for (const [k, v] of Object.entries(t.colors)) assert.match(String(v), /^#[0-9a-f]{6}$/i, `${t.name}.${k}`);
  }
  assert.ok(PRESETS.length >= 40);
});

test("every docs page in the nav exists and has a title", () => {
  for (const [, items] of NAV) for (const [slug] of items) {
    const f = new URL(`../docs/${slug}.md`, import.meta.url);
    assert.ok(existsSync(f), `docs/${slug}.md`);
    assert.ok(markdown(readFileSync(f, "utf8")).title, `${slug} has a # title`);
  }
});

test("docs markdown: headings, code, tables, links", () => {
  const { html, toc, title } = markdown("# T\n\nSee [x](cli.md#osc) and `a<b`.\n\n## Sec\n\n```sh\nnpm i\n```\n\n| a | b |\n| --- | --- |\n| 1 | `x \\| y` |\n");
  assert.equal(title, "T");
  assert.deepEqual(toc.map((t) => t[1]), ["sec"]);
  assert.match(html, /href="cli\.html#osc"/);
  assert.match(html, /<code>a&lt;b<\/code>/);
  assert.match(html, /<pre data-lang="sh"><code>npm i<\/code><\/pre>/);
  assert.match(html, /<td><code>x \| y<\/code><\/td>/);
});

test("no em dashes in docs and UI text", () => {
  for (const [, items] of NAV) for (const [slug] of items) assert.ok(!readFileSync(new URL(`../docs/${slug}.md`, import.meta.url), "utf8").includes("\u2014"), `${slug}.md`);
});
