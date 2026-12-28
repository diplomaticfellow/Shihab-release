import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fitLogicalWindowSize } from "../src/utils/windowSizing.ts";
import { computePopoverPosition } from "../src/utils/floatingPosition.ts";

const root = new URL("..", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");

test("saved window dimensions are fitted to the active monitor logical area", () => {
  const laptop = fitLogicalWindowSize({ width: 1440, height: 920 }, { width: 1366, height: 768 }, 1.25);
  assert.deepEqual(laptop, { width: 1027, height: 516 });
  const fourKScaled = fitLogicalWindowSize({ width: 1440, height: 920 }, { width: 3840, height: 2160 }, 2);
  assert.deepEqual(fourKScaled, { width: 1440, height: 907 });
  const fallback = fitLogicalWindowSize(
    { width: Number.NaN, height: Number.POSITIVE_INFINITY }, { width: 1920, height: 1080 }, 0
  );
  assert.deepEqual(fallback, { width: 1280, height: 820 });
});

test("popover flips above an anchor close to the bottom edge", () => {
  const position = computePopoverPosition(
    { top: 670, right: 280, bottom: 698, left: 250 },
    { width: 240, height: 190 }, { width: 900, height: 720 }
  );
  assert.equal(position.top, 472);
  assert.equal(position.left, 40);
  assert.equal(position.width, 240);
});

test("popover shifts left and remains within a narrow viewport", () => {
  const position = computePopoverPosition(
    { top: 110, right: 316, bottom: 138, left: 286 },
    { width: 260, height: 180 }, { width: 320, height: 480 }
  );
  assert.equal(position.left, 48);
  assert.equal(position.width, 260);
  assert.ok(position.left + position.width <= 308);
});

test("tiny viewports still produce in-bounds popover coordinates", () => {
  const position = computePopoverPosition(
    { top: 10, right: 30, bottom: 28, left: 0 },
    { width: 280, height: 420 }, { width: 240, height: 180 }, 8, 6
  );
  assert.ok(position.left >= 8);
  assert.ok(position.top >= 8);
  assert.ok(position.left + position.width <= 232);
  assert.ok(position.top <= 172);
});

test("font selector remains an operable native select and applies the selected font mark", () => {
  const editor = read("src/components/RichTextEditor.tsx");
  const start = editor.indexOf('className="rich-editor-font-select"');
  assert.notEqual(start, -1);
  const selectStart = editor.lastIndexOf("<select", start);
  const selectEnd = editor.indexOf("</select>", start) + "</select>".length;
  const select = editor.slice(selectStart, selectEnd);
  assert.doesNotMatch(select, /onMouseDown\s*=\s*\{[^}]*preventDefault/);
  assert.match(select, /onChange=\{event\s*=>/);
  assert.match(select, /setMark\("studyFontFamily"/);
  assert.match(select, /unsetMark\("studyFontFamily"/);
});

test("colour picker uses viewport-aware fixed positioning and tracks scroll/resize", () => {
  const reader = read("src/components/PDFReader.tsx");
  assert.match(reader, /computePopoverPosition/);
  assert.match(reader, /addEventListener\("resize"/);
  assert.match(reader, /addEventListener\("scroll",\s*reposition,\s*true\)/);
  const css = read("src/responsive-workspace.css");
  assert.match(css, /\.annotation-color-popover\s*\{[^}]*position:\s*fixed/s);
});

test("OCR diagnostic is surfaced in the reader and includes per-page failure reasons", () => {
  const reader = read("src/components/PDFReader.tsx");
  assert.match(reader, /reader-index-diagnostic/);
  assert.match(reader, /pdfIndexStatus\.error/);
  const rust = read("src-tauri/src/search_index.rs");
  assert.match(rust, /SELECT reason FROM pdf_pages/);
  assert.match(rust, /stderr\.log/);
});

test("responsive guard stylesheet is loaded last and provides page/panel scrolling", () => {
  const main = read("src/main.tsx");
  assert.ok(main.indexOf('"./responsive-workspace.css"') > main.indexOf('"./styles-polish.css"'));
  const css = read("src/responsive-workspace.css");
  assert.match(css, /overflow-y:\s*auto/);
  assert.match(css, /@container shihab-knowledge \(max-width:\s*720px\)/);
  assert.match(css, /\.reader-content\s*\{[^}]*flex-direction:\s*column/s);
  assert.doesNotMatch(css, /display:\s*none/);
});

test("compact reader toolbars retain descriptive labels instead of hiding them", () => {
  const css = read("src/responsive-workspace.css");
  assert.match(css, /\.reader-toolbar \.reader-back span\s*\{\s*display:\s*inline/s);
  assert.match(css, /\.reader-controls \.revision-toggle span\s*\{\s*display:\s*inline/s);
  assert.match(css, /\.reader-controls \.add-pin-button\s*\{[^}]*white-space:\s*normal/s);
});

test("Tauri permits compact desktop windows", () => {
  const config = JSON.parse(read("src-tauri/tauri.conf.json"));
  assert.equal(config.app.windows[0].minWidth, 520);
  assert.equal(config.app.windows[0].minHeight, 320);
});

test("window size restoration fits to the current monitor and persists resize dimensions", () => {
  const app = read("src/App.tsx");
  assert.match(app, /fitLogicalWindowSize/);
  assert.match(app, /onResized/);
  assert.match(app, /new LogicalSize/);
  assert.match(app, /currentMonitor/);
  assert.match(app, /onMoved/);
  assert.match(app, /onScaleChanged/);
  const capability = JSON.parse(read("src-tauri/capabilities/default.json"));
  assert.ok(capability.permissions.includes("core:window:allow-set-size"));
  assert.ok(capability.permissions.includes("core:window:allow-center"));
});
