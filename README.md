# PDF Study Lab

Standalone sandbox for the PDF.js reader and annotation features extracted from the study website. No curriculum, teacher, lecture, or account dependencies.

## Features
- PDF.js rendering with lazy page rendering
- Highlight, underline, and text annotations
- Select, move, resize, edit, and adjust text size
- Two-finger touchscreen pinch zoom and Ctrl/Command trackpad pinch
- Page navigation, zoom controls, saved marks, undo, clear, and annotated PDF export
- Browser-local annotation persistence per PDF

## Add PDFs
Place PDFs anywhere inside `public/pdfs/` (subfolders are supported), then run:

```bash
npm run pdfs:scan
npm run dev
```

The scan script regenerates `src/pdf-manifest.json`. Restart Vite after adding PDFs. Commit both the PDF files and regenerated manifest to make them available on the deployed site.

## Run

```bash
npm install
npm run pdfs:scan
npm run dev
```

Annotations are stored in the current browser's localStorage. Use the PDF button to download an annotated copy. Local file uploads are temporary browser object URLs.
