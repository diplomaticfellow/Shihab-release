# Shihab public website

This directory is a plain static website. It is separate from the Tauri application; it does not host a browser-based PDF reader or receive Shihab library data.

## Pages
- `index.html`: product overview and feature summary.
- `privacy.html`: current local-library privacy statement.
- `404.html`: branded not-found page.
- `robots.txt`: basic crawler access policy.
- `styles.css`: responsive dark/crimson design.
- `assets/shihab-logo.png`: existing Shihab logo reused from the app.

## Cloudflare Pages deployment
Create a Pages project connected to this GitHub repository and configure the project root to `website`. This directory requires no framework build step; the published output is the directory itself. Use a preview deployment before assigning the public domain.

The GitHub Releases link is intentionally shown as the destination for future Windows downloads. Do not announce the application as released until installer QA and the release checklist are complete.

## Before publishing
- Connect and verify the intended domain.
- Review the privacy policy against the exact telemetry and hosting configuration used for the production release.
- Add a support contact only after a real address or support workflow is established.
- Replace any release-status wording when installers have passed physical Windows QA.
- Check the page on mobile and desktop, and confirm the security headers in `_headers`.
