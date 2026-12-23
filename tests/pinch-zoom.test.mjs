import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  getPinchDistance,
  getPinchMidpoint,
  getPinchZoom,
  MAX_READER_ZOOM,
  MIN_READER_ZOOM
} from "../src/utils/pinchZoom.ts";

test("pinch distance uses the two pointer coordinates", () => {
  assert.equal(getPinchDistance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
});

test("pinch midpoint follows the midpoint between both fingers", () => {
  assert.deepEqual(getPinchMidpoint({ x: 20, y: 40 }, { x: 80, y: 100 }), { x: 50, y: 70 });
});

test("pinch zoom scales proportionally to the distance between fingers", () => {
  assert.equal(getPinchZoom(1, 100, 150), 1.5);
  assert.equal(getPinchZoom(2, 120, 60), 1);
});

test("pinch zoom remains inside the reader zoom limits", () => {
  assert.equal(getPinchZoom(3, 100, 200), MAX_READER_ZOOM);
  assert.equal(getPinchZoom(1, 100, 10), MIN_READER_ZOOM);
});

test("invalid pinch measurements do not create a jump in zoom", () => {
  assert.equal(getPinchZoom(1.75, 0, 80), 1.75);
  assert.equal(getPinchZoom(1.75, 100, Number.NaN), 1.75);
});

test("the startup splash uses the real Shihab logo asset", async () => {
  const startup = await readFile(new URL("../src/StartupRouter.tsx", import.meta.url), "utf8");
  assert.match(startup, /<img src="\/favicon\/logo\.png" alt="" draggable=\{false\}\/?>/);
  assert.doesNotMatch(startup, /<span className="startup-brand-mark"[^>]*>\s*ش\s*<\/span>/);
});

test("Ctrl+wheel is consumed by the app and routed only to a PDF reader", async () => {
  const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
  assert.match(app, /if \(!event\.ctrlKey \|\| !event\.cancelable\) return;[\s\S]{0,260}event\.preventDefault\(\);[\s\S]{0,100}if \(!reader\) return;/);
  assert.match(app, /reader\.dispatchEvent\(new CustomEvent\("shihab:ctrl-wheel-zoom"/);
});

test("the PDF reader owns touch pointer input and cancels annotation gestures when pinching", async () => {
  const reader = await readFile(new URL("../src/components/PDFReader.tsx", import.meta.url), "utf8");
  assert.match(reader, /onPointerDownCapture=\{handleReaderPointerDownCapture\}/);
  assert.match(reader, /onPointerMoveCapture=\{handleReaderPointerMoveCapture\}/);
  assert.match(reader, /onPointerUpCapture=\{finishReaderPointer\}/);
  assert.match(reader, /shihab:cancel-pointer-interaction/);
});
