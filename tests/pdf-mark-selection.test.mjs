import test from "node:test";
import assert from "node:assert/strict";
import { nextPDFMarkSelection } from "../src/utils/pdfMarkSelection.ts";

test("normal click replaces the current selection", () => {
  assert.deepEqual(nextPDFMarkSelection(["a", "b"], "c"), ["c"]);
});
test("Shift-click adds another annotation", () => {
  assert.deepEqual(nextPDFMarkSelection(["a"], "b", true), ["a", "b"]);
});
test("Shift-click toggles a selected annotation off", () => {
  assert.deepEqual(nextPDFMarkSelection(["a", "b"], "a", true), ["b"]);
});
test("dragging a selected group member preserves the group", () => {
  assert.deepEqual(nextPDFMarkSelection(["a", "b"], "b", false, true), ["a", "b"]);
});
test("clicking the page background clears all selection", () => {
  assert.deepEqual(nextPDFMarkSelection(["a", "b"], null), []);
});
