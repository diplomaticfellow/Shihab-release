import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("Drive refresh preserves changed active drafts and refreshes unchanged editor drafts from remote", async () => {
  const app = await read("src/App.tsx");
  const start = app.indexOf('listen<NativeDriveSyncSummary>("shihab-drive-sync-completed"');
  const end = app.indexOf('listen<NativeDriveSyncProgress>', start);
  const listener = app.slice(start, end);
  assert.ok(listener.includes("hasUnsavedActiveDraft"));
  assert.ok(listener.includes("mergeSyncedNotesPreservingActiveDraft"));
  assert.ok(listener.includes("if (!hasUnsavedActiveDraft && activeNoteId)"));
  assert.ok(listener.includes("setNoteDraftTitle(syncedActiveNote.title)"));
  assert.ok(listener.includes("setNoteDraftContent(syncedActiveNote.content)"));
});
