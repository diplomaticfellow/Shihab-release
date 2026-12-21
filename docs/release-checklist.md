# First-release checklist

This file describes work required to turn the current Windows-first local PDF study workspace into a distributable desktop application. It is not a roadmap for post-release research features.

## Decisions required

- [ ] Product name and whether "Study Lab" is retained as a working name.
- [ ] Visual identity: logo, app icon, colours, typography and website art direction.
- [ ] Licence and whether the source repository is intended to be open-source.
- [ ] Supported launch platforms: Windows only, or Windows first with macOS/Linux later.
- [ ] Installer distribution: GitHub Releases only or a dedicated domain/download site.
- [ ] Windows code-signing budget and whether unsigned installers are acceptable for the first beta.
- [ ] Whether to publish as a free application, paid application, or free initial release with no monetisation.

## Engineering and release

- [x] Tauri 2 desktop wrapper.
- [x] Native local library folder and file persistence.
- [x] Portable library backup/restore.
- [x] NSIS and MSI installer targets declared in Tauri configuration.
- [x] CI workflow now builds both Windows installer formats.
- [x] Tag-triggered GitHub release workflow creates a draft release with installers attached.
- [ ] Add a reproducible npm dependency lockfile.
- [ ] Finalize the product icon set and installer metadata after product naming is approved.
- [ ] First-run onboarding and the main Library dashboard refresh.
- [ ] Test install, upgrade, uninstall and reinstall on real Windows 10/11 machines.
- [ ] Test offline startup, WebView2, display scaling, PDF import, local persistence and backup restore on Windows.
- [ ] Website with product overview, screenshots, requirements, privacy/support details and downloads.
- [ ] Release notes and final licence decision.
- [x] Initial security reporting and contribution guidance.

## First-release scope

The first release remains local-first and focused on PDF reading, annotations, numbered pins, standalone notes, nested PDF and note folders, tags, cross-references, the knowledge graph and portable backup/restore.

OCR, spaced repetition, cloud synchronisation, accounts, analytics and expanded book/EPUB import workflows are outside this release.
