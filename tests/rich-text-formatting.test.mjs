import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rich = readFileSync(new URL("../src/components/RichTextEditor.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

test("rich-text highlighting uses the shared annotation palette and multicolour Tiptap marks", () => {
  assert.match(rich, /Highlight\.configure\(\{\s*multicolor:\s*true\s*\}\)/);
  assert.match(rich, /ANNOTATION_COLORS\.map/);
  assert.match(rich, /setHighlight\(\{\s*color\s*\}\)/);
  assert.match(css, /rich-editor-content mark[\s\S]*?background-color:\s*#e0af68/);
});
test("italic is rendered in standalone notes, pins and PDF text boxes", () => {
  assert.match(rich, /toggleItalic\(\)/);
  assert.match(css, /rich-editor-content em[\s\S]*?font-style:\s*italic\s*!important/);
  assert.match(css, /reader-mark-text-visual \.rich-editor-content em/);
});
test("numbered pin reference chips wrap inside narrow text boxes", () => {
  assert.match(css, /knowledge-pin-reference[\s\S]*?white-space:\s*normal\s*!important/);
  assert.match(css, /knowledge-pin-reference[\s\S]*?overflow-wrap:\s*anywhere/);
});
