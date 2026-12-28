import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("local storage is the only primary action in initial library setup", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  const start = app.indexOf('className="library-setup-storage-grid"');
  const end = app.indexOf('className="library-setup-privacy"', start);
  const setup = app.slice(start, end);
  assert.match(setup, /createOrOpenLibrary\(\)[\s\S]*?className="primary-button"/);
  assert.match(setup, /startGoogleDriveSetup\(\)[\s\S]*?className="library-storage-secondary-button"/);
  assert.equal((setup.match(/className="primary-button"/g) || []).length, 1);
});
