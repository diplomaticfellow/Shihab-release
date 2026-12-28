# Hybrid PDF text extraction, OCR and search

## Architecture

```mermaid
flowchart TD
    A[PDF added to Shihab library] --> B[One native indexing queue]
    B --> C[PDFium opens original.pdf]
    C --> D[Extract text and inspect character mapping]
    D --> E{Page text passes quality checks?}
    E -->|Yes| F[Keep extracted page text]
    E -->|No| G[Render only this page to bounded temporary PNG]
    G --> H[Tesseract 5 with ara plus optional eng]
    H --> I{OCR produced usable text?}
    I -->|Yes| J[Keep OCR page text]
    I -->|No / engine unavailable| K[Mark page Needs OCR]
    F --> L[Normalize search copy]
    J --> L
    K --> M[Persist page status and reason]
    L --> N[SQLite source rows plus FTS5]
    O[Notes, pins, annotations, tags, folders] --> N
    N --> P[Global search results]
    P --> Q[Open source document or exact PDF page]
```

PDF.js remains the viewer/rendering path. The native PDFium path is a separate extractor and OCR raster source. This avoids all-pages rasterization and leaves the original PDF, reading-copy and annotation storage untouched.

## Engine choice and licensing

| Component | Role | License / distribution decision |
|---|---|---|
| PDFium | Text extraction, ToUnicode map errors, bounded page raster | The upstream LICENSE contains its BSD-style notice and Apache 2.0 terms, including a patent grant; package that file and the matching third-party notices with the exact binary. |
| `pdfium-render` | Rust adapter over PDFium C API | MIT wrapper; it does not ship the PDFium binary. |
| Tesseract 5 | Offline OCR fallback | Apache-2.0 engine; Leptonica is BSD-2-Clause. Include the Windows release SPDX bill of materials. |
| `tessdata_fast` `ara` + `eng` | Compact LSTM models | Apache-2.0; compact integerized models suit the single-worker 8 GB target. |
| SQLite / `rusqlite` | Local search index and FTS5 | SQLite is public domain; rusqlite is MIT. `bundled` compiles SQLite into Shihab, avoiding dependency on an outdated system SQLite. |

Poppler offers mature command-line extraction (pdftotext) and rendering tools, but its GPL distribution terms are a poor fit for a permissively distributed desktop binary unless Shihab is prepared to comply with the applicable GPL obligations. MuPDF offers a compact, capable integrated renderer/extractor, but its AGPL-3.0 terms or a separate commercial licence make it unsuitable for this distribution model. PDFium requires bundling and maintaining a native DLL, and its extraction ordering/ToUnicode mapping must be quality-checked, but its BSD-style licence and direct text + bitmap APIs make it the best fit here.

## Extraction and OCR rules

1. Read `documents/<id>/original.pdf`; never rewrite or replace it.
2. Load a PDF once and process pages serially. PDFium returns text in content-stream order; custom layouts do not always follow visual reading order. Search is word-oriented, but snippets can still have unusual RTL sequencing.
3. First attempt `PdfPageText::all()`. Inspect each PDFium character's `has_unicode_map_error()` signal for missing or broken ToUnicode mappings.
4. Flag a page for OCR when extraction is empty, has U+FFFD, private-use glyphs, unexpected controls, failed Unicode mapping, very short suspicious text, or Arabic glyph density / word segmentation looks implausible.
5. Do not OCR sound pages. Render only failed pages, capped at 1800 px wide and 2400 px high. Only one page bitmap and one Tesseract process exist at a time.
6. Use `tessdata_fast` Arabic and English LSTM models with `--oem 1`, `--psm 3`, and `OMP_THREAD_LIMIT=1`. If OCR engine/data are missing, preserve the page as `Needs OCR`; never claim it was indexed.
7. Commit each page and status before advancing. Cancellation is checked while Tesseract runs. A crash resets the active job to queued and resumes by skipping already-indexed pages. Per-page temp directories are removed after processing or cancellation.

The quality checks are conservative rather than pretending to understand every PDF layout. A visual RTL or ligature problem can remain even without a Unicode-map error. The heuristics catch obvious broken layers; representative Arabic books should be used to tune thresholds and false positives. A manual per-page force-OCR action is a sensible extension for edge PDFs.

## Arabic search normalization

The index preserves `original_text` for display and stores a second normalized field for search. The normalizer removes harakat / Quranic annotation marks and tatweel; folds alef variants to `ا`, `ى` / hamza-on-ya to `ي`, `ة` to `ه`, Persian kaf/ya to Arabic kaf/ya, and Arabic/Persian digits to ASCII. Source text is never rewritten.

This intentionally broad matching may conflate terms (especially `ة` / `ه`), so it applies only to the search key. The UI displays original extracted/OCR text.

## SQLite schema

- `search_entries`: canonical rows for PDF titles, standalone notes, pins, text annotations, tags, folders and per-page PDF text/OCR. Stores original display text plus normalized title/body.
- `search_fts`: FTS5 external-content virtual table over normalized title/body. Insert/update/delete triggers keep it synchronized with `search_entries`.
- `pdf_pages`: per-document/page status, extraction method, original result, reason and timestamp.
- `ocr_jobs`: queue state, source size/modified fingerprint, total/next/completed page checkpoint and error.

SQLite lives in Tauri `app_data_dir/search-index/`, keyed to active library root, not inside the library. It is rebuildable, excluded from backups and Drive sync, and does not alter existing JSON notes or study data.

## Resource budget and packaging

The worker uses one blocking worker, one open PDF document at a time, one page raster at a time, an 1800×2400 render cap, and one Tesseract thread. An 1800×2400 RGBA bitmap is about 16.5 MiB before intermediate buffers; it is dropped before the next page. OCR still uses native working memory, but no whole-document bitmap cache is created. Large source PDFs remain on disk and are processed page by page.

The Windows desktop build stages a pinned x64 PDFium DLL and Tesseract runtime plus only Arabic/English `tessdata_fast`. SHA-256 checks pin the engine downloads. The runtime is bundled locally and does not require internet access during use. Engine binaries are build outputs and are intentionally not committed.

## UI status model

- **Indexed** — all pages completed extraction/OCR (some blank pages may contain no text).
- **Needs OCR** — one or more pages remain unrecognised or OCR engine/data are unavailable. Retry queues only those pages.
- **OCR in progress** — a page is being rasterized/recognised.
- **Indexing** — direct text extraction is still processing pages.
- **Failed / Paused** — distinct failure or cancellation states; neither is represented as success.
