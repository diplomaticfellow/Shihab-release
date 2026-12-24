import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const styles = readFileSync(new URL("../src/styles-polish.css", import.meta.url), "utf8");
const richTextEditor = readFileSync(new URL("../src/components/RichTextEditor.tsx", import.meta.url), "utf8");

function lastRule(selector) {
  const start = styles.lastIndexOf(selector);
  assert.notEqual(start, -1, `final rule exists: ${selector}`);
  const end = styles.indexOf("}", start);
  assert.notEqual(end, -1, `rule is closed: ${selector}`);
  return styles.slice(start, end + 1);
}

test("standalone note card contains the real editable surface and docks Save beneath it", () => {
  const panel = lastRule(".knowledge-notes-layout > .knowledge-note-editor.knowledge-note-editor-active {");
  assert.match(panel, /height:\s*auto/);
  assert.match(panel, /min-height:\s*0/);
  assert.match(panel, /overflow:\s*hidden/);
  assert.match(panel, /align-self:\s*start/);
  assert.match(panel, /border-radius:\s*13px/);

  const editor = lastRule(".knowledge-note-editor-active .knowledge-standalone-editor {");
  assert.match(editor, /display:\s*flex/);
  assert.match(editor, /min-width:\s*0/);
  assert.match(editor, /flex:\s*0\s+0\s+auto/);
  assert.match(editor, /overflow:\s*hidden/);

  assert.match(richTextEditor, /<EditorContent editor=\{editor\} className="rich-editor-content-host"\/>/);
  assert.match(richTextEditor, /class:\s*"rich-editor-content"/);
  assert.match(richTextEditor, /onMouseDown=\{event => event\.preventDefault\(\)\}/);

  const host = lastRule(".knowledge-note-editor-active .knowledge-standalone-editor > .rich-editor-content-host {");
  assert.match(host, /width:\s*100%/);
  assert.match(host, /overflow:\s*hidden/);
  const content = lastRule(".knowledge-note-editor-active .knowledge-standalone-editor .rich-editor-content {");
  assert.match(content, /height:\s*clamp\(120px,\s*30dvh,\s*360px\)/);
  assert.match(content, /max-height:\s*min\(44dvh,\s*420px\)/);
  assert.match(content, /overflow-y:\s*auto/);
  assert.match(content, /overscroll-behavior:\s*contain/);

  const focus = lastRule(".knowledge-note-editor-active .knowledge-standalone-editor .rich-editor-content:focus-visible {");
  assert.match(focus, /outline:\s*none\s*!important/);
  assert.match(focus, /box-shadow:\s*inset/);

  const selector = ".knowledge-note-editor-active .knowledge-note-editor-actions {";
  const compactQueryStart = styles.lastIndexOf("@container shihab-knowledge (max-width: 1400px)");
  const actionsStart = styles.lastIndexOf(selector, compactQueryStart);
  assert.notEqual(actionsStart, -1, "base Save row rule exists before its compact override");
  const actions = styles.slice(actionsStart, styles.indexOf("}", actionsStart));
  assert.match(actions, /position:\s*static/);
  assert.match(actions, /flex:\s*0\s+0\s+auto/);
  assert.doesNotMatch(actions, /margin-top:\s*auto/);
  assert.match(actions, /margin:\s*0\s*!important/);
  assert.match(actions, /border:\s*0\s*!important/);
  assert.match(actions, /flex-direction:\s*row/);
});

test("snapped notes retain a bounded scroll surface and stack the Save row", () => {
  const toolbarSelector = ".knowledge-note-editor-active .knowledge-standalone-editor > .rich-editor-toolbar {";
  const toolbarStart = styles.lastIndexOf(toolbarSelector);
  assert.notEqual(toolbarStart, -1, "standalone toolbar snap-layout rule exists");
  const toolbar = styles.slice(toolbarStart, styles.indexOf("}", toolbarStart));
  assert.match(toolbar, /flex-wrap:\s*nowrap/);
  assert.match(toolbar, /overflow-x:\s*auto/);

  const content = lastRule(".knowledge-note-editor-active .knowledge-standalone-editor .rich-editor-content {");
  assert.match(content, /height:\s*clamp\(120px/);
  assert.match(content, /overflow-y:\s*auto/);

  const narrowQueryStart = styles.lastIndexOf("@container shihab-knowledge (max-width: 1400px)");
  const actionsSelector = ".knowledge-note-editor-active .knowledge-note-editor-actions {";
  const actionsStart = styles.indexOf(actionsSelector, narrowQueryStart);
  assert.notEqual(actionsStart, -1, "compact Save row override exists");
  const actions = styles.slice(actionsStart, styles.indexOf("}", actionsStart));
  assert.match(actions, /position:\s*static/);
  assert.match(actions, /flex-direction:\s*column/);
  assert.match(styles, /\.knowledge-note-editor-active\s+\.knowledge-note-editor-actions\s*>\s*span\s*\{[^}]*overflow-wrap:\s*anywhere/s);
});

test("wide Knowledge Graph viewport rules remain intact", () => {
  assert.match(
    styles,
    /\.knowledge-page-graph \.knowledge-graph-canvas\s*\{[^}]*height:\s*clamp\(220px,\s*calc\(100dvh\s*-\s*310px\),\s*680px\)/s
  );
});
