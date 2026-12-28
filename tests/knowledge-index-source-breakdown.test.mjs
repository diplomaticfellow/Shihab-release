import assert from "node:assert/strict";
import test from "node:test";
import { getTagSourceBreakdown } from "../src/utils/knowledge.ts";

test("tag source breakdown counts unique PDFs and notes rather than mentions", () => {
  const occurrences = [
    { tag: "Fiqh", fileId: "book-a", type: "pin" },
    { tag: "fiqh", fileId: "book-a", type: "text" },
    { tag: "fiqh", fileId: "book-b", type: "pin" },
    { tag: "FIQH", noteId: "note-a", fileId: "", type: "note" },
    { tag: "fiqh", noteId: "note-a", fileId: "", type: "note" },
    { tag: "aqeedah", fileId: "book-c", type: "pin" }
  ];
  assert.deepEqual(getTagSourceBreakdown(occurrences, "fiqh"), { pdfs: 2, notes: 1 });
  assert.deepEqual(getTagSourceBreakdown(occurrences, "aqeedah"), { pdfs: 1, notes: 0 });
});
