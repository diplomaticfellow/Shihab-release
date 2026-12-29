import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const polish = readFileSync(new URL("../src/styles-polish.css", import.meta.url), "utf8");
const editor = readFileSync(new URL("../src/components/RichTextEditor.tsx", import.meta.url), "utf8");
const reader = readFileSync(new URL("../src/components/PDFReader.tsx", import.meta.url), "utf8");
const nativeIndex = readFileSync(new URL("../src-tauri/src/search_index.rs", import.meta.url), "utf8");
const startupRouter = readFileSync(new URL("../src/StartupRouter.tsx", import.meta.url), "utf8");
const nativeWindowLayout = readFileSync(new URL("../src/utils/nativeWindowLayout.ts", import.meta.url), "utf8");
const tauri = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));

test("desktop window starts at a size that fits common scaled laptop work areas", () => {
  const window = tauri.app.windows[0];
  assert.equal(window.resizable, true);
  assert.ok(window.minWidth <= 640);
  assert.ok(window.minHeight <= 440);
  assert.ok(window.width >= 1000 && window.width <= 1280);
  assert.ok(window.height >= 640 && window.height <= 920);
});

test("library and Notes respond to their own container width and preserve scrolling", () => {
  assert.match(polish, /\.library-page\s*\{[^}]*container-name:\s*shihab-library/s);
  assert.match(polish, /@container\s+shihab-library\s*\(max-width:\s*900px\)/);
  assert.match(polish, /\.library-header-file-actions\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(polish, /\.library-header-file-actions\s*\{[^}]*scrollbar-width:\s*thin/s);
  assert.match(polish, /\.knowledge-page\.knowledge-page-notes\s*\{[^}]*overflow:\s*hidden/s);
  assert.match(polish, /\.knowledge-page\.knowledge-page-notes \.knowledge-note-list\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(polish, /\.notes-editor-topbar\s*\{/);
  assert.match(polish, /data-compact-view="list"/);
  assert.match(polish, /@container\s+shihab-knowledge\s*\(max-width:\s*720px\)/);
});

test("PDF reader reflows controls and revision guide using its own window width", () => {
  assert.match(polish, /\.reader-shell\s*\{[^}]*container-name:\s*shihab-reader/);
  assert.match(polish, /@container\s+shihab-reader\s*\(max-width:\s*780px\)/);
  assert.match(polish, /\.reader-content\s*\{[^}]*min-width:\s*0/);
  assert.match(reader, /handleTrackpadPinch/);
  assert.match(reader, /className="reader-page-workspace"/);
  assert.match(reader, /<aside className="annotation-list-sidebar" data-empty=\{pageMarks\.length === 0\}/);
  assert.match(polish, /\.reader-page-workspace > \.annotation-list-sidebar\s*\{[^}]*flex:\s*0\s+0\s+clamp\(120px,\s*16vw,\s*190px\)/s);
  assert.match(polish, /\.reader-page-workspace > \.annotation-list-sidebar\[data-empty="true"\]\s*\{[^}]*visibility:\s*hidden/);
  assert.match(reader, /value=\{selectedMark\.textAlign \|\| "left"\}[\s\S]*?onChange=/);
});

test("standalone font selector opens natively and restores the editor selection before applying a font", () => {
  const start = editor.indexOf('<select className="rich-editor-font-select"');
  const end = editor.indexOf("</select>", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const selector = editor.slice(start, end);
  assert.doesNotMatch(selector, /onMouseDown\s*=\s*\{\s*event\s*=>\s*event\.preventDefault/);
  assert.match(selector, /onMouseDown=\{\(\)\s*=>\s*\{/);
  assert.match(editor, /onSelectionUpdate:\s*\(\{ editor: current \}\) => \{[\s\S]*?fontSelectionRef\.current\s*=\s*\{ from: selection\.from, to: selection\.to \}/);
  assert.match(selector, /fontSelectionRef\.current/);
  assert.match(selector, /editor\.commands\.setTextSelection\(selection\)/);
  assert.doesNotMatch(selector, /preventDefault/);
});

test("annotation colour picker recalculates a fixed position inside the current viewport", () => {
  assert.match(reader, /positionPopupWithinViewport/);
  assert.match(reader, /document\.addEventListener\("scroll", positionPopover, true\)/);
  assert.match(reader, /window\.addEventListener\("resize", positionPopover\)/);
  assert.match(reader, /position:\s*"fixed"/);
});


test("PDF text indexing uses only the PDF's embedded text layer", () => {
  assert.match(nativeIndex, /page\.text\(\)/);
  assert.match(nativeIndex, /indexable_pdf_text/);
  assert.match(nativeIndex, /unsearchable/);
  assert.match(nativeIndex, /CREATE TABLE IF NOT EXISTS pdf_text_jobs/);
  assert.match(nativeIndex, /search-index-v2/);
  assert.doesNotMatch(nativeIndex, /std::process|Command::new|DynamicImage|render_with_config/);
});


test("monitor-aware sizing runs before onboarding and does not impose a permanent maximum", () => {
  assert.match(startupRouter, /useEffect\(\(\) => \{[\s\S]*?if \(!isNativeDesktop\(\)\) return;[\s\S]*?fitNativeWindowToWorkArea\(\)/);
  assert.match(nativeWindowLayout, /currentMonitor\(\)\s*\?\?\s*await primaryMonitor\(\)/);
  assert.match(nativeWindowLayout, /workArea\.size\.toLogical\(scaleFactor\)/);
  assert.match(nativeWindowLayout, /setSizeConstraints\(\{\s*minWidth:\s*fit\.minWidth,\s*minHeight:\s*fit\.minHeight/s);
  assert.match(nativeWindowLayout, /setSize\(new LogicalSize\(fit\.width, fit\.height\)\)/);
  assert.match(nativeWindowLayout, /setPosition\(new LogicalPosition\(x, y\)\)/);
  assert.doesNotMatch(nativeWindowLayout, /maxWidth:|maxHeight:/);
});

test("PDF annotation rail remains on the physical right in RTL layouts", () => {
  assert.match(polish, /\.app-shell\[dir="rtl"\] \.reader-page-workspace\s*\{[^}]*flex-direction:\s*row-reverse/s);
});
