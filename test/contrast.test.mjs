import test from "node:test";
import assert from "node:assert/strict";
import { PRESETS } from "../src/ui/theme.ts";

function luminance(hex) {
  return [1,3,5].reduce((sum, k, i) => {
    const v = parseInt(hex.slice(k,k + 2),16) / 255;
    return sum + [0.2126,0.7152,0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);
}
function ratio(a, b) {
  const [x,y] = [a,b].map(luminance);
  return (Math.max(x,y) + 0.05) / (Math.min(x,y) + 0.05);
}
for (const [name, target] of [["Studio Linen", 4.5], ["Signal Terminal", 7]]) {
  test(name + " text tokens against each solid surface", () => {
    const { colors:c } = PRESETS.find(t => t.name === name);
    for (const fg of ["text","muted","dim","accent"]) for (const bg of ["bg0","bg1","bg2","bg3","bg4"])
      assert.ok(ratio(c[fg], c[bg]) >= target, fg + " against " + bg);
    assert.ok(ratio(c.accentText, c.accent) >= target);
  });
}
