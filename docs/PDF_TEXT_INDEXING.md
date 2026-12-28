# PDF embedded-text search

Shihab builds a local full-text index from text that is already embedded in a PDF.
The PDFium runtime parses the original document and exposes its existing text
layer. Shihab normalizes that text for search and stores a derived index in
SQLite FTS5 under the Tauri application-data directory.

## Data flow

1. Shihab opens the original PDF through PDFium.
2. Each page's existing text layer is extracted.
3. Arabic normalization removes common diacritics and unifies common letter
   variants while preserving the source text for result snippets.
4. Searchable page text is stored in the local FTS5 index with its document ID
   and page number.
5. The index is rebuilt when the PDF's size or modification timestamp changes.

The index is local derived data. It is not written into the PDF, included in
library backups or synchronized to Google Drive. Original documents, reading
copies, annotations and notes remain unchanged.

## What is and is not searchable

A page is searchable only when its PDF contains an extractable text layer with
usable Unicode mappings. Image-only pages, scans without embedded text, and
pages whose text layer is materially malformed are left out of full-text
results. Shihab still displays those pages in the PDF reader and all reading,
annotation, pin, note and export features continue to work.

Text extraction is best-effort: unusual font encodings, damaged character maps,
or publisher-specific PDF structures can prevent some content from being
indexed. This does not alter or repair the source file.

## Runtime and resource constraints

The Windows package stages the pinned PDFium runtime and its third-party
licence notices. Indexing runs locally in a serialized background worker,
uses page checkpoints, and stores only extracted text in the local database.
The derived database can be deleted and rebuilt without affecting the library.

The application does not render page images for text recognition and does not
ship an image-recognition runtime or language models.
