import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function relativeLuminance(hex) {
  const [r, g, b] = hex
    .replace("#", "")
    .match(/.{2}/g)
    .map((h) => {
      const v = parseInt(h, 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractVars(blockText) {
  const vars = {};
  for (const m of blockText.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    vars[m[1]] = m[2].toLowerCase();
  }
  return vars;
}

test("extension/styles/variables.css meets WCAG AA (>= 4.5:1) for all text/badge/button pairs in light and dark themes", () => {
  const css = fs.readFileSync(path.join(repoRoot, "extension/styles/variables.css"), "utf8");
  const lightMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
  const darkMatch = css.match(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/);
  assert.ok(lightMatch && darkMatch);

  const light = extractVars(lightMatch[1]);
  const dark = extractVars(darkMatch[1]);

  for (const [name, vars] of [["light", light], ["dark", dark]]) {
    const pairs = [
      ["text on bg", vars["--td-text"], vars["--td-bg"]],
      ["text on surface", vars["--td-text"], vars["--td-surface"]],
      ["text-2 on surface", vars["--td-text-2"], vars["--td-surface"]],
      ["text-3 on surface", vars["--td-text-3"], vars["--td-surface"]],
      ["text-3 on surface-2", vars["--td-text-3"], vars["--td-surface-2"]],
      ["accent-text on accent-soft", vars["--td-accent-text"], vars["--td-accent-soft"]],
      ["on-accent on accent", vars["--td-on-accent"], vars["--td-accent"]],
      ["danger on danger-soft", vars["--td-danger"], vars["--td-danger-soft"]],
      ["warn on warn-soft", vars["--td-warn"], vars["--td-warn-soft"]],
      ["exam on exam-soft", vars["--td-exam"], vars["--td-exam-soft"]]
    ];
    for (const [label, fg, bg] of pairs) {
      assert.ok(fg && bg, `Missing token for ${name} ${label}`);
      const cr = contrastRatio(fg, bg);
      assert.ok(cr >= 4.5, `${name} ${label} (${fg} on ${bg}) contrast ${cr.toFixed(2)} < 4.5`);
    }
  }
});

test("site/ivedue-worker.js meets WCAG AA (>= 4.5:1) for page and green LCD palettes in light and dark", () => {
  const src = fs.readFileSync(path.join(repoRoot, "site/ivedue-worker.js"), "utf8");
  const lightMatch = src.match(/:root\s*\{\s*color-scheme:\s*light;([\s\S]*?)\n\s*\}/);
  const darkMatch = src.match(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\n\s*\}/);
  assert.ok(lightMatch && darkMatch);

  const light = extractVars(lightMatch[1]);
  // The LCD deck tokens are theme-independent; dark only overrides page tokens.
  const dark = { ...light, ...extractVars(darkMatch[1]) };

  for (const [name, vars] of [["site light", light], ["site dark", dark]]) {
    const pairs = [
      ["fg on bg", vars["--fg"], vars["--bg"]],
      ["fg-2 on bg", vars["--fg-2"], vars["--bg"]],
      ["fg-3 on bg", vars["--fg-3"], vars["--bg"]],
      ["fg-3 on bg-2", vars["--fg-3"], vars["--bg-2"]],
      ["accent-ink on bg", vars["--accent-ink"], vars["--bg"]],
      ["on-accent on accent", vars["--on-accent"], vars["--accent"]],
      ["white on lcd-1", "#ffffff", vars["--lcd-1"]],
      ["lcd-3 on lcd-1", vars["--lcd-3"], vars["--lcd-1"]],
      ["lcd-ink-2 on lcd-1", vars["--lcd-ink-2"], vars["--lcd-1"]],
      ["lcd-ink-2 on lcd-0", vars["--lcd-ink-2"], vars["--lcd-0"]],
      ["lcd-0 on lcd-3", vars["--lcd-0"], vars["--lcd-3"]],
      ["warn on lcd-0", vars["--warn"], vars["--lcd-0"]],
      ["exam on lcd-0", vars["--exam"], vars["--lcd-0"]],
      ["violet on lcd-0", vars["--violet"], vars["--lcd-0"]]
    ];
    for (const [label, fg, bg] of pairs) {
      assert.ok(fg && bg, `Missing token for ${name} ${label}`);
      const cr = contrastRatio(fg, bg);
      assert.ok(cr >= 4.5, `${name} ${label} (${fg} on ${bg}) contrast ${cr.toFixed(2)} < 4.5`);
    }
  }
});
