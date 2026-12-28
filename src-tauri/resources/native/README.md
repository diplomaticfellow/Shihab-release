# Native PDF runtime

The Windows build script scripts/prepare-search-engines.ps1 downloads,
checksum-verifies and stages the PDFium runtime into this directory before
Tauri packaging.

Expected staged layout:

    native/
      pdfium/
        pdfium.dll
        THIRD_PARTY_NOTICES/
          PDFium-LICENSE
          licenses/
          pdfium-attestation.json

Do not commit downloaded binaries or user PDF data. The build uses PDFium
160.0.8179.0 (non-V8 x64 runtime). The native library is used for PDF parsing
and extracting text that is already embedded in the source document.

The local SQLite full-text index is derived application data. It is stored in
the Tauri app-data directory, excluded from backups and Drive sync, and can be
rebuilt without modifying original PDFs, reading copies, annotations or notes.

License notice summary:
- PDFium's upstream LICENSE contains its BSD-style notice and Apache 2.0 terms,
  including a patent grant. Retain that file and the version-matched third-party
  notices for the exact binary build.
- pdfium-render is a Rust wrapper and does not ship the PDFium runtime itself.

This directory is build output. Regenerate it from the pinned URL and checksum
rather than manually copying binaries.
