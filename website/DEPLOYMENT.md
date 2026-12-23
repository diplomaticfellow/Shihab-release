# Cloudflare Pages deployment

**Current status: Pages project configured; initial deployment pending.** The website is configured as a static Cloudflare Pages project connected to `diplomaticfellow/Shihab-release`. Its production branch is temporarily `feature/windows-tauri-desktop`; the site is not considered live until a deployment succeeds and the public URL is tested.

## Exact Git integration settings

The Cloudflare Pages project `shihab` uses these settings:

| Setting | Value |
|---|---|
| Project name | `shihab` |
| Production branch for the initial preview | `feature/windows-tauri-desktop` |
| Framework preset | None |
| Root directory | Leave blank (repository root) |
| Build command | `exit 0` |
| Build output directory | `website` |
| Path filters | None (deploy commits on the production branch) |
| Environment variables | None |

The repository's website is plain HTML/CSS. The root `index.html` to publish is `website/index.html`. There is no Vite build for the desktop application and no Node dependency installation needed for the website. Do not run `wrangler deploy` from the repository root: that targets Workers and can accidentally bundle the desktop application and its PDFs. This project is Cloudflare Pages, not the Shihab desktop app's Worker.

**Branch warning:** setting `feature/windows-tauri-desktop` as the production branch means pushes to that branch update the public `pages.dev` site. This is a deliberate temporary route to publish the website before the draft application PR is merged. Once the website changes have been merged to `main`, change the production branch to `main`. Until then, do not merge PR #2 just to deploy the website.

When the first deployment succeeds, Cloudflare provides a project URL under `pages.dev`. Open it and test the homepage, privacy page, 404 page, logo, mobile layout and response headers.

Cloudflare's current static HTML guide documents `exit 0` for sites without a build step and requires the output directory to contain the published site. The Git integration automatically deploys commits to the production branch and provides preview deployments for other branches:
- [Static HTML deployment guide](https://developers.cloudflare.com/pages/framework-guides/deploy-anything/)
- [Git integration guide](https://developers.cloudflare.com/pages/get-started/git-integration/)
- [Build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)

## Domain and support contact

Do not buy a domain or enter a guessed support address as part of this setup. The initial `pages.dev` hostname is enough to test the site. Add a custom domain only after you have selected and registered one, then follow Cloudflare's domain verification and DNS prompts.

The selected support and feedback route is the project's [GitHub Issues page](https://github.com/diplomaticfellow/Shihab-release/issues). No support email address, phone number or physical address is published.

## Release hygiene

- Keep the download link pointed to GitHub Releases; do not upload an unverified installer manually to the website.
- Before describing Shihab as released, complete the Windows QA checklist and publish a verified GitHub Release.
- Re-check `privacy.html` whenever storage integrations or website analytics change. The public policy must describe what the shipped app really does, not the roadmap.
- The website is informational only. It must never receive PDFs, notes, annotations or library sync data.
