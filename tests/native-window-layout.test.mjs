import test from "node:test";
import assert from "node:assert/strict";
import { calculateStartupWindowFit } from "../src/utils/windowLayoutMath.ts";

test("keeps the existing startup size on a larger logical work area", () => {
  const fit = calculateStartupWindowFit(
    { width: 1280, height: 820 },
    { x: 0, y: 0, width: 1920, height: 1040 },
    40
  );
  assert.deepEqual(
    { width: fit.width, height: fit.height, minWidth: fit.minWidth, minHeight: fit.minHeight, shouldResize: fit.shouldResize },
    { width: 1280, height: 820, minWidth: 480, minHeight: 280, shouldResize: false }
  );
});

test("shrinks and keeps the window inside a 150-percent scaled laptop work area", () => {
  // 1366×768 physical display at 150% scaling gives about 910×512 logical px.
  const fit = calculateStartupWindowFit(
    { width: 1280, height: 820 },
    { x: 0, y: 0, width: 910, height: 512 },
    40
  );
  assert.deepEqual(
    { width: fit.width, height: fit.height, minWidth: fit.minWidth, minHeight: fit.minHeight, shouldResize: fit.shouldResize },
    { width: 878, height: 440, minWidth: 480, minHeight: 280, shouldResize: true }
  );
});

test("adapts the minimum constraints when the work area is smaller than the normal minimum", () => {
  const fit = calculateStartupWindowFit(
    { width: 1280, height: 820 },
    { x: 0, y: 0, width: 500, height: 360 },
    40
  );
  assert.equal(fit.width, 468);
  assert.equal(fit.height, 288);
  assert.equal(fit.minWidth, 468);
  assert.equal(fit.minHeight, 280);
  assert.equal(fit.shouldResize, true);
});

test("never enlarges a deliberately smaller user window", () => {
  const fit = calculateStartupWindowFit(
    { width: 900, height: 600 },
    { x: 0, y: 0, width: 1920, height: 1040 },
    40
  );
  assert.equal(fit.width, 900);
  assert.equal(fit.height, 600);
  assert.equal(fit.shouldResize, false);
});

test("respects negative monitor origins when the caller centres the fitted outer frame", () => {
  const fit = calculateStartupWindowFit(
    { width: 1280, height: 820 },
    { x: -1920, y: 0, width: 1280, height: 720 },
    40
  );
  assert.equal(fit.width, 1248);
  assert.equal(fit.height, 648);
  assert.equal(fit.shouldResize, true);
});
