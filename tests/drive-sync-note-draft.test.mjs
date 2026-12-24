import assert from "node:assert/strict";
import { mergeSyncedNotesPreservingActiveDraft } from "../src/utils/standaloneNotes.ts";
import test from "node:test";

const note = (id, title, content) => ({ id, title, content, createdAt: 1, updatedAt: 1 });

test("Drive refresh keeps an unsaved active draft but takes other notes from the synced collection", () => {
  const previous = [note("active", "Old title", "persisted"), note("other", "Old other", "old")];
  const synced = [note("active", "Remote title", "remote edit"), note("other", "New other", "synced")];
  const merged = mergeSyncedNotesPreservingActiveDraft(synced, previous, "active", "Draft title", "unsaved text", 99);
  assert.deepEqual(merged, [
    note("active", "Draft title", "unsaved text"),
    note("other", "New other", "synced")
  ].map((item, index) => index === 0 ? { ...item, updatedAt: 99 } : item));
});

test("Drive refresh does not resurrect an unchanged note deleted remotely", () => {
  const previous = [note("active", "Title", "same"), note("other", "Other", "content")];
  const merged = mergeSyncedNotesPreservingActiveDraft([], previous, "active", "Title", "same", 99);
  assert.deepEqual(merged, []);
});

test("Drive refresh preserves a genuinely unsaved draft if its note was deleted remotely", () => {
  const previous = [note("active", "Title", "persisted")];
  const merged = mergeSyncedNotesPreservingActiveDraft([], previous, "active", "Title", "new unsaved text", 99);
  assert.deepEqual(merged, [{ ...previous[0], content: "new unsaved text", updatedAt: 99 }]);
});
