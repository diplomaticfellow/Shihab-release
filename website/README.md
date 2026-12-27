# Shihab public website

This directory contains Shihab's static product website. It is separate from the Tauri desktop application and is not a browser-based PDF reader. The website does not receive or store users' PDFs, annotations, pins, notes, or library data.

## Pages and assets

- \`index.html\` — product overview, tiled hero, illustrated workspace study, features, workflow, knowledge graph, privacy and release status.
- \`privacy.html\` — website and application privacy statement.
- \`404.html\` — branded not-found page.
- \`robots.txt\` — crawler policy.
- \`styles.css\` — responsive, editorial obsidian and neutral design system with restrained crimson accents.
- \`site.js\` — small English/Arabic language toggle; no analytics or network requests.
- \`assets/shihab-logo.png\` — existing Shihab app mark.
- \`assets/study-atmosphere.webp\` — dark scholarly book illustration used in the hero.
- \`_headers\` — static response security and cache headers.

## Public site

- URL: https://shihab-study.pages.dev
- Privacy page: https://shihab-study.pages.dev/privacy.html
- Host: Cloudflare Pages
- Repository source: \`diplomaticfellow/Shihab-release\`, \`main\` branch
- Output directory: \`website\`

The website is informational only. It does not provide a hosted application or user-library storage. The hero contains an illustrative workspace composition based on the documented feature set, not an application screenshot.

## Deployment

The site is plain HTML, CSS, JavaScript and static assets. It does not need a framework build or dependency installation. See [DEPLOYMENT.md](DEPLOYMENT.md) for the exact Cloudflare Pages settings and release checks.

Before announcing a public desktop release, review the website wording against the exact shipped application, confirm that the privacy page reflects the production Google Drive configuration, and test the homepage, privacy page, not-found page, mobile layout, language toggle and response headers.