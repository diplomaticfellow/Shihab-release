import test from "node:test";
import assert from "node:assert/strict";
import { getTextDirection, normalizeLanguage, translate } from "../src/utils/preferences.ts";

test("only English and Arabic are accepted language preferences", () => {
  assert.equal(normalizeLanguage("en"), "en");
  assert.equal(normalizeLanguage("ar"), "ar");
  assert.equal(normalizeLanguage("fr"), "en");
  assert.equal(normalizeLanguage(null), "en");
});

test("Arabic uses RTL direction and English uses LTR direction", () => {
  assert.equal(getTextDirection("ar"), "rtl");
  assert.equal(getTextDirection("en"), "ltr");
});

test("first-run storage copy is available in both languages", () => {
  for (const key of ["setupTitle", "localStorageTitle", "driveStorageTitle", "driveNotReady", "chooseLocalFolder", "toolSelect", "addNumberedPin", "revisionGuide", "graphHint", "noteFormatting", "linkNumberedPin"]) {
    assert.ok(translate("en", key).length > 0, `English translation missing: ${key}`);
    assert.ok(translate("ar", key).length > 0, `Arabic translation missing: ${key}`);
  }
});
