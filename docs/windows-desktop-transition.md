# Windows desktop application

## Implemented

- Tauri 2 wraps the existing React + TypeScript Shihab interface.
- PDF.js CMaps, standard-font data, decoder WASM and ICC colour profiles are copied from the installed package into `public/pdfjs` before dev/build; the desktop app does not rely on a public CDN for PDF rendering resources.
- Every imported PDF now receives an image-based `reading.pdf` automatically. The source `original.pdf` remains unchanged; older library entries are upgraded the first time they are opened.
- The Windows window is resizable, starts at 1440 × 920, and has a 720 × 520 minimum size.
- Existing responsive CSS breakpoints remain in place.
- The bundled PDF test library contains only the Arabic Kashf al-Shubuhat sample.

## Native library storage

The Windows desktop application asks the user to choose a library folder on first launch. The selected path is saved in the app's per-user configuration; the library files themselves remain in the user-selected folder.

```text
Shihab library/
  library-index.json
  documents/
    <document-id>/
      document.json
      original.pdf
      reading.pdf
      reading-copy.version
      study.json
```

- `original.pdf` is the imported source.
- `reading.pdf` is the required normalized reader copy. The application renders this copy, while the original remains available for export and backup.
- `study.json` stores numbered pin notes, PDF annotations, and the next pin number.
- `reading-copy.version` marks the prepared reading-copy format. The marker is not a condition for opening an existing document: if a reading copy is present it is used; otherwise the original is opened directly. Rasterization is import-time only. There is no user-facing conversion control.
- `document.json` is per-document index metadata used to recover a missing or damaged library index.
- `library-index.json` lists documents for the library dashboard.

PDF upload and download use bounded 512 KiB chunks, so large files are not converted into whole-document JavaScript number arrays. Library startup loads document metadata without loading every PDF; the selected document is loaded only when opened. Metadata writes use temporary-file replacement, and per-document study writes are serialised in the frontend. The native backend validates document IDs before composing paths. PDF.js uses bundled CMap, standard-font, WebAssembly decoder and ICC profile assets rather than CDN URLs.

The browser development build continues to use its existing IndexedDB/localStorage adapter. Native production builds use Tauri filesystem commands.

## Release readiness

### Already implemented

- Native user-selected library folder and local filesystem persistence.
- Byte-for-byte original PDF preservation, chunked native file transfer and on-demand reader loading.
- Numbered pins, rich notes, annotations, library-wide tags, pin references and the knowledge graph.
- Portable `.studybackup` export/restore for PDFs, annotations, pins and standalone notes.
- Both NSIS (`.exe`) and MSI installer targets are configured in Tauri.
- CI builds the Windows executable and both installer formats and retains the artifacts.

### Still required before public release

1. Choose the final product name, identity, app icon and licensing model.
2. Finalize the first-launch onboarding and the default Library/dashboard experience.
3. Test NSIS and MSI installation, upgrade, uninstall and clean reinstall on Windows 10 and 11.
4. Exercise first-run library selection, import, large PDFs, annotations, pin references, standalone notes, backup/restore and close/reopen persistence on a physical Windows machine.
5. Test display scaling, minimum window size, WebView2 availability and offline rendering on Windows.
6. Publish a dedicated download website and link it to versioned GitHub Releases.
7. Add release notes, support/privacy information, repository contribution guidance and a final licence decision.
8. Decide whether the first public installers will be unsigned or use a Windows code-signing certificate.

### Explicitly outside the first release

Cloud synchronisation, account sign-in, usage analytics, OCR, scheduled spaced repetition and extended book/EPUB import workflows are deferred. The first release is a local-first PDF study application.

## Portability rules

- React components must remain independent of platform-specific paths.
- Native filesystem operations stay behind Tauri commands.
- Use user-selected directories; never hard-code Windows paths.
- Keep sidecar JSON data schemas platform-neutral.
- Preserve responsive CSS and test window sizing, display scaling, and embedded WebView rendering on each supported OS.
