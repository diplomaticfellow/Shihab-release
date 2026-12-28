import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../src/styles-polish.css", import.meta.url), "utf8");

function token(name) {
  const match = css.match(new RegExp("--" + name + ":\\s*(#[0-9a-fA-F]{6})\\s*;"));
  assert.ok(match, "semantic token exists: " + name);
  return match[1];
}

function luminance(hex) {
  const channels = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a, b) {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

test("dark semantic text tokens meet AA against surface and elevated backgrounds", () => {
  const surfaces = [token("bg-surface"), token("bg-surface-elevated")];
  const text = [token("text-primary"), token("text-secondary"), token("text-muted")];
  for (const foreground of text) {
    for (const background of surfaces) {
      assert.ok(contrast(foreground, background) >= 4.5,
        foreground + " on " + background + " must meet 4.5:1");
    }
  }
});

test("primary button and focus-accent pairs meet their contrast thresholds", () => {
  const accent = token("accent-primary");
  const focus = token("accent-primary-hover");
  for (const surface of [token("bg-surface"), token("bg-surface-elevated")]) {
    assert.ok(contrast("#FFFFFF", accent) >= 4.5, "white primary-button text meets AA");
    assert.ok(contrast(focus, surface) >= 3, "focus accent meets non-text contrast");
  }
});


test("English and Arabic application surfaces use the semantic font stacks", async () => {
  const baseStyles = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(css, /--font-sans:\s*"Inter",\s*system-ui/);
  assert.match(css, /--font-arabic:\s*"IBM Plex Sans Arabic",\s*"Shihab Noto Sans Arabic"/);
  assert.match(baseStyles, /font-family:\s*var\(--font-sans\)/);
  assert.match(css, /\.app-shell\[dir="rtl"\]\s*\{\s*font-family:\s*var\(--font-arabic\)/);
});
