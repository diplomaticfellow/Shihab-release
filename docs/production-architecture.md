# Shihab production architecture

This document records the agreed first-release decisions. It is the source of truth for implementation planning; it does not imply that deferred features are already implemented.

## Product and platforms
- Product name: Shihab (شهاب).
- First release: Windows desktop application only.
- The public website and source repository are hosted separately. There is no browser-based application in the release scope.
- The existing Tauri desktop application remains the product runtime.

## Storage and identity
- Local library: no account and no sign-in. Documents and study data remain in a user-selected local folder.
- Google Drive library: Google sign-in and explicit Drive authorization are required. The user owns the Drive storage.
- Use the narrowest practical Google Drive permission. Prefer a dedicated, user-visible `Shihab Library` folder. Do not request broad access to the user's entire Drive without a demonstrated requirement.
- No Shihab-hosted PDF, annotation, pin-note or standalone-note storage.
- Do not create a central user-account database for local users.
- Do not add mandatory telemetry. Usage indicators are GitHub release asset download counts and the available GitHub repository traffic data. Downloads are not unique users.

## Privacy
- Do not transmit PDF content, filenames, notes, annotations, tags, extracted text or reading activity for analytics.
- Explain the difference between local storage and Google Drive authorization clearly during onboarding.
- Keep Google identity tokens and Drive permissions local to the authenticated Drive workflow; never expose credentials in logs.
- Provide a clear disconnect/revoke flow for Google Drive.

## Languages
- Initial interface languages: English and Arabic.
- Localization must cover all application-owned interface strings, including dialogs, tooltips, validation, errors, onboarding, settings and accessibility labels.
- Arabic requires correct RTL layout, direction-aware spacing, suitable fonts and mixed Arabic/Latin text handling.
- PDF content remains in its source language and is not translated by the interface localization system.

## PDF zoom
- The continuous PDF reader supports toolbar zoom and Ctrl+wheel zoom, including Ctrl+two-finger scrolling on a precision touchpad when Windows delivers it as a Ctrl-modified wheel event.
- Ordinary mouse-wheel and two-finger scrolling scroll the PDF normally. No dedicated touchpad pinch-to-zoom gesture is supported or promised.
- Native WebView2 page-scale pinch is disabled so supported PDF zoom input cannot scale the whole application window.
- Verify Ctrl+mouse-wheel, Ctrl+two-finger scrolling, ordinary scrolling and keyboard shortcuts on physical Windows hardware before release.

## Folder organisation
- PDF documents and standalone knowledge notes have separate folder trees.
- Folders may be nested. Each PDF or standalone note belongs to at most one folder; unassigned items remain in Unfiled.
- Moving an item changes only its folder assignment. It must not move or rewrite the underlying PDF, note content, annotations, pins or cross-reference IDs.
- Deleting a folder reassigns its direct contents and child folders to its parent (or Unfiled for a root folder). It never deletes the items inside it.
- Folder trees and assignments are stored with the user's selected library and included in portable backups. Older backups without folder data remain restorable.

## Website and repository hosting
- GitHub remains the source-code repository, issue tracker, CI system and release asset host.
- Cloudflare Pages (or Cloudflare's recommended static-assets deployment path) is the preferred public website host, connected to the GitHub repository.
- The website is static for the initial release. Avoid adding server-side features or paid services merely for analytics.
- Do not configure paid plans, automatic upgrades or billing-based fallbacks. Treat free-tier limits as operational constraints, not guarantees of unlimited service.

## Release safety
- Keep the existing Windows desktop branch and open draft PR unmerged until production foundations and Windows QA are complete.
- Preserve existing local library formats and storage keys during rebranding.
- The Shihab brand name must not cause an application-data migration or loss of existing user libraries.
- Generate the complete Windows icon set from the existing `public/favicon/logo.png` using Tauri's icon command as part of every desktop build.
- Verify the rendered icon in the installer, Start menu shortcut, taskbar and executable properties during physical Windows QA.
- Keep the existing Tauri application identifier stable during the Shihab rebrand so the app continues to find the user's existing per-user library-selection configuration.


## Automatic PDF preparation
- Every PDF added through file import, bundled sample import, or backup restoration must receive an image-based reading copy automatically.
- Preserve the original PDF byte-for-byte beside the prepared reading copy. Never replace the user's original with the image-based version.
- The reading copy is the PDF used by the reader and annotation export. The original is available for original-file export and complete backups.
- Do not expose a rasterization/rebuild choice to users. Rasterization is an internal import-time step with page-by-page progress; opening a library document must never trigger it.
- A newly imported document must not be added to the Library unless the prepared reading copy is successfully persisted. On failure, keep the source file untouched and clean up any incomplete native library record. Existing legacy documents without a reading copy must open their stored original directly rather than rasterizing during open.
- Existing libraries created by earlier versions are upgraded lazily the first time each document is opened. The native backend records a reading-copy version marker; browser-local records use a version field in IndexedDB.
- Keep rendering batches bounded and avoid loading all rendered pages into canvases simultaneously. Correctness and memory safety take priority over aggressive parallelism.
- Native import transfers PDF chunks through raw binary Tauri IPC requests to avoid serializing each byte as a JSON number. Keep chunk sizes bounded and validate the document ID, target file and write offset in Rust.


## Fast opening of prepared PDFs

- Normal reading must not read the entire PDF into JavaScript memory before the first page appears. Use PDF.js `PDFDataRangeTransport` with a seekable source; PDF.js requests the byte ranges it needs for document initialisation and page rendering.
- The Windows backend exposes the stored reading-copy length and reads requested offsets directly from the library file. The browser development build reads ranges using `Blob.slice()` from a single IndexedDB PDF record.
- Library startup must load document metadata separately from PDF content. Do not enumerate or materialise every stored PDF Blob merely to populate the Library.
- Virtualize the continuous reader. Keep only a bounded range of page components around the visible area; represent the rest of the document with spacers. Keep page proxies and canvases lazy.
- Operations that genuinely require all original bytes (backup/export and one-time migration) may read the complete PDF. The ordinary open-and-read path must not.
- Preserve the existing original PDF, reading-copy version marker, pin/annotation data, and current IndexedDB/native folder formats. Storage migrations must be additive and rollback-safe.
- Performance acceptance: on a representative machine, a previously prepared, local 1,400-page book should show its first page within a few seconds after a cold application launch. Record document size, storage backend, first-page time, and page-navigation/scroll behaviour. This is a target that must be verified on physical hardware, not a claimed benchmark.


## Google Drive implementation
- Optional two-way Google Drive synchronization is implemented in the Windows desktop branch. Local storage remains the default and requires no account.
- Google sign-in is requested only after the user chooses Drive. The app uses the installed-app OAuth flow with a loopback callback, state validation, PKCE and the narrow `drive.file` Drive permission. It also requests Google's standard `openid`, `email` and `profile` identity scopes to display the connected account; it requests no Gmail scopes.
- Refresh tokens are stored through the Windows credential backend; access tokens stay in memory. Shihab does not request Gmail scopes or read mailbox data.
- The sync engine stores immutable content objects and revision events in the user's own visible `Shihab Library` folder. It uses content hashes, resumable uploads, deletion tombstones and conflict preservation rather than silent last-write-wins.
- Local files remain the offline cache. Drive is not a Shihab-hosted storage service; the user owns the Drive account and storage.
- Publisher configuration and real-account acceptance tests remain required. Follow [google-drive-setup.md](google-drive-setup.md); do not claim multi-device production readiness until the two-installation test matrix passes.
