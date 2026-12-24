import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const styles = readFileSync(new URL("../src/styles-polish.css", import.meta.url), "utf8");

test("standalone note content stays inside a bounded, internally scrollable editor", () => {
  const rule = styles.match(/\.knowledge-standalone-editor\\s+\.rich-editor-content\\s*\\{([^}]*)\\}/s);
  assert.ok(rule, "standalone editor content rule exists");
  assert.match(rule[1], /min-height:\\s*min\\(250px,\\s*24dvh\\)/);
  assert.match(rule[1], /max-height:\\s*min\\(48dvh,\\s*560px\\)/);
  assert.match(rule[1], /overflow-y:\\s*auto/);
  assert.match(rule[1], /overscroll-behavior:\\s*contain/);
});

test("standalone editor focus treatment stays inside the content boundary", () => {
  const rule = styles.match(/\.knowledge-standalone-editor\\s+\.rich-editor-content:focus-visible\\s*\\{([^}]*)\\}/s);
  assert.ok(rule, "standalone editor focus rule exists");
  assert.match(rule[1], /outline:\\s*none/);
  assert.match(rule[1], /box-shadow:\\s*inset/);
});

test("wide standalone notes grid allows its editor row to shrink to the available panel height", () => {
  assert.match(
    styles,
    /@container\\s+shihab-knowledge\\s*\\(min-width:\\s*1401px\\)[\\s\\S]*?\.knowledge-notes-layout\\s*\\{[^}]*grid-template-rows:\\s*minmax\\(0,\\s*1fr\\)/
  );
});
