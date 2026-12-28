import assert from "node:assert/strict";
import test from "node:test";
import { dedupeLibraryPDFs } from "../src/utils/libraryOrdering.ts";

test("PDF library records are deduplicated by stable ID, never by filename", () => {
  const records = [
    { id: "canonical-a", name: "A.pdf", path: "one/A.pdf" },
    { id: "canonical-a", name: "A copy.pdf", path: "two/A.pdf" },
    { id: "canonical-b", name: "A.pdf", path: "three/A.pdf" }
  ];
  assert.deepEqual(dedupeLibraryPDFs(records), [records[0], records[2]]);
});
