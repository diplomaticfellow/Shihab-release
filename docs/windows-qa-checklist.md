# Windows installer acceptance checklist

Run this checklist on a physical Windows 10/11 machine using the NSIS and MSI artifacts produced by the same GitHub Actions run. Record the Windows version, display scaling, installer format and application version. Do not use a development server for the release acceptance test.

## Installation and first launch

- [ ] Install the NSIS package and confirm the publisher/name/version shown by Windows are correct.
- [ ] Launch from the Start menu and confirm the application opens without a terminal or browser window.
- [ ] Confirm first launch shows the Shihab welcome/setup screen before any library view.
- [ ] Choose a new empty folder under the user's documents directory; confirm setup succeeds.
- [ ] On a profile where the onboarding-completed flag exists but the native library root is missing, confirm Shihab routes to the full onboarding screen (including the optional Google Drive section), not the separate legacy local-folder-only setup panel.
- [ ] Use a separate Windows user account or clean VM to test the genuine first-user experience; reinstalling under an existing Windows account must not be treated as a clean profile because WebView settings and Credential Manager tokens persist.
- [ ] Confirm completing setup shows the branded Shihab splash, then opens the library.
- [ ] Close and reopen the app; confirm it remembers that library folder.
- [ ] Repeat install/uninstall with MSI after NSIS testing.

## PDF reading and data persistence

- [ ] Import a short PDF with English text and one with Arabic text; confirm the original is stored unchanged and no rasterized `reading.pdf` is created during a normal import.
- [ ] Export each original PDF and verify that the original file remains unchanged and readable outside Shihab.
- [ ] From the Windows Library, export an original PDF through the native Save dialog to a different folder. Compare SHA-256 hashes of source and export; they must match exactly.
- [ ] Cancel the native PDF Save dialog and confirm Shihab reports cancellation rather than success. Try a read-only destination and confirm the failure is reported while the library original remains unchanged.
- [ ] Open a new original-first document and a legacy document with an existing compatibility copy. Confirm the reader tries the original first, reuses an existing compatibility copy only if needed, and preserves pins and annotations.
- [ ] Use a PDF fixture that the range-based reader cannot open but the compatibility rasterizer can; confirm fallback begins only after the read failure, reports page-by-page progress, leaves the original unchanged and persists the compatibility copy for later opens.
- [ ] Open a previously prepared 1,400-page PDF after a cold application launch. Record time from clicking Open to the first visible page; target is a few seconds, not a full-file transfer or preparation process.
- [ ] Navigate away and reopen the same document. Confirm it opens quickly again.
- [ ] Scroll through the long document and jump to a distant page. Confirm only nearby pages are mounted/rendered and page positions remain stable.
- [ ] Repeat with a browser development library and a Windows native library where applicable; confirm startup does not load every PDF Blob.
- [ ] Confirm the reader's minus/plus controls adjust PDF magnification, and mouse-wheel/touchpad/touchscreen vertical scrolling moves through pages without scaling the application. In the standalone Notes view, confirm the page itself can scroll vertically while the note list and editor retain their own scroll areas.
- [ ] Confirm Ctrl+wheel, touchscreen pinch and trackpad pinch do not zoom either the WebView or PDF; these gesture-zoom features are intentionally not supported.
- [ ] Add a highlight, underline, bracket, text annotation and at least two numbered pins.
- [ ] Save a formatted pin note; close the reader, reopen it and confirm the note persists.
- [ ] Add a linked pin reference by typing `@` in a numbered pin note. Search, select with keyboard and click the link.
- [ ] Add a standalone note, then type `@` and select the same pin from the library-wide suggestions.
- [ ] Add a PDF text annotation, type `@` and confirm the same picker works there.
- [ ] Type `#` in all three editors: numbered pin, standalone note and PDF text annotation. Confirm matching existing tags appear.
- [ ] Select an existing tag with the mouse and with arrow keys + Enter.
- [ ] Type a new tag not yet present and press Space; confirm the new tag is created.
- [ ] Click a saved tag and confirm Knowledge opens with correct backlinks.
- [ ] Close and reopen the application; confirm all notes, tags and PDF annotations persist.
- [ ] Type into a standalone note and close the app immediately without pressing Save. Reopen and confirm the latest text, title, tags and links survived.
- [ ] Rename a hashtag while its standalone note is still open with unsaved changes. Confirm the draft is preserved and the rename updates both note/pin titles and content.
- [ ] During a long backup restore, edit an existing standalone note. Confirm the edited text survives after the restore completes.

## Backup, restore and offline use

- [ ] Export a full `.studybackup` archive.
- [ ] Import the backup into a new test library folder.
- [ ] Confirm original PDFs, pins, annotations, standalone notes and remapped wikilinks restore correctly. New backups should not contain duplicate rasterized reading copies.
- [ ] Export one standalone note as Markdown and inspect it in a text editor.
- [ ] In a disposable test library with a backup available, corrupt one document's `study.json`. Confirm the rest of the library opens, the affected book remains visible with a warning, the damaged file is not overwritten, and the original PDF is still exportable.
- [ ] Repeat with `knowledge-notes.json`, `pdf-folders.json` and `note-folders.json`. Confirm each failure is isolated, other library data remains available, and Shihab does not replace the damaged file with an empty collection.
- [ ] Export and import a backup containing several large PDFs. Confirm the native chunked exporter completes without a JSON-array/RangeError failure, and the restored document and pin/note references remain valid.
- [ ] Disconnect from the internet and relaunch. Confirm the app, PDF reader and imported local documents still work.
- [ ] Confirm PDF.js does not request CMaps, standard fonts, decoders or ICC profiles from a public CDN.
- [ ] With the production CSP enabled, confirm local scripts, fonts, PDF.js workers, image annotations and Tauri IPC load without CSP violations. Confirm no remote script or `unsafe-eval` dependency is required.

## Window and installer behaviour

- [ ] Test the default window size, minimum supported size, maximize/restore and resizing.
- [ ] Test Windows display scaling at 100%, 125% and 150% where available.
- [ ] Verify no controls overlap or disappear; specifically inspect Revision Guide, Add numbered pin, reader toolbar, pin editor and both autocomplete popups.
- [ ] In Standalone Knowledge Notes, type at least 30 lines using Enter at 1280×720 and at 100%, 125% and 150% scaling. Confirm text scrolls inside the editor surface and the Save note row remains visible below the text without overlap.
- [ ] Confirm NSIS upgrade over the previous version preserves the library folder.
- [ ] Confirm uninstall does not delete the user-selected library folder.
- [ ] Reinstall and confirm the app can reopen the existing library without data migration or loss.
- [ ] Confirm startup preferences and the Drive sign-in can persist across uninstall/reinstall; use Settings → Developer preview → Reset setup and preview onboarding to replay first-run setup without deleting user data.

- [ ] Open the reader shortcut panel, change a tool shortcut, confirm the toolbar tooltip updates, confirm duplicate and reserved shortcuts are rejected, restart Shihab and verify the custom binding persists; restore defaults and confirm the original mappings return.
- [ ] Open global search with Ctrl+K from Library, Knowledge and the PDF reader. Confirm it does not intercept typing in an input or note editor, results are debounced, and results navigate to PDFs, folders, notes, pins, annotations and tags.
- [ ] Create a disposable library with at least 500 PDFs, 500 folders and 1,000 standalone notes. Record cold-start time, memory, search latency, scrolling and graph responsiveness. Confirm progressive Show more controls reveal additional items without arbitrary collection caps.
- [ ] Verify Favourites and Recently opened update correctly, survive application restart for the same library profile, and do not cause documents to open in the wrong folder.

## Responsive functionality matrix

Run these checks against the **installed Windows build**, not only the Vite development server. Record Windows version, monitor resolution, the actual resizable window's logical width and height, display scaling, and whether the window is maximized, restored, or snapped.

Test at these logical window sizes:

- 1440 × 900 and 1920 × 1080 (large desktop).
- 1280 × 720 and 1024 × 768 (typical laptop work areas).
- 800 × 600 and the configured 640 × 440 minimum window.
- Half-screen and narrow snapped layouts on a 1920 px or wider monitor.
- Maximize, restore, resize from every edge, and move between monitors with different scaling.

Repeat at Windows display scaling of 100%, 125%, 150%, and 200% where supported. A monitor's physical diagonal size is not the test dimension; record the logical area actually available to the app after scaling and taskbar space are accounted for.

At **every** size, verify:

- Library: Import PDF, Backup, Restore, Settings, Search, library/knowledge navigation, folder controls, sort/search controls, and every document-card action are visible or reachable by an intentional scrollbar. Header actions must not disappear behind the window edge.
- Knowledge: Tags & backlinks, Graph, Notes, search, language/settings controls, folder controls, note list, note editor toolbar, font selection, and Save remain reachable. The page, note list, and editor must each scroll only where intended; no clipped Save row.
- PDF reader: Back, page count, zoom, night view, export, undo/redo, backlinks, Revision Guide, Add numbered pin, every annotation tool, image insertion, shortcut help, formatting controls, and annotation colours remain reachable. At compact widths, the Revision Guide may move above the page; it must not be removed.
- Open the custom colour picker when its trigger is near the bottom, right, and left edges. Confirm the full picker stays on screen, updates after window resize/scroll, and can be closed with Escape.
- Change the standalone-note font while text is selected. Confirm the native select opens, the selected text receives the chosen font, then save, leave the note, reopen it, and verify the font persists.
- Check Arabic and English layouts, long filenames, long translated labels, large note titles, and graph settings. No overlapping hit targets, inaccessible menu entries, clipped dialogs, or hidden scrollbars when content overflows.
- Confirm no important action is made inaccessible merely to save space. Controls may wrap, move into a documented overflow menu, or scroll; they must remain operable and identifiable.

### Startup window fit

- On a logical work area larger than 1280 × 820, confirm Shihab opens at its normal startup size and remains centred.
- On a work area smaller than the configured startup window, confirm Shihab shrinks to fit with its title bar and taskbar clear of the window.
- Repeat at 100%, 125%, 150% and 200% Windows display scaling. Confirm the calculated size uses the current monitor's logical work area, not physical screen pixels.
- Move the window to a larger monitor after startup and confirm the user can manually resize it larger; startup fitting must not impose a permanent maximum size.
- Confirm startup fitting does not change a maximized/fullscreen window and failure to query monitor data does not prevent the application opening.

## PDF embedded-text search

Use the exact NSIS/MSI/MSIX artifact being considered for release:

- Import a PDF with selectable English text and a PDF with selectable Arabic text. Confirm their embedded text becomes searchable after local indexing.
- Search for known words from several pages and confirm results identify the correct document and page.
- Import a scan or image-only PDF. Confirm it remains readable and annotatable, but pages without an embedded text layer do not appear as full-text results.
- Use a mixed PDF containing both searchable text and image-only pages. Confirm pages with usable text are indexed independently of pages without it.
- Confirm a page with an unusable character map does not prevent the rest of the document from opening or the remaining pages from being indexed.
- Replace a PDF with a different source file and confirm its derived text index is rebuilt without modifying the source PDF, annotations or notes.

## Google Drive multi-device and privacy acceptance

- [ ] Use a throwaway Google account and two separate Windows installations. Confirm sign-in uses the loopback OAuth flow, PKCE and state validation, and that refresh-token storage is in Windows Credential Manager.
- [ ] In Drive-library mode, add a PDF, edit a pin, save a standalone note and change a folder. Confirm each durable local write queues automatic sync without pressing Sync now.
- [ ] In Local Storage mode with Drive backup explicitly enabled, repeat the same edits. Confirm automatic uploads and periodic/reconnect pulls work while the local library remains the active storage.
- [ ] Make edits offline, close and reopen Shihab, reconnect to the internet and confirm the pending changes upload automatically without losing local data.
- [ ] Make a local edit and close Shihab immediately. Confirm the final queued sync is attempted when online; if network/authentication is unavailable, local data remains intact and is retried next launch.
- [ ] While sync is active, continue reading a PDF and editing a note. Confirm local saving remains responsive and the live status indicator reports syncing, pending work or errors outside Settings.
- [ ] Place unrelated files (for example, a private PDF, `.env` and a sibling folder) beside the selected Shihab library root. Sync and verify that none appears in the Shihab Drive folder or its `_objects` / `_events` folders.
- [ ] On a disposable Windows library, create a directory junction or symbolic link under `documents` that points to a folder outside the library. Confirm Drive sync stops or skips that linked path and readable exports do not include its contents. Remove the junction after the test.
- [ ] Create different standalone notes on each device and sync both directions. Confirm both notes survive on both devices.
- [ ] Edit the same note on both devices before syncing. Confirm Shihab reports/preserves the conflict instead of silently discarding either version.
- [ ] Delete a note or PDF on one device, sync, and confirm the deletion propagates without deleting unrelated files.
- [ ] In a disposable library, delete the entire remote Shihab Library root, reconnect and sync. Confirm a newly created Drive root starts a new revision lineage, local PDFs and notes remain untouched, and current local files repopulate the new remote library without a stale-revision error.
- [ ] On a separate test, keep the same Drive root but remove only part of its revision history. Confirm Shihab stops safely with no local-file changes instead of silently treating incomplete history as a new library.
- [ ] Exercise resumable uploads with a deliberately interrupted connection. Confirm retry resumes from Google's acknowledged byte range and does not duplicate or corrupt files.
- [ ] Change the readable Books / Notes / Study Notes scope and confirm only the selected readable copies are mirrored.
- [ ] Disconnect Drive and confirm local files and annotations remain available offline.

## Microsoft Store MSIX

- [ ] Run `npm run desktop:msix:store` on Windows using the built-in Shihab Study Partner Center identity.
- [ ] Inspect the generated `Package.appxmanifest`: Identity Name must be `DanialJeelani.ShihabStudy`, Publisher must be `CN=2E4691EB-5CAE-4E18-919E-1AB6C3333D44`, PublisherDisplayName must be `Danial Jeelani`, and package display name must be `Shihab Study`.
- [ ] Confirm the Store-submission package is unsigned locally and does not include or depend on the development PFX certificate.
- [ ] Install-test a development-signed MSIX on a clean Windows test machine; verify first launch, local library creation, PDF import, reading, annotations and uninstall behaviour.
- [ ] Upload the unsigned Store-submission MSIX to Partner Center and resolve package validation or certification issues before publication.

## Results

Record pass/fail, reproduction steps, screenshots and relevant application logs for every failure. Do not mark this release ready until all critical data-persistence, install/uninstall and autocomplete checks pass.


## v1 stabilisation acceptance

### Automated CI coverage

- [x] Knowledge network exposes only Tags & backlinks, Graph view and Notes; the Revision dashboard route and its navigation are removed.
- [x] Global search launcher is at the top of Library and opens the shared search modal; Ctrl+K is ignored while an editable control has focus.
- [x] Regression tests cover synchronous active-note draft refs, remote-note merging without changing the active editor, tab/list overflow rules and the centered quick-access section.
- [x] A deterministic in-memory scale benchmark runs in CI through `npm run benchmark:library`; it reports indexing, backlinks, graph build/layout, search, sort, graph counts, fixture size and process memory deltas.

### Required physical Windows / WebView2 checks (not replaced by CI)

- [ ] During a real Google Drive sync, continuously type and paste into both the standalone-note title and body for at least two minutes. Confirm the editor never closes, the caret never jumps, no characters disappear, and the final text survives app restart and a second sync.
- [ ] Repeat the typing test while switching rapidly between Notes, Tags & backlinks, Graph view and Library. Confirm the last draft is saved before leaving the editor.
- [ ] Resize and snap the Windows window at desktop, half-screen and narrow widths. Confirm the three-tab strip has no scrollbar or width shift, card/folder lists are not trapped in nested scroll areas, and Recently Opened/Favorites remain centered.
- [ ] Open Graph colour settings and expand tag-colour controls. Confirm the Knowledge page owns the vertical scroll and no nested scrollbar traps the graph/settings.
- [ ] Confirm the top Library search field opens the same modal as Ctrl+K, and that Ctrl+K does not fire while typing in any input or rich-text note editor.
- [ ] Run the benchmark script on an 8 GB Windows machine and record WebView2 working set, DOM node count, Graph FPS, tab-switch time, Ctrl+K latency, note keystroke latency during sync, native store size and actual Drive sync duration/payload.
- [ ] Repeat with a real Google Drive account on two devices, including offline edits, simultaneous changes, reconnect, conflict preservation and remote deletion.

The Node benchmark is an in-memory algorithm/serialization benchmark, not a Windows UI or real Drive capacity ceiling. Keep these physical acceptance items open until measured on the target environment.
