# Shihab public website

This directory is a plain static website. It is separate from the Tauri application; it does not host a browser-based PDF reader or receive Shihab library data.

## Pages and assets
- `index.html`: product overview and feature summary.
- `privacy.html`: privacy statement for the local-first release candidate, including optional Google Drive storage.
- `404.html`: branded not-found page.
- `robots.txt`: basic crawler access policy.
- `styles.css`: responsive dark/crimson design.
- `assets/shihab-logo.png`: existing Shihab logo reused from the app.
- `_headers`: static response security headers.

## Deployment
The website is static HTML and requires no framework, dependency installation or build step.

Follow [DEPLOYMENT.md](DEPLOYMENT.md) for the exact Cloudflare Pages Git integration settings. The current site source is in this directory, so configure the repository root as the build root and publish `website` as the output directory.

The website has **not** been deployed yet. A Cloudflare account owner must connect the GitHub repository and authorize the deployment. Do not share Cloudflare passwords, API tokens or recovery codes in chat.

The GitHub Releases link is intentionally shown as the destination for future Windows downloads. Do not announce the application as released until installer QA and the release checklist are complete.

## Before public launch
- Deploy the current branch to a `pages.dev` preview and inspect every page on desktop and mobile.
- Review the privacy policy against the actual production configuration, including the state of Google Drive sync.
- Connect a custom domain only after its ownership and DNS are verified.
- Add a support contact only after a real address or support workflow is established.
- Change the production branch to `main` after the website changes have been merged there.
- Replace any release-status wording when installers have passed physical Windows QA.
- Confirm that the security headers in `_headers` are active in the deployed response.
