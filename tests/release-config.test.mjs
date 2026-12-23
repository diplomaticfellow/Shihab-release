import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("npm package and lockfile share the Shihab identity", () => {
  const pkg = JSON.parse(read("package.json"));
  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(pkg.name, "shihab");
  assert.equal(lock.name, pkg.name);
  assert.equal(lock.packages[""].name, pkg.name);
  assert.match(pkg.scripts["icons:generate"], /tauri icon public\/favicon\/logo\.png/);
  assert.match(pkg.scripts["desktop:build"], /icons:generate/);
});

test("the native executable and Tauri entry point are branded Shihab", () => {
  const cargo = read("src-tauri/Cargo.toml");
  const main = read("src-tauri/src/main.rs");
  const config = JSON.parse(read("src-tauri/tauri.conf.json"));
  assert.match(cargo, /^name = "shihab"$/m);
  assert.match(cargo, /^name = "shihab_lib"$/m);
  assert.match(main, /shihab_lib::run\(\)/);
  assert.equal(config.productName, "Shihab");
  // Keep this ID stable to retain the existing per-user library preference.
  assert.equal(config.identifier, "com.studylab.desktop");
});

test("build and tag-release workflows use the committed lockfile and Shihab executable", () => {
  const build = read(".github/workflows/build.yml");
  const release = read(".github/workflows/release.yml");
  assert.match(build, /npm ci/);
  assert.match(build, /cargo generate-lockfile --manifest-path src-tauri\/Cargo\.toml/);
  assert.match(build, /cargo test --locked --manifest-path src-tauri\/Cargo\.toml/);
  assert.match(build, /shihab\.exe/);
  assert.match(release, /npm ci/);
  assert.match(release, /cargo test --locked --manifest-path src-tauri\/Cargo\.toml/);
  assert.match(release, /shihab\.exe/);
});

test("PDF zoom is scoped to the reader and dedicated pinch handlers are absent", () => {
  const app = read("src/App.tsx");
  const reader = read("src/components/PDFReader.tsx");
  const native = read("src-tauri/src/lib.rs");
  assert.match(app, /closest<HTMLElement>\("\.reader-scroll"\)/);
  assert.match(app, /blockApplicationZoomShortcuts/);
  assert.match(app, /zoomKeys = \["\+", "=", "-", "_", "0"\]/);
  assert.match(reader, /shihab:ctrl-wheel-zoom/);
  assert.match(native, /SetIsPinchZoomEnabled\(false\)/);
  assert.doesNotMatch(app + reader, /shihab:trackpad-pinch|isTouchPinching|handleTouchPointerDownCapture/);
});

test("folder management uses in-app dialogs rather than native prompt and confirm popups", () => {
  const app = read("src/App.tsx");
  const styles = read("src/styles.css");
  assert.match(app, /folder-action-dialog/);
  assert.match(app, /commitFolderDialog/);
  const folderHandlers = app.slice(app.indexOf("const createPdfFolder"), app.indexOf("const moveNoteToFolder"));
  assert.doesNotMatch(folderHandlers, /window\.(?:prompt|confirm)\(/);
  assert.match(styles, /\.folder-action-dialog/);
});

test("release workflows use Node 24 actions and the built-in GitHub CLI", () => {
  const build = read(".github/workflows/build.yml");
  const release = read(".github/workflows/release.yml");
  const snapshots = read(".github/workflows/release-download-snapshots.yml");
  for (const workflow of [build, release, snapshots]) {
    assert.match(workflow, /actions\/checkout@v7/);
    assert.doesNotMatch(workflow, /actions\/checkout@v[456]/);
    assert.doesNotMatch(workflow, /actions\/setup-node@v[456]/);
    assert.doesNotMatch(workflow, /actions\/upload-artifact@v[456]/);
  }
  assert.match(build, /actions\/setup-node@v7/);
  assert.match(build, /actions\/upload-artifact@v7/);
  assert.match(build, /actions\/download-artifact@v7/);
  assert.match(release, /"release", "create"/);
  assert.match(release, /"--verify-tag"/);
  assert.match(release, /"--draft"/);
  assert.match(release, /persist-credentials: false/);
  assert.doesNotMatch(release, /softprops\/action-gh-release/);
});

test("Windows PR CI commits its generated Cargo lockfile back to same-repository branches", () => {
  const build = read(".github/workflows/build.yml");
  assert.match(build, /branches: \\[main\\]/);
  assert.match(build, /name: Commit Rust dependency lockfile/);
  assert.match(build, /actions\/download-artifact@v7/);
  assert.match(build, /contents: write/);
  assert.match(build, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
  assert.match(build, /git push origin "HEAD:\$\{GITHUB_HEAD_REF\}"/);
});
