import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const websiteRoot = new URL("../website/", import.meta.url);
const readWebsiteFile = (name) => readFileSync(new URL(name, websiteRoot), "utf8");

test("the static product page resolves every local asset and page", () => {
  const home = readWebsiteFile("index.html");
  assert.match(home, /<html lang="en">/);
  assert.match(home, /Shihab/);
  const localPaths = [...home.matchAll(/(?:href|src)="\/([^"#?]*)"/g)]
    .map((match) => match[1] || "index.html");
  for (const path of localPaths) {
    assert.ok(existsSync(new URL(path, websiteRoot)), "missing local website path: " + path);
  }
  assert.doesNotMatch(home, /<script\b/i);
});

test("the public site includes social metadata, a branded 404 page and crawler instructions", () => {
  const home = readWebsiteFile("index.html");
  const notFound = readWebsiteFile("404.html");
  const robots = readWebsiteFile("robots.txt");
  assert.match(home, /property="og:title"/);
  assert.match(home, /name="twitter:card"/);
  assert.match(notFound, /Page not found/);
  assert.match(notFound, /noindex/);
  assert.match(robots, /User-agent: \*/);
  assert.ok(robots.includes("Allow: /"));
});

test("the privacy page describes current storage accurately", () => {
  const privacy = readWebsiteFile("privacy.html");
  assert.match(privacy, /Local library storage/);
  assert.match(privacy, /does not require an account/);
  assert.match(privacy, /drive\.file/);
  assert.match(privacy, /does not request Gmail permissions/);
  assert.match(privacy, /does not send usage telemetry/);
  assert.match(privacy, /GitHub issue tracker/);
});


test("Cloudflare Pages instructions target only the static website folder", () => {
  const deployment = readWebsiteFile("DEPLOYMENT.md");
  const readme = readWebsiteFile("README.md");
  assert.match(deployment, /Build command[\s\S]*\| `exit 0`/);
  assert.match(deployment, /Build output directory[\s\S]*\| `website`/);
  assert.match(deployment, /Root directory[\s\S]*repository root/);
  assert.match(deployment, /not deployed/i);
  assert.match(readme, /DEPLOYMENT\.md/);
});

test("the static site has no remote font or script dependency", () => {
  const css = readWebsiteFile("styles.css");
  const headers = readWebsiteFile("_headers");
  assert.doesNotMatch(css, /@import\s+url\(/i);
  assert.doesNotMatch(css, /https?:\/\//i);
  assert.match(headers, /script-src 'none'/);
  assert.match(headers, /frame-ancestors 'none'/);
  assert.match(headers, /style-src 'self'/);
});
