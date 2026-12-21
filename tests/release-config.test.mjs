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
  assert.match(build, /shihab\.exe/);
  assert.match(release, /npm ci/);
  assert.match(release, /shihab\.exe/);
});
