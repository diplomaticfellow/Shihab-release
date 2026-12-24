# Windows installer acceptance checklist

Run this checklist on a physical Windows 10/11 machine using the NSIS and MSI artifacts produced by the same GitHub Actions run. Record the Windows version, display scaling, installer format and application version. Do not use a development server for the release acceptance test.

## Installation and first launch

- [ ] Install the NSIS package and confirm the publisher/name/version shown by Windows are correct.
- [ ] Launch from the Start menu and confirm the application opens without a terminal or browser window.
- [ ] Confirm first launch shows the Shihab welcome/setup screen before any library view.
- [ ] Choose a new empty folder under the user's documents directory; confirm setup succeeds.
- [ ] Confirm completing setup shows the branded Shihab splash, then opens the library.
- [ ] Close and reopen the app; confirm it remembers that library folder.
- [ ] Repeat install/uninstall with MSI after NSIS testing.

## PDF reading and data persistence

- [ ] Import a short PDF with English text and one with Arabic text; confirm the original is stored unchanged and no rasterized `reading.pdf` is created during a normal import.
- [ ] Export each original PDF and verify that the original file remains unchanged and readable outside Shihab.
- [ ] Open a new original-first document and a legacy document with an existing compatibility copy. Confirm the reader tries the original first, reuses an existing compatibility copy only if needed, and preserves pins and annotations.
- [ ] Use a PDF fixture that the range-based reader cannot open but the compatibility rasterizer can; confirm fallback begins only after the read failure, reports page-by-page progress, leaves the original unchanged and persists the compatibility copy for later opens.
- [ ] Open a previously prepared 1,400-page PDF after a cold application launch. Record time from clicking Open to the first visible page; target is a few seconds, not a full-file transfer or preparation process.
- [ ] Navigate away and reopen the same document. Confirm it opens quickly again.
- [ ] Scroll through the long document and jump to a distant page. Confirm only nearby pages are mounted/rendered and page positions remain stable.
- [ ] Repeat with a browser development library and a Windows native library where applicable; confirm startup does not load every PDF Blob.
- [ ] Confirm the reader's minus/plus controls adjust PDF magnification, and mouse-wheel/touchpad/touchscreen vertical scrolling moves through pages without scaling the application.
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

## Backup, restore and offline use

- [ ] Export a full `.studybackup` archive.
- [ ] Import the backup into a new test library folder.
- [ ] Confirm original PDFs, pins, annotations, standalone notes and remapped wikilinks restore correctly. New backups should not contain duplicate rasterized reading copies.
- [ ] Export one standalone note as Markdown and inspect it in a text editor.
- [ ] Disconnect from the internet and relaunch. Confirm the app, PDF reader and imported local documents still work.
- [ ] Confirm PDF.js does not request CMaps, standard fonts, decoders or ICC profiles from a public CDN.

## Window and installer behaviour

- [ ] Test the default window size, minimum supported size, maximize/restore and resizing.
- [ ] Test Windows display scaling at 100%, 125% and 150% where available.
- [ ] Verify no controls overlap or disappear; specifically inspect Revision Guide, Add numbered pin, reader toolbar, pin editor and both autocomplete popups.
- [ ] Confirm NSIS upgrade over the previous version preserves the library folder.
- [ ] Confirm uninstall does not delete the user-selected library folder.
- [ ] Reinstall and confirm the app can reopen the existing library without data migration or loss.
- [ ] Confirm startup preferences and the Drive sign-in can persist across uninstall/reinstall; use Settings → Developer → Preview onboarding to replay first-run setup without deleting user data.

## Microsoft Store MSIX

- [ ] Run `npm run desktop:msix:store` on Windows using the built-in Shihab Study Partner Center identity.
- [ ] Inspect the generated `Package.appxmanifest`: Identity Name must be `DanialJeelani.ShihabStudy`, Publisher must be `CN=2E4691EB-5CAE-4E18-919E-1AB6C3333D44`, PublisherDisplayName must be `Danial Jeelani`, and package display name must be `Shihab Study`.
- [ ] Confirm the Store-submission package is unsigned locally and does not include or depend on the development PFX certificate.
- [ ] Install-test a development-signed MSIX on a clean Windows test machine; verify first launch, local library creation, PDF import, reading, annotations and uninstall behaviour.
- [ ] Upload the unsigned Store-submission MSIX to Partner Center and resolve package validation or certification issues before publication.

## Results

Record pass/fail, reproduction steps, screenshots and relevant application logs for every failure. Do not mark this release ready until all critical data-persistence, install/uninstall and autocomplete checks pass.
