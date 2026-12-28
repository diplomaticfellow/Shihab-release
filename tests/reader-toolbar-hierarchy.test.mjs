import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("reader keeps primary annotation tools visible and groups revision symbols", async () => {
  const reader = await read("src/components/PDFReader.tsx");
  assert.match(reader, /const PRIMARY_MARK_TOOLS = MARK_TOOLS\.filter/);
  assert.match(reader, /\["select", "highlight", "underline", "bracket", "text", "area"\]/);
  assert.match(reader, /\["tick", "memorise", "square", "arrow", "optional-arrow", "star"\]/);
  assert.match(reader, /className="annotation-study-marks"/);
  assert.match(reader, /className="reader-title" title=\{title\} dir="auto"/);
  assert.match(reader, /className="annotation-study-marks-menu"/);
  assert.match(reader, /dir="auto"><bdi>\{title\}<\/bdi>/);
  const preferences = await read("src/utils/preferences.ts");
  assert.match(preferences, /studyMarks: "Study marks"/);
  assert.match(preferences, /studyMarks: "علامات الدراسة"/);
});
