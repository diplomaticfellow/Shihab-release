import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("native library writes notify the automatic Drive scheduler only after persistence", async () => {
  const bridge = await read("src/utils/nativeLibrary.ts");
  assert.match(bridge, /notifyLocalLibraryChanged\(\);/);
  assert.match(bridge, /save_document_study_data[\s\S]*?\.then\(\(\) => notifyLocalLibraryChanged\(\)\)/);
  assert.match(bridge, /save_library_notes[\s\S]*?\.then\(\(\) => notifyLocalLibraryChanged\(\)\)/);
  assert.match(bridge, /invoke<void>\("save_library_folder_state", \{ kind, state \}\)/);
  assert.match(bridge, /folderSnapshots\.set\(kind, snapshot\)/);
  assert.match(bridge, /if \(changed\) notifyLocalLibraryChanged\(\)/);
  assert.match(bridge, /finish_library_document_upload[\s\S]*?notifyLocalLibraryChanged\(\)/);
});

test("Drive sync is debounced after local writes and retried on reconnect or foreground", async () => {
  const app = await read("src/App.tsx");
  assert.match(app, /LOCAL_LIBRARY_CHANGED_EVENT/);
  assert.match(app, /queueAutomaticDriveSync\(1600\)/);
  assert.match(app, /window\.addEventListener\("online"/);
  assert.match(app, /window\.setInterval\([\s\S]*?120000/);
  assert.match(app, /await flushNativeLibraryWrites\(\);[\s\S]*?await syncNativeGoogleDrive\(\)/);
  assert.match(app, /retryDelayMs = 30000/);
  assert.match(app, /Changes are saved locally and waiting to sync with Google Drive/);
});

test("reading and editing views no longer pause Drive sync solely because a document or note is open", async () => {
  const app = await read("src/App.tsx");
  const start = app.indexOf("// Keep background Drive sync out of the way");
  const end = app.indexOf("// All three-dot menus share", start);
  assert.ok(start >= 0 && end > start);
  const pauseEffect = app.slice(start, end);
  assert.doesNotMatch(pauseEffect, /mode !== "library"/);
  assert.doesNotMatch(pauseEffect, /Boolean\(selectedSource\)/);
  assert.doesNotMatch(pauseEffect, /Boolean\(selectedNoteId\)/);
  assert.doesNotMatch(pauseEffect, /settingsOpen/);
});
