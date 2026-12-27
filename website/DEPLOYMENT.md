# Cloudflare Pages deployment

The Shihab website is a static Cloudflare Pages project connected to this GitHub repository. The desktop application is not deployed to Pages.

## Production project

| Setting | Value |
| --- | --- |
| Cloudflare Pages project | \`shihab-study\` |
| Public hostname | https://shihab-study.pages.dev |
| Git repository | \`diplomaticfellow/Shihab-release\` |
| Production branch | \`main\` |
| Framework preset | None |
| Repository root directory | \`/\` |
| Build command | \`exit 0\` |
| Build output directory | \`website\` |
| Included build paths | \`website/*\` |
| Environment variables | None |

The website is plain HTML, CSS, JavaScript and static assets. No Vite build, npm install or framework runtime is needed. The published homepage is \`website/index.html\`.

Only changes under \`website/\` should trigger a website deployment. Changes to the desktop application, Rust backend or user library do not belong in the website output.

## Deployment steps

1. Commit website changes to \`main\`.
2. Cloudflare Pages detects the repository change and runs the configured static deployment.
3. Confirm the deployment's commit and the queued, initialize, clone, build and deploy stages.
4. Open https://shihab-study.pages.dev and check the hero, navigation, image assets and responsive layout.
5. Open https://shihab-study.pages.dev/privacy.html and verify the policy content.
6. Open an unknown path and confirm the branded 404 page appears.
7. Inspect response headers and confirm the rules in \`_headers\` are active.

## Release hygiene

- Keep website deployment independent from the Windows desktop build.
- Do not upload user PDFs, sample libraries, backups, credentials or build artifacts to the website.
- Keep the CTA pointed at GitHub Releases until a verified public installer is published. Do not present an unsigned test artifact as a public installer.
- Re-review \`privacy.html\` whenever application storage or website analytics changes.
- The language toggle is a small client-side text switch; it performs no network requests and records no preference.
