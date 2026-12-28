import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeSearchText } from "../src/utils/pinNotes.ts";
import { mapNativeIndexedSearchResult } from "../src/utils/globalSearch.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = relative => readFileSync(path.join(root, relative), "utf8");

test("Arabic search normalization removes harakat and unifies common letter variants", () => {
  assert.equal(normalizeSearchText("إِنَّهُ عَلَىٰ هَدًى"), "انه علي هدي");
  assert.equal(normalizeSearchText("المدرسة"), "المدرسه");
  assert.equal(normalizeSearchText("ﻻ"), "لا");
  assert.equal(normalizeSearchText("كِتَابٌ"), "كتاب");
  assert.equal(normalizeSearchText("۱۲۳ ٤٥٦"), "123 456");
});

test("native search result mapping opens the exact PDF page", () => {
  const page = mapNativeIndexedSearchResult({
    id: "page:book-1:12", kind: "page", title: "Al-Usool ath-Thalaathah.pdf",
    fileId: "book-1", page: 12, snippet: "الأصول الثلاثة"
  });
  assert.deepEqual(page, {
    id: "page:book-1:12", kind: "page", title: "الأصول الثلاثة",
    detail: "Al-Usool ath-Thalaathah.pdf · Page 12 · PDF text",
    fileId: "book-1", page: 12, snippet: "الأصول الثلاثة"
  });
});

test("SQLite index stores original display text separately from normalized FTS text", () => {
  const source = read("src-tauri/src/search_index.rs");
  assert.match(source, /original_text\s+TEXT NOT NULL/);
  assert.match(source, /normalized_text\s+TEXT NOT NULL/);
  assert.match(source, /CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5/);
  assert.match(source, /content='search_entries'/);
  assert.match(source, /CREATE TRIGGER IF NOT EXISTS search_entries_ai/);
  assert.match(source, /CREATE TRIGGER IF NOT EXISTS search_entries_ad/);
  assert.match(source, /CREATE TRIGGER IF NOT EXISTS search_entries_au/);
  assert.match(source, /PRAGMA user_version/);
});

test("PDF indexing is per-page and rasterizes only rejected text layers", () => {
  const source = read("src-tauri/src/search_index.rs");
  assert.match(source, /page\.text\(\)/);
  assert.match(source, /has_unicode_map_error/);
  assert.match(source, /unicode-replacement-character/);
  assert.match(source, /suspicious-arabic-word-density/);
  assert.match(source, /page\.render_with_config/);
  assert.match(source, /set_target_width\(1800\)/);
  assert.match(source, /set_maximum_height\(2400\)/);
  assert.match(source, /tempfile::tempdir/);
  assert.match(source, /drop\(temp\)/);
  assert.match(source, /INDEX_WORKER_QUEUE/);
  assert.match(source, /OMP_THREAD_LIMIT/);
  assert.doesNotMatch(source, /rasterizePdfForLibrary/);
});

test("OCR job persists page checkpoints, cancellation and retry state", () => {
  const source = read("src-tauri/src/search_index.rs");
  assert.match(source, /next_page INTEGER/);
  assert.match(source, /completed_pages INTEGER/);
  assert.match(source, /status='cancelled'/);
  assert.match(source, /cancelled-during-ocr/);
  assert.match(source, /mark_interrupted_ocr_pages_for_retry/);
  assert.match(source, /status='needs_ocr', reason='ocr-worker-failed'/);
  assert.match(source, /status='queued'/);
  assert.match(source, /already_indexed/);
  assert.match(source, /retry_needs_ocr/);
});

test("the app refreshes FTS rows from notes, pins, annotations, tags and folders", () => {
  const app = read("src/App.tsx");
  assert.match(app, /replaceNativeKnowledgeSearchIndex\(entries\)/);
  assert.match(app, /knowledgeIndex\.sources\.map/);
  assert.match(app, /knowledgeIndex\.tags\.map/);
  assert.match(app, /globalSearchFolders\.map/);
  assert.match(app, /searchNativeLibraryIndex/);
  assert.match(app, /mapNativeIndexedSearchResult/);
  assert.match(app, /listen\("shihab-pdf-index-updated"/);
  assert.match(app, /result\.kind === "page"/);
  assert.match(app, /openDocument\(file, result\.page\)/);
});

test("reader exposes Indexed, Needs OCR, OCR-in-progress and retry/cancel states in both locales", () => {
  const reader = read("src/components/PDFReader.tsx");
  const preferences = read("src/utils/preferences.ts");
  const styles = read("src/styles-polish.css");
  for (const key of [
    "pdfIndexIndexed", "pdfIndexNeedsOcr", "pdfIndexOcrRunning",
    "pdfIndexRetryOcr", "pdfIndexResume", "pdfIndexCancel"
  ]) {
    assert.equal((preferences.match(new RegExp("\\b" + key + "\\s*:", "g")) || []).length, 2, key + " must be translated in both locales");
  }
  assert.match(reader, /getNativePdfIndexStatus/);
  assert.match(reader, /startNativePdfIndexing/);
  assert.match(reader, /cancelNativePdfIndexing/);
  assert.match(reader, /resumePdfIndex/);
  assert.match(reader, /role="status"/);
  assert.match(styles, /\.reader-index-status/);
});

test("search database is derived app-data state outside the synced library", () => {
  const source = read("src-tauri/src/search_index.rs");
  const config = read("src-tauri/tauri.conf.json");
  assert.match(source, /app_data_dir\(\).*search-index/s);
  assert.match(source, /search-index/);
  assert.match(config, /resources\/native/);
  assert.doesNotMatch(source, /save_document_study_data/);
});

test("native distribution pins PDFium and Tesseract binaries and carries their notices", () => {
  const script = read("scripts/prepare-search-engines.ps1");
  const readme = read("src-tauri/resources/native/README.md");
  const cargo = read("src-tauri/Cargo.toml");
  assert.match(script, /pdfium-win-x64\.tgz/);
  assert.match(script, /836a77c9053f624839c66010cddea7b675628a36b8831d2330178bb169d241b6/);
  assert.match(script, /tesseract-5\.5\.6/);
  assert.match(script, /chromium\/8179/);
  assert.match(script, /094084a2c183be3b2d834ae5e15a942ebb85695ea164b1364e50d650c931d7e8/);
  assert.match(script, /tessdata_fast/);
  assert.match(script, /ara\.traineddata/);
  assert.match(script, /\.Name -eq "licenses"/);
  assert.match(script, /PDFium-LICENSE/);
  assert.ok(!script.includes("/PATENTS?format=TEXT"));
  assert.match(readme, /Apache-2\.0/);
  assert.match(cargo, /pdfium-render = \{ version = "0\.9\.8", features = \["thread_safe"\] \}/);
  assert.match(cargo, /features = \["bundled"\]/);
});


test("custom Store MSIX includes the PDFium and Tesseract resource tree", () => {
  const script = read("scripts/package-msix.ps1");
  const workflow = read(".github/workflows/build.yml");
  assert.match(script, /src-tauri\/resources\/native/);
  assert.match(script, /Copy-Item -LiteralPath \$nativeResourceSource -Destination \$nativeResourceParent -Recurse -Force/);
  assert.match(script, /tesseract\/tessdata\/ara\.traineddata/);
  assert.match(script, /pdfium\/THIRD_PARTY_NOTICES\/PDFium-LICENSE/);
  assert.match(workflow, /resources\/native\/pdfium\/pdfium\.dll/);
  assert.match(workflow, /resources\/native\/tesseract\/tesseract\.exe/);
  assert.match(workflow, /resources\/native\/tesseract\/tessdata\/ara\.traineddata/);
});

test("native worker serializes requests across active library roots and caches PDFium bindings", () => {
  const source = read("src-tauri/src/search_index.rs");
  assert.match(source, /static PDFIUM_INSTANCE: OnceLock/);
  assert.match(source, /static INDEX_WORKER_QUEUE: Mutex<IndexWorkerQueue>/);
  assert.match(source, /active_root: Option<PathBuf>/);
  assert.match(source, /queue\.pending\.push/);
  assert.match(source, /queue\.pending\.remove\(0\)/);
  assert.match(source, /Pdfium::bind_to_library/);
  assert.match(source, /resources\.join\("resources"\)\.join\("native"\)\.join\("pdfium"\)/);
  assert.match(source, /resources\.join\("resources"\)\.join\("native"\)\.join\("tesseract"\)/);
});

test("deleted PDFs are purged from the derived index and renamed PDFs update page-result titles", () => {
  const source = read("src-tauri/src/search_index.rs");
  assert.match(source, /DELETE FROM pdf_pages WHERE document_id=\?1/);
  assert.match(source, /DELETE FROM search_entries WHERE file_id=\?1/);
  assert.match(source, /DELETE FROM ocr_jobs WHERE document_id=\?1/);
  assert.match(source, /UPDATE search_entries SET title=\?2, normalized_title=\?3/);
});

test("bundled SQLite exposes FTS5 and external-content triggers preserve searchable rows", () => {
  const source = read("src-tauri/src/search_index.rs");
  assert.match(source, /CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5/);
  assert.match(source, /INSERT INTO search_fts\(search_fts\) VALUES \('rebuild'\)/);
  assert.match(source, /search_entries_ai/);
  assert.match(source, /search_entries_ad/);
  assert.match(source, /search_entries_au/);
  assert.match(source, /if status != "indexed" \|\| text\.trim\(\)\.is_empty\(\)/);
  const cargo = read("src-tauri/Cargo.toml");
  assert.match(cargo, /rusqlite = \{ version = "0\.44\.0", features = \["bundled"\] \}/);
});

test("Tesseract Windows setup is silent and uses its documented custom install directory switch", () => {
  const script = read("scripts/prepare-search-engines.ps1");
  assert.ok(script.includes('"/S", "/D=$installRoot"'));
  assert.ok(!script.includes("VERYSILENT") && !script.includes("SUPPRESSMSGBOXES") && !script.includes("/DIR="));
  assert.match(script, /tesseract-5\.5\.6-setup\.exe/);
});
