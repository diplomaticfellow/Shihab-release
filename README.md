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
Place PDFs anywhere inside `public/pdfs/` (subfolders are supported). The manifest scan runs automatically before both `npm run dev` and `npm run build`. To run the scan manually:

```bash
npm run pdfs:scan
```

The scan script recursively regenerates `src/pdf-manifest.json`. All discovered files appear in the website library and can be selected in the sidebar. For local development, restart the Vite server after adding PDFs (or run `npm run pdfs:scan` to update the manifest while it is running). Commit the PDFs; the production build regenerates the manifest automatically.

## Run

```bash
npm install
npm run pdfs:scan
npm run dev
```

Annotations are stored in the current browser's localStorage. Use the PDF button to download an annotated copy. Local file uploads are temporary browser object URLs.
