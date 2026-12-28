# Native PDF indexing runtime

The Windows build script `scripts/prepare-search-engines.ps1` downloads, checksum-verifies and stages the native engines into this folder before Tauri packaging.

Expected staged layout:

```text
native/
  pdfium/
    pdfium.dll
    THIRD_PARTY_NOTICES/
  tesseract/
    tesseract.exe
    *.dll
    tessdata/
      ara.traineddata
      eng.traineddata
```

Do not commit the downloaded binaries or user PDF data. The build uses PDFium 160.0.8179.0 (non-V8 x64 runtime) and Tesseract 5.5.6. Tesseract language data is pinned to a `tessdata_fast` commit.

The native index is derived state held in the Tauri app-data directory. It is not placed in the selected library directory, archive backups or Google Drive sync root.

License notice summary:
- PDFium's upstream LICENSE contains its BSD-style notice and Apache 2.0 terms, including a patent grant. Retain that file and the version-matched third-party notices for the exact binary build. The binary distribution also includes its build attestation.
- `pdfium-render` is a Rust wrapper and does not ship the PDFium runtime itself.
- Tesseract code is Apache-2.0; Leptonica is BSD-2-Clause. The shipped Windows installer SPDX document is included with the Tesseract notices.
- `tessdata_fast` trained models are Apache-2.0.
- This directory is build output. Regenerate it from the pinned URLs rather than manually copying binaries.
