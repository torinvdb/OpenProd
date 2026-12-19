import { app } from "./app.ts";
import { button, download, h, icon, pickFile, select, toast } from "./dom.ts";
import { COLOR_GROUPS, PRESETS, a11y, applyA11y, applyTheme, sanitize, theme, type A11y, type Theme } from "./theme.ts";

// Appearance panel: pick a preset, then change anything. Changes apply live.
export function themePanel(close: () => void): HTMLElement {
  const t = structuredClone(theme());
  const update = (f: (t: Theme) => void) => { f(t); applyTheme(structuredClone(t)); };

  const range = (label: string, value: number, min: number, max: number, step: number, fmt: (v: number) => string, set: (v: number) => void) => {
    const out = h("span", { class: "dim xs" }, fmt(value));
    return h("label", { class: "th-range" }, h("span", null, label),
      h("input", { type: "range", min, max, step, value, oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); out.textContent = fmt(v); update(() => set(v)); } }), out);
  };

  const groups0 = [...new Set(PRESETS.map((p) => p.group ?? "OpenProd"))];
  const swatch = (p: (typeof PRESETS)[number]) => h("button", {
    class: `th-preset ${p.name === t.name ? "on" : ""}`, title: p.name,
    onclick: () => { applyTheme(structuredClone(p)); app.render(); },
  }, h("span", { class: "th-sw", style: `background:${p.colors.bg1};border-color:${p.colors.line2}` },
    h("i", { style: `background:${p.colors.bg3}` }), h("i", { style: `background:${p.colors.accent}` }), h("i", { style: `background:${p.colors.deckB}` })),
  h("span", { class: "xs" }, p.name));
  const swatches = h("div", null, ...groups0.map((g) => h("div", null, h("div", { class: "glabel" }, g), h("div", { class: "th-presets" }, ...PRESETS.filter((p) => (p.group ?? "OpenProd") === g).map(swatch)))));
  const setA = <K extends keyof A11y>(k: K, v: A11y[K]) => { a11y[k] = v; applyTheme(structuredClone(theme())); applyA11y(); app.render(); };
  const access = h("section", { class: "th-a11y" },
    h("div", { class: "glabel" }, "Accessibility"),
    h("div", { class: "row gap" },
      h("label", { class: "th-range" }, h("span", null, "Color vision"), select(a11y.vision, [["normal", "Standard colors"], ["redgreen", "Red-green safe (deuteranopia, protanopia)"], ["blueyellow", "Blue-yellow safe (tritanopia)"], ["mono", "Monochrome"]], (v) => setA("vision", v))),
      button("Reduce motion", () => setA("motion", a11y.motion === "reduce" ? "auto" : "reduce"), { class: `sm ${a11y.motion === "reduce" ? "on" : ""}`, title: "Stops spinning records, flashes and slides. Follows your system setting either way" }),
      button("Strong focus rings", () => setA("focus", !a11y.focus), { class: `sm ${a11y.focus ? "on" : ""}`, title: "Thick outlines on the focused control, for keyboard use" }),
      button("Underline links", () => setA("underline", !a11y.underline), { class: `sm ${a11y.underline ? "on" : ""}` })),
    h("p", { class: "muted xs" }, "Every control works from the keyboard (Tab, arrows, Enter) and has a label for screen readers. For larger text and targets, raise Text size and Density above, or pick High Contrast."));

  const groups = COLOR_GROUPS.map(([g, keys]) => h("div", { class: "th-group" }, h("div", { class: "glabel" }, g),
    ...keys.map(([k, label]) => h("label", { class: "th-color" },
      h("input", { type: "color", value: t.colors[k], oninput: (e: Event) => update((x) => { x.colors[k] = (e.target as HTMLInputElement).value; x.name = "Custom"; }) }),
      h("span", null, label)))));

  return h("div", { class: "modal", onclick: (e: Event) => { if (e.target === e.currentTarget) close(); } },
    h("div", { class: "sheet wide" },
      h("header", null, h("h2", null, "Appearance"), button(icon("x"), close, { class: "ghost", title: "Close" })),
      h("section", { class: "th-scroll" }, swatches),
      access,
      h("section", { class: "th-cols" },
        h("div", null,
          h("div", { class: "glabel" }, "Surface"),
          h("div", { class: "row th-style" },
            button("Glass", () => { update((x) => { x.style = "glass"; }); app.render(); }, { class: `sm ${t.style === "glass" ? "on" : ""}`, title: "See-through panels over a soft glow" }),
            button("Solid", () => { update((x) => { x.style = "solid"; }); app.render(); }, { class: `sm ${t.style === "solid" ? "on" : ""}`, title: "Flat, opaque panels" })),
          t.style === "glass" ? range("Opacity", t.opacity, 0.3, 0.95, 0.01, (v) => `${Math.round(v * 100)}%`, (v) => { t.opacity = v; }) : null,
          t.style === "glass" ? range("Glow", t.glow, 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`, (v) => { t.glow = v; }) : null,
          h("div", { class: "glabel" }, "Layout"),
          range("Text size", t.size, 10, 18, 0.5, (v) => `${v}px`, (v) => { t.size = v; }),
          range("Density", t.density, 0.75, 1.4, 0.05, (v) => (v < 0.9 ? "Compact" : v > 1.15 ? "Touch" : "Normal"), (v) => { t.density = v; }),
          range("Corners", t.radius, 0, 14, 1, (v) => `${v}px`, (v) => { t.radius = v; }),
          h("label", { class: "th-range" }, h("span", null, "Font"), select(t.font, [["system", "System"], ["rounded", "Rounded"], ["condensed", "Condensed"], ["mono", "Monospace"]], (v) => { update((x) => { x.font = v; }); })),
          h("div", { class: "glabel" }, "Clip colors"),
          range("Saturation", t.clipSat, 0, 100, 1, (v) => `${v}%`, (v) => { t.clipSat = v; }),
          range("Brightness", t.clipLight, 15, 85, 1, (v) => `${v}%`, (v) => { t.clipLight = v; })),
        h("div", { class: "th-colors" }, ...groups)),
      h("section", { class: "row gap" },
        button("Export theme", () => download(`${theme().name.toLowerCase().replace(/\W+/g, "-") || "theme"}.openprod-theme.json`, JSON.stringify(theme(), null, 2), "application/json"), { class: "sm" }),
        button("Import theme", async () => {
          const [f] = await pickFile(".json,application/json");
          if (!f) return;
          try { applyTheme(sanitize(JSON.parse(await f.text()))); app.render(); toast("Theme loaded"); } catch { toast("That file is not a theme", "error"); }
        }, { class: "sm" }),
        button(`Reset to ${PRESETS[0].name}`, () => { applyTheme(structuredClone(PRESETS[0])); app.render(); }, { class: "sm ghost" }),
        h("span", { class: "muted xs grow" }, "Themes are saved in this browser. Export one to share it."),
        button("Done", close, { class: "sm primary" }))));
}
