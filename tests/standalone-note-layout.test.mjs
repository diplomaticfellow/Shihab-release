import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const styles = readFileSync(new URL("../src/styles-polish.css", import.meta.url), "utf8");
const richTextEditor = readFileSync(new URL("../src/components/RichTextEditor.tsx", import.meta.url), "utf8");

test("active standalone notes keep the Save row inside a bounded panel", () => {
  const panel = styles.match(/\.knowledge-notes-layout\s*>\s*\.knowledge-note-editor\.knowledge-note-editor-active\s*\{([^}]*)\}/s);
  assert.ok(panel, "active note panel containment rule exists");
  assert.match(panel[1], /height:\s*clamp\(460px,\s*72dvh,\s*700px\)/);
  assert.match(panel[1], /max-height:\s*calc\(100dvh\s*-\s*110px\)/);
  assert.match(panel[1], /min-height:\s*0/);

  const editor = styles.match(/\.knowledge-note-editor-active\s+\.knowledge-standalone-editor\s*\{([^}]*)\}/s);
  assert.ok(editor, "standalone rich editor flex column rule exists");
  assert.match(editor[1], /display:\s*flex/);
  assert.match(editor[1], /min-height:\s*0/);
  assert.match(editor[1], /flex-direction:\s*column/);

  assert.match(richTextEditor, /<EditorContent editor=\{editor\} className="rich-editor-content-host"\/>/);
  assert.match(richTextEditor, /onMouseDown=\{event => event\.preventDefault\(\)\}/);
  const host = styles.match(/\.knowledge-note-editor-active\s+\.knowledge-standalone-editor\s*>\s*\.rich-editor-content-host\s*\{([^}]*)\}/s);
  assert.ok(host, "Tiptap EditorContent host is a flex column");
  assert.match(host[1], /display:\s*flex/);
  assert.match(host[1], /min-height:\s*0/);
  const content = styles.match(/\.knowledge-note-editor-active\s+\.knowledge-standalone-editor\s+\.rich-editor-content\s*\{([^}]*)\}/s);
  assert.ok(content, "Tiptap content scroll surface rule exists");
  assert.match(content[1], /min-height:\s*0/);
  assert.match(content[1], /height:\s*0/);
  assert.match(content[1], /flex:\s*1\s+1\s+0/);
  assert.match(content[1], /overflow-y:\s*auto/);
  assert.match(content[1], /overscroll-behavior:\s*contain/);

  const actions = styles.match(/\.knowledge-note-editor-active\s+\.knowledge-note-editor-actions\s*\{([^}]*)\}/s);
  assert.ok(actions, "save bar containment rule exists");
  assert.match(actions[1], /flex:\s*0\s+0\s+auto/);
  assert.match(actions[1], /margin-top:\s*auto/);
});

test("standalone editor focus treatment stays inside the content boundary", () => {
  const rule = styles.match(/\.knowledge-standalone-editor\s+\.rich-editor-content:focus-visible\s*\{([^}]*)\}/s);
  assert.ok(rule, "standalone editor focus rule exists");
  assert.match(rule[1], /outline:\s*none/);
  assert.match(rule[1], /box-shadow:\s*inset/);
});

test("wide standalone notes grid allows its editor row to shrink to the available panel height", () => {
  assert.match(
    styles,
    /@container\s+shihab-knowledge\s*\(min-width:\s*1401px\)[\s\S]*?\.knowledge-notes-layout\s*\{[^}]*grid-template-rows:\s*minmax\(0,\s*1fr\)/
  );
});

test("snap-sized standalone notes keep toolbar, editor, status and Save row in separate flow", () => {
  const toolbar = styles.match(/\.knowledge-note-editor-active\s+\.knowledge-standalone-editor\s*>\s*\.rich-editor-toolbar\s*\{([^}]*)\}/s);
  assert.ok(toolbar, "standalone toolbar snap-layout rule exists");
  assert.match(toolbar[1], /flex-wrap:\s*nowrap/);
  assert.match(toolbar[1], /overflow-x:\s*auto/);

  const content = styles.match(/\.knowledge-note-editor-active\s+\.knowledge-standalone-editor\s+\.rich-editor-content\s*\{([^}]*)\}/s);
  assert.ok(content, "standalone content gets its own measured height");
  assert.match(content[1], /height:\s*clamp\(120px/);
  assert.match(content[1], /overflow-y:\s*auto/);

  const actions = styles.match(/\.knowledge-note-editor-active\s+\.knowledge-note-editor-actions\s*\{([^}]*)\}/s);
  assert.ok(actions, "status and Save row remain in normal flow");
  assert.match(actions[1], /position:\s*static/);
  assert.match(actions[1], /flex-direction:\s*column/);
  assert.match(styles, /\.knowledge-note-editor-active\s+\.knowledge-note-editor-actions\s*>\s*span\s*\{[^}]*overflow-wrap:\s*anywhere/s);
});
