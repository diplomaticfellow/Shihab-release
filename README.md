# Shihab

**Shihab (شهاب)** is a local-first Windows study workspace for reading PDFs, marking important passages, writing structured notes, and connecting ideas across books.

The first release is a **Windows desktop application** built with Tauri 2, React, TypeScript and Rust. The browser-based Vite build is for development and testing; Shihab is not a web application.

## Features

- **PDF library:** Import PDFs, organise them into nested folders, and keep the original file unchanged. Shihab reads the original directly and creates a rasterized compatibility copy only when PDF.js cannot open it.
- **Reading and annotation:** Read long documents in a continuous, virtualised reader. Add highlights, underlines, brackets, revision marks, text and image annotations.
- **Numbered study pins:** Place numbered pins on pages and attach formatted notes to each one.
- **Connected knowledge:** Create standalone notes, use `#tags`, link notes with `[[wikilinks]]`, reference numbered pins with `@`, browse backlinks, and explore the knowledge graph.
- **Library navigation:** Find PDFs, folders, notes, pins, annotations and tags with global search (`Ctrl+K)); keep books in Favourites or Recently opened; sort and progressively browse large PDF, folder and note collections.
- **Revision workspace:** Review numbered pins and marked passages across the library, filtered by memorisation, importance, reading and other revision marks.
- **Custom PDF shortcuts:** Change tool key bindings from the reader's shortcut panel, detect conflicts and restore defaults.
- **Search and backup:** Search source titles, note text, annotations and tags across the library. Printed PDF page text is not currently indexed. Export portable library backups and individual notes as Markdown.
- **Automatic Drive sync:** When Drive storage or optional Drive backup is enabled, successful local edits are queued for background synchronization; offline edits remain local and retry when online.
- **Reader zoom:** Adjust magnification with the PDF reader's dedicated minus and plus controls. Standard wheel and trackpad scrolling remains document navigation.
- **English and Arabic:** Switch the interface language, including right-to-left Arabic layout.
- **Local-first storage:** Keep the library in a folder you control. Local mode requires no Shihab account or sign-in.

## Download

The first public distribution will be announced here once Windows installer signing or the Microsoft Store MSIX submission is ready. The current CI releases are unsigned test builds; do not treat them as public production installers.

Shihab is still undergoing release acceptance. A successful automated build is not a substitute for testing installation, upgrades, data persistence and PDF behaviour on real Windows machines.

## Storage and privacy

Shihab ships without sample PDFs or a preloaded library. A first-time installation opens onboarding and starts with an empty library. Existing local libraries are preserved across app updates.

Shihab offers two storage modes:

- **Local library:** PDFs and study data stay in the folder selected by the user. No account is required.
- **Google Drive:** An optional, user-authorised library for syncing between computers. It uses Google's installed-app OAuth flow with PKCE and the `drive.file` permission. Google sign-in is requested only when Drive is selected. Drive availability depends on the publisher configuring the OAuth Desktop client for the build.

The desktop application does **not** send usage telemetry or heartbeats. Shihab does not request Gmail access and does not operate a server that stores users' PDF libraries. GitHub release download counts and repository traffic may be used as aggregate adoption indicators; they are not unique-user or active-installation counts.

Read the [privacy policy](PRIVACY.md) for the complete data-flow description.

## Run from source

### Requirements

For the Windows desktop application:

- Windows 10 or 11
- Node.js 24
- Rust stable toolchain
- Microsoft C++ Build Tools with the MSVC toolchain
- Microsoft Edge WebView2 Runtime

### Install dependencies and run

```powershell
npm ci
npm run desktop:dev
```

### Build Windows installers

```powershell
npm run desktop:build
```

The build produces the Windows executable and the configured NSIS and MSI installer bundles under `src-tauri/target/release/`.

### Prepare a Microsoft Store MSIX package

Install the Microsoft WinApp CLI on Windows:

```powershell
winget install Microsoft.winappcli --source winget
```

After reserving **Shihab Study** in Partner Center, the exact package identity is already configured in `scripts/package-msix.ps1`:

- Package/Identity Name: `DanialJeelani.ShihabStudy`
- Publisher: `CN=2E4691EB-5CAE-4E18-919E-1AB6C3333D44`
- Publisher Display Name: `Danial Jeelani`

The Store-submission command uses these exact values and refuses conflicting environment-variable overrides. You do not need to set them manually.

For a locally installable development package signed with a self-signed development certificate, run:

```powershell
npm run desktop:msix
```

For an MSIX package intended for Microsoft Store submission (Microsoft signs it after certification), run:

```powershell
npm run desktop:msix:store
```

The generated package is placed under `artifacts/msix/` and uses the reserved Store name **Shihab Study** in its package manifest; the app itself remains branded **Shihab**. The development certificate is only for local testing; never distribute that package as a public release. See [Microsoft Store packaging](docs/microsoft-store.md) for the identity and submission requirements.

### Run automated checks

```powershell
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

For Google Drive publisher configuration, see [Google Drive setup](docs/google-drive-setup.md). For the physical-device test process, see the [Windows acceptance checklist](docs/windows-qa-checklist.md).

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/` | React interface, PDF reader, knowledge workspace and client-side storage logic |
| `src-tauri/` | Rust backend, Tauri configuration, Windows integration and Google Drive sync |
| `public/` | Application branding assets only; user PDFs are never bundled |
| `scripts/` | Build-time PDF.js assets and Windows packaging helpers |
| `tests/` | Automated frontend and utility regression tests |
| `docs/` | Architecture, setup and release documentation |
| `website/` | Separate static product website; not the desktop application |
| `.github/workflows/` | CI, Windows release builds and aggregate download snapshots |

## Project documentation

- [Production architecture](docs/production-architecture.md)
- [Google Drive setup](docs/google-drive-setup.md)
- [Windows acceptance checklist](docs/windows-qa-checklist.md)
- [Release checklist](docs/release-checklist.md)
- [Usage analytics](docs/usage-analytics.md)
- [Windows code signing](docs/code-signing.md)
- [Microsoft Store MSIX packaging](docs/microsoft-store.md)
- [Contributing](CONTRIBUTING.md)
- [Security reporting](SECURITY.md)

## License

A software licence has not yet been selected or published. Until a licence is added to this repository, no permission to reuse, modify or redistribute the source code should be assumed.


## Library scale benchmark

Run `npm run benchmark:library` for the disposable in-memory scale fixture. See [the benchmark notes](docs/v1-scale-benchmark.md).
