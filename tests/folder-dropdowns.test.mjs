import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("PDF and standalone-note folder lists use the same default-collapsed inline accordion", async () => {
  const app = await read("src/App.tsx");
  assert.ok(app.includes("const [pdfFoldersExpanded, setPdfFoldersExpanded] = useState(false)"));
  assert.ok(app.includes("const [noteFoldersExpanded, setNoteFoldersExpanded] = useState(false)"));
  assert.ok(app.includes('aria-controls="pdf-folder-options"'));
  assert.ok(app.includes('aria-controls="standalone-note-folder-options"'));
  assert.ok(app.includes("aria-expanded={pdfFoldersExpanded}"));
  assert.ok(app.includes("aria-expanded={noteFoldersExpanded}"));
  assert.ok(app.includes("{pdfFoldersExpanded && visiblePdfFolders.length > 0 && ("));
  assert.ok(app.includes("{noteFoldersExpanded && visibleNoteFolders.length > 0 && ("));
});

test("the notes list remains a separate scrollable sibling under bounded folder cards", async () => {
  const app = await read("src/App.tsx");
  const browser = app.indexOf('className="folder-browser note-folder-browser"');
  const noteList = app.indexOf('className="knowledge-note-list"', browser);
  assert.ok(browser >= 0 && noteList > browser);
  const css = await read("src/styles-polish.css");
  assert.match(css, /\.knowledge-notes-sidebar \.knowledge-note-list\s*\{[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto;/);
  assert.match(css, /\.knowledge-notes-sidebar \.note-folder-card-grid\s*\{[^}]*max-height:[^;]+;[^}]*overflow-y:\s*auto;/);
  assert.match(css, /\.folder-collapse-toggle\[aria-expanded="true"\] svg\s*\{[^}]*rotate\(180deg\)/);
});
