import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("standalone note drafts autosave and flush on native window close", async () => {
  const app = await read("src/App.tsx");
  assert.match(app, /window.setTimeout(() => saveStandaloneNoteRef.current(), 450)/);
  assert.match(app, /onEditFinished={() => saveStandaloneNoteRef.current()}/);
  assert.match(app, /onCloseRequested(async event => {[sS]*saveStandaloneNoteRef.current();[sS]*flushNativeLibraryWrites();[sS]*destroy()/);
});

test("Drive completion refreshes the notes file even outside the Library view", async () => {
  const app = await read("src/App.tsx");
  const listenerStart = app.indexOf('listen<NativeDriveSyncSummary>("shihab-drive-sync-completed"');
  const listenerEnd = app.indexOf('listen<NativeDriveSyncProgress>', listenerStart);
  const listener = app.slice(listenerStart, listenerEnd);
  assert.match(listener, /loadNativeNotes().then/);
  assert.ok(listener.indexOf("loadNativeNotes()") < listener.indexOf("if (!driveBusy"));
});
