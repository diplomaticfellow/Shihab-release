import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const indexer = read("src-tauri/src/search_index.rs");
const native = read("src/utils/nativeLibrary.ts");
const reader = read("src/components/PDFReader.tsx");
const app = read("src/App.tsx");
const buildScript = read("scripts/prepare-pdf-runtime.ps1");
const msix = read("scripts/package-msix.ps1");
const workflow = read(".github/workflows/build.yml");
const cargo = read("src-tauri/Cargo.toml");

test("PDF page indexing reads the embedded page text exposed by PDFium", () => {
  assert.match(indexer, /page\.text\(\)/);
  assert.match(indexer, /page_text\.all\(\)/);
  assert.match(indexer, /indexable_pdf_text/);
  assert.match(indexer, /unsearchable/);
  assert.match(indexer, /pdf_text_jobs/);
});

test("text search uses a local FTS index with Arabic normalization", () => {
  assert.match(indexer, /CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5/);
  assert.match(indexer, /normalize_arabic_search_text/);
  assert.match(indexer, /search-index-v2/);
});

test("the native API queues text indexing without exposing a reader status workflow", () => {
  assert.match(native, /start_pdf_text_indexing/);
  assert.match(app, /startNativePdfTextIndex\(file.id\)/);
  assert.match(native, /id.startsWith\("native:"\)/);
  assert.match(indexer, /strip_prefix\("native:"\)/);
  assert.doesNotMatch(reader, /startNativePdfTextIndex|pdfIndexStatus|startNativePdfIndexing/);
});

test("Windows packaging stages the PDFium runtime only", () => {
  assert.match(buildScript, /pdfium\.dll/);
  assert.match(msix, /resources\/native\/pdfium\/pdfium\.dll/);
  assert.match(workflow, /resources\/native\/pdfium\/pdfium\.dll/);
  assert.doesNotMatch(cargo, /image\s*=/);
});
