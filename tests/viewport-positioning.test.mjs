import test from "node:test";
import assert from "node:assert/strict";
import { positionPopupWithinViewport } from "../src/utils/viewportPositioning.ts";

test("positions a popup below its trigger when there is enough room", () => {
  const result = positionPopupWithinViewport(
    { top: 80, right: 220, bottom: 110 },
    { width: 210, height: 120 },
    { width: 800, height: 600 }
  );
  assert.equal(result.placement, "bottom");
  assert.equal(result.top, 118);
  assert.equal(result.left, 10);
});

test("flips a popup above its trigger when the bottom edge has less room", () => {
  const result = positionPopupWithinViewport(
    { top: 500, right: 780, bottom: 530 },
    { width: 220, height: 150 },
    { width: 800, height: 600 }
  );
  assert.equal(result.placement, "top");
  assert.equal(result.top, 342);
  assert.equal(result.left, 560);
});

test("clamps both axes in a compact or high-scaling viewport", () => {
  const result = positionPopupWithinViewport(
    { top: 460, right: 620, bottom: 490 },
    { width: 280, height: 220 },
    { width: 640, height: 480 }
  );
  assert.ok(result.left >= 8);
  assert.ok(result.top >= 8);
  assert.ok(result.left + 280 <= 632);
  assert.ok(result.top + 220 <= 472);
  assert.equal(result.placement, "top");
});

test("constrains oversized popups to the available viewport", () => {
  const result = positionPopupWithinViewport(
    { top: 0, right: 35, bottom: 20 },
    { width: 500, height: 700 },
    { width: 320, height: 240 }
  );
  assert.equal(result.maxWidth, 304);
  assert.equal(result.maxHeight, 224);
  assert.equal(result.height, 224);
  assert.equal(result.left, 8);
  assert.equal(result.top, 8);
});
