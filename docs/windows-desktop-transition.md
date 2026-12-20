# Windows desktop application

## Implemented

- Tauri 2 wraps the existing React + TypeScript Study Lab interface.
- PDF.js CMaps, standard-font data, decoder WASM and ICC colour profiles are copied from the installed package into `public/pdfjs` before dev/build; the desktop app does not rely on a public CDN for PDF rendering resources.
- Previously imported PDFs can rebuild their rasterized `reading.pdf` from the preserved `original.pdf` without deleting their pins or annotations.
- The Windows window is resizable, starts at 1440 × 920, and has a 720 × 520 minimum size.
- Existing responsive CSS breakpoints remain in place.
- The bundled PDF test library contains only the Arabic Kashf al-Shubuhat sample.

## Native library storage

The Windows desktop application asks the user to choose a library folder on first launch. The selected path is saved in the app's per-user configuration; the library files themselves remain in the user-selected folder.

```text
Study Lab library/
  library-index.json
  documents/
    <document-id>/
      document.json
      original.pdf
      reading.pdf
      study.json
```

- `original.pdf` is the imported source.
- `reading.pdf` is the rasterized, continuous-reader copy.
- `study.json` stores numbered pin notes, PDF annotations, and the next pin number.
- The `Rebuild reading copy` reader action regenerates only `reading.pdf`; original source data and study metadata stay untouched.
- `document.json` is per-document index metadata used to recover a missing or damaged library index.
- `library-index.json` lists documents for the library dashboard.

Metadata and PDF files are written through temporary-file replacement. Per-document study writes are serialised in the frontend to prevent older writes overwriting newer annotations. The native backend validates document IDs before composing paths. PDF.js rasterization now uses the bundled CMap, standard-font, WebAssembly decoder and ICC profile assets rather than CDN URLs.

The browser development build continues to use its existing IndexedDB/localStorage adapter. Native production builds use Tauri filesystem commands.

## Release readiness

### Already implemented

- Native user-selected library folder and local filesystem persistence.
- Original PDF preservation and rasterized reading copies.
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
