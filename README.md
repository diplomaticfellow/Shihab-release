# Shihab

A deliberately small PDF study workspace. Read original PDFs, annotate page content, and attach one study note to each numbered pin. General PDF annotations and pin-linked notes are separate systems.

## The workflow

1. Upload a PDF. Shihab preserves the original file unchanged and automatically prepares a separate, image-based reading copy so documents with different fonts and encodings display consistently. This happens during import; users do not need to choose a conversion option.
2. Open a PDF in the continuous vertical reader. Scroll through pages naturally, use the zoom controls, or hold Ctrl while scrolling with a mouse wheel or two fingers on a trackpad to zoom (50%–400%).
3. Use the annotation toolbar for highlights, underlines, brackets, revision symbols, inline text, images and area markers. Select any annotation to move or resize it. Optional locks are available for text, image, highlight, bracket and area annotations.
4. Select the **Text** tool and click the page to place text directly on the PDF. Type in place; double-click an existing text object to edit it. Formatting controls appear only while a text object is selected.
5. Choose **Add numbered pin** and click a page location to create a numbered study-note pin. Shihab assigns the next number and opens that pin's note editor.
6. Format pin notes with headings, bold, italic, underline, strikethrough, highlighting, quotes, lists, undo and redo. Clicking the pin later opens the formatted note in read-only mode; choose **Edit note** to change it.
7. Search the Library's global search field to find pin-note text, standalone notes, annotation text, annotation labels and hashtags. Use **Knowledge** to browse standalone notes, tag backlinks and the graph. Printed words on PDF pages are not indexed.

## PDF handling and large documents

- Every imported PDF keeps an untouched original plus a separate, image-based reading copy prepared automatically by Shihab.
- PDFs can be organised into nested folders. Each PDF belongs to at most one folder; moving it changes metadata, not the PDF file.
- The original remains available for export and backups. The prepared reading copy is used for viewing and annotations; it does not overwrite or replace the source file.
- Preparation progress is shown during import. Existing libraries are upgraded automatically the first time an older document is opened.
- Library startup reads document metadata only; it does not retrieve every PDF. The browser development build keeps PDF Blobs in IndexedDB and reads requested byte slices from the selected Blob. The Windows desktop reader asks the native backend for only the byte ranges requested by PDF.js, rather than transferring the complete reading copy into JavaScript.
- The continuous reader virtualizes long documents: it keeps a bounded window of page components around the visible pages and preserves the remaining document height with lightweight spacers. Page canvases and page proxies are created as pages approach the viewport.
- PDF imports and writes still use bounded transfers. These import-time safeguards are separate from the range-based read path used when opening an already-prepared document.
- There is no app-defined document page-count or file-size cap. Real limits are available memory, disk space and (in the browser development build) IndexedDB quota. A document larger than available storage or system resources cannot be guaranteed to open.
- PDF rendering resources remain bundled locally, so reading does not depend on a public CDN.

Shihab performs this preparation automatically. There is no manual conversion setting or rasterization control in the reader. Very large or unusually complex documents can take longer to prepare; the original remains untouched if preparation fails.

## PDF annotations

PDF annotations are independent from numbered pins. They do not create notes and do not open the pin-note dialog.

Available page annotations:
- Highlights, underlines, brackets and area markers. An area marker is a dashed outline around a region; it does not crop or remove page content.
- Revision symbols: must-revise tick, important square, read-passage arrow, optional arrow, graded stars and memorise marker.
- Continuous page scrolling and zoom controls. Hold Ctrl while scrolling to zoom the PDF without scaling the application. Every annotation type can be moved and resized. Optional locks are available for highlights, brackets, area markers, text and images.
- PDF text annotations are clicked to edit, with formatting controls for size, bold, italic, underline, quote styling and alignment. A dedicated grip moves the text box and resize handles change its size. Only numbered pins open the separate note dialog.
- Underline marks always stay horizontal (0°), including after moving, resizing, migration and PDF export.
- PDF.js CMaps, standard fonts, WebAssembly image decoders and ICC colour profiles are bundled locally. Import and normal reading do not depend on fetching PDF rendering assets from a public CDN, so the native app can render supported Arabic/encoded PDFs while offline. Every newly imported document receives its image-based reading copy during import. Opening an existing library document never triggers rasterization; legacy documents without a prepared copy open directly from their stored original. There is no manual rebuild control.
- Pin-linked notes use rich text with headings, bold, italic, underline, strikethrough, highlight, quote blocks, lists, undo and redo.
- The collapsible Revision guide groups pages by symbol. Tick pages are the bookmark list (highest-priority must-revise material); memorise, important, passage and optional marks have their own page filters.
- **Delete all annotations** removes PDF annotations from the current document after confirmation. It deliberately keeps numbered pin notes, which are a separate feature.
- Free-text annotations and inserted image annotations.
- Annotation text, standalone notes and labels are included in search. PDF page words are not.

Older annotations saved by the previous Shihab version are migrated into the annotation layer when the PDF is opened. Legacy pins are migrated separately into the numbered-pin note system. Old browser data is not destructively erased during migration.

## Numbered pins and notes

A pin stores its own identifier, page, normalized position, number, note title and note text. Pin numbering continues after the highest number used for that PDF, including numbers that were previously deleted. Clicking a pin opens its note in read-only mode; editing is a deliberate separate action.

## Tags, linked pins and the Knowledge workspace

Tags and links are library-wide. Existing-tag search and linked references work in numbered pin notes, standalone notes and PDF text annotations.

- Type `#` in a pin note, standalone note or PDF text annotation to search existing library tags. Choose a suggestion with the mouse or arrow keys and Enter; typing a new hashtag and pressing Space still creates a new tag. Tags are case-insensitive; Arabic diacritics are ignored when matching, so vocalized and unvocalized spellings resolve to the same tag.
- Create standalone knowledge notes that do not need to belong to a PDF. Organise them in a separate nested folder tree from PDFs; each note belongs to at most one folder. Use the three-dot item menu to move a note to another folder.
- PDF documents have their own nested folders. Deleting a folder moves its contents and child folders to the parent (or Unfiled) without deleting any source documents or notes.
- Use `[[` to search for and insert a link to another standalone note. Note links work in standalone notes, numbered pin notes and PDF text annotations; clicking one opens the target note.
- Standalone notes participate in library-wide tag indexing, global search, backlinks and the knowledge graph. Export an individual note as Markdown; note links remain Obsidian-style `[[wikilinks]]` in the exported file.
- Open a tag to rename it across pin notes, PDF text snippets and standalone notes. Renaming to an existing tag merges their occurrences into the same tag.
- Click a tag to open **Knowledge → Tags & backlinks**. The tag page lists every matching numbered pin, PDF text snippet and standalone note, including the book name and page where applicable, source type and surrounding excerpt. Select a result to open its source; text snippets are selected in the reader and numbered pins open their note.
- Type `@` in a pin note, standalone note or PDF text snippet to search numbered pins across the entire library. Select a result to insert a linked reference to the original pin. The reference does not duplicate the note. Click it to navigate to the original book, page and pin.
- **Knowledge → Graph view** draws PDF, numbered-pin, text-snippet, standalone-note and tag nodes. Edges show which document contains a note, which tags it uses, and which pins or notes it references. Select a node to open its source.
- Filter node types, zoom and pan the graph, set a colour for each node group, and assign individual colours to tags. Colour preferences are stored locally.
- The Library's global search also returns matching hashtags alongside note and annotation results.

The graph is built from Shihab notes, text snippets, tags and explicit pin references. It does not index words printed on the PDF pages.

## Local-first desktop library

The Windows desktop application uses a user-selected library folder. Each document is stored under `documents/<document-id>/`:
- `original.pdf`: the imported source PDF.
- `reading.pdf`: the normalized, image-based copy used by the reader. Shihab creates it during import. Existing documents are opened from the stored reading copy, or from the original when no reading copy exists.
- `study.json`: numbered pin notes, PDF annotation geometry/content and the next pin number.
- `library-index.json`: the library's document list.

The selected library folder is remembered in the application's per-user configuration. The library itself consists of ordinary files and can be copied or backed up using File Explorer. Standalone notes are stored in `knowledge-notes.json`. Shihab does not upload PDFs or study notes to a Shihab server.

The Library also provides a portable `.studybackup` export and restore workflow. It includes original PDFs, reader copies, per-document study data, standalone notes and both folder trees with their assignments. Restore adds the archive's documents and notes to the currently selected library; it does not overwrite existing documents.

Metadata and PDF writes use temporary-file replacement. Native PDF imports are written in bounded chunks using Tauri's raw binary IPC payload rather than JSON arrays of individual byte values. Normal reading is range-based: PDF.js requests only the file offsets it needs, which the native backend reads with file seeking; the browser development build uses Blob slices from the selected IndexedDB record. The reader virtualizes page components so a very long book does not create a DOM node for every page. Explicit export/backup operations may still assemble a complete PDF because they need the whole file. The browser development build retains its IndexedDB/localStorage backend; the Windows desktop build uses the native filesystem library. The local library mode does not require an account. An optional Google Drive-backed library is implemented in the Windows desktop build and requires Google sign-in only when selected. It uses the installed-app OAuth flow with PKCE and the narrow `drive.file` scope; local storage remains account-free. The desktop app sends no usage telemetry. There is no Shihab-hosted document database. OCR and spaced-repetition scheduling are outside the initial release scope.

## Windows desktop application

Shihab is a Windows-first Tauri 2 desktop application. It reuses the React/TypeScript interface, PDF reader and annotation tools inside a native, resizable window. The window starts at 1440 × 920, has a 720 × 520 minimum size and retains responsive frontend breakpoints.

### Run the browser development version

Requirements: Node.js 24 or later.

```bash
npm install
npm run dev
```

### Run the Windows desktop version

Requirements:
- Windows 10 or 11
- Node.js 24 or later
- Rust stable and the MSVC toolchain
- Microsoft C++ Build Tools
- Microsoft Edge WebView2 Runtime

```bash
npm install
npm run desktop:dev
```

Build the Windows installer bundles:

```bash
npm run desktop:build
```

GitHub Actions also compiles the Windows executable. Manual installation and runtime QA on a physical Windows machine are still required.

## Project and release documentation

- [First-release checklist](docs/release-checklist.md)
- [Windows installer acceptance checklist](docs/windows-qa-checklist.md)
- [Contributing guide](CONTRIBUTING.md)
- [Security reporting](SECURITY.md)

