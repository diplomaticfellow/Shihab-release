import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLibraryRevisionEntries,
  filterLibraryRevisionEntries
} from "../src/utils/revisionDashboard.ts";

const files = [{ id: "pdf-1", name: "Book A.pdf" }, { id: "pdf-2", name: "Book B.pdf" }];
const pins = {
  "pdf-1": [{ id: "pin-1", type: "pin", page: 3, number: 1, noteTitle: "Definition", noteContent: "", x: 0, y: 0, color: "#fff", createdAt: 1, updatedAt: 9 }]
};
const marks = {
  "pdf-1": [
    { id: "mark-1", page: 4, type: "symbol", symbol: "memorise", color: "#fff", createdAt: 1, updatedAt: 7 },
    { id: "mark-2", page: 8, type: "highlight", color: "#fff", createdAt: 2, updatedAt: 10 }
  ],
  "pdf-2": [{ id: "mark-3", page: 2, type: "symbol", symbol: "tick", color: "#fff", createdAt: 1, updatedAt: 8 }]
};

test("revision dashboard indexes symbolic marks and numbered pins but excludes ordinary highlights", () => {
  const entries = buildLibraryRevisionEntries(files, pins, marks);
  assert.deepEqual(entries.map(item => item.id), ["pin:pdf-1:pin-1", "mark:pdf-2:mark-3", "mark:pdf-1:mark-1"]);
  assert.equal(entries.length, 3);
});

test("revision filters separate pins and each revision mark type", () => {
  const entries = buildLibraryRevisionEntries(files, pins, marks);
  assert.equal(filterLibraryRevisionEntries(entries, "pins", "").length, 1);
  assert.equal(filterLibraryRevisionEntries(entries, "memorise", "").length, 1);
  assert.equal(filterLibraryRevisionEntries(entries, "tick", "").length, 1);
  assert.equal(filterLibraryRevisionEntries(entries, "square", "").length, 0);
});

test("revision query filters by PDF name and pin title", () => {
  const entries = buildLibraryRevisionEntries(files, pins, marks);
  assert.equal(filterLibraryRevisionEntries(entries, "all", "Book B").length, 1);
  assert.equal(filterLibraryRevisionEntries(entries, "pins", "Definition").length, 1);
});
