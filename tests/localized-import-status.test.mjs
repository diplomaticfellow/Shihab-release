import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("import and backup status messages are available in both interface languages", async () => {
  const app = await read("src/App.tsx");
  const preferences = await read("src/utils/preferences.ts");
  const keys = [
    "readingPdfDocument",
    "savingOriginalPdf",
    "preparingCompatibilityCopy",
    "preparingPdfPage",
    "compatibilityCopyReady",
    "importedPdfSummary",
    "pdfImportFailure",
    "partialPdfImportFailure",
    "noPdfImportFailure",
    "backupExportSuccess",
    "backupDownloaded",
    "backupExportCancelled",
    "backupExportFailure",
    "backupRestoreSuccess",
    "backupRestoreFailure",
    "backupRollbackWarning",
    "unknownError"
  ];
  for (const key of keys) {
    const count = (preferences.match(new RegExp("\\b" + key + ":", "g")) || []).length;
    assert.equal(count, 2, key + " must have both English and Arabic strings");
  }
  assert.ok(app.includes('t("unfiledCount")'));
  assert.ok(app.includes('t("backupRestoreFailure")'));
  assert.ok(app.includes('t("importedPdfSummary")'));
  assert.equal(app.includes("Unfiled ("), false);
});
