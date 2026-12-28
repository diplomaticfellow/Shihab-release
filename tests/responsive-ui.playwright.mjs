import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const baseUrl = "http://127.0.0.1:1420";
const server = spawn("npm", ["run", "dev"], {
  cwd: process.cwd(),
  stdio: "ignore",
  env: { ...process.env, CI: "1" }
});
let browser;
let pageForFailure;

async function waitForServer() {
  const deadline = Date.now() + 45_000;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch (error) {
      lastError = error;
    }
    await delay(300);
  }
  throw new Error("Vite did not become ready within 45 seconds: " + String(lastError || ""));
}

function makeOnePagePdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents 4 0 R >>",
    "<< /Length 0 >>\nstream\n\nendstream"
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += "xref\n0 5\n0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) {
    pdf += String(offset).padStart(10, "0") + " 00000 n \n";
  }
  pdf += `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

async function waitForWorkspace(page) {
  await page.locator(".workspace-nav").waitFor({ state: "visible", timeout: 15_000 });
  await page.locator(".workspace-nav-item").nth(1).waitFor({ state: "visible" });
}

async function measureKnowledgeLayout(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.locator(".workspace-nav-item").nth(1).click();
  const knowledgePage = page.locator(".knowledge-page");
  await knowledgePage.waitFor({ state: "visible" });
  await page.getByRole("tab", { name: /notes/i }).click();

  const snapshot = await page.evaluate(() => {
    const page = document.querySelector(".knowledge-page");
    const tabs = document.querySelector(".knowledge-tabs");
    const noteLayout = document.querySelector(".knowledge-notes-layout");
    const sidebar = document.querySelector(".knowledge-notes-sidebar");
    const noteEditor = document.querySelector(".knowledge-note-editor");
    const box = element => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
        width: rect.width, height: rect.height,
        scrollWidth: element.scrollWidth, clientWidth: element.clientWidth
      };
    };
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      document: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
      pageOverflowY: page ? getComputedStyle(page).overflowY : null,
      page: box(page),
      tabs: box(tabs),
      tabCount: tabs?.querySelectorAll('[role="tab"]').length || 0,
      noteLayout: box(noteLayout),
      noteLayoutDisplay: noteLayout ? getComputedStyle(noteLayout).display : null,
      sidebar: box(sidebar),
      noteEditor: box(noteEditor)
    };
  });

  assert.equal(snapshot.tabCount, 3, `all Knowledge tabs remain present at ${width}x${height}`);
  assert.equal(snapshot.pageOverflowY, "auto", "Knowledge page must own a vertical scroll surface");
  assert.ok(snapshot.page, "Knowledge page is rendered");
  assert.ok(snapshot.tabs, "Knowledge tabs are rendered");
  assert.ok(snapshot.noteLayout, "Notes layout is rendered");
  assert.ok(snapshot.sidebar && snapshot.noteEditor, "Both notes panels remain rendered");
  assert.ok(snapshot.page.left >= -1 && snapshot.page.right <= width + 1,
    `Knowledge page stays inside viewport at ${width}x${height}: ${JSON.stringify(snapshot.page)}`);
  assert.ok(snapshot.tabs.left >= -1 && snapshot.tabs.right <= width + 1,
    `Knowledge tabs stay inside viewport at ${width}x${height}: ${JSON.stringify(snapshot.tabs)}`);
  assert.ok(snapshot.noteLayout.scrollWidth <= snapshot.noteLayout.clientWidth + 1,
    `Notes layout has no horizontal content clipping at ${width}x${height}`);
  assert.ok(snapshot.sidebar.right <= width + 1 && snapshot.noteEditor.right <= width + 1,
    `Notes panels stay within viewport at ${width}x${height}`);
  assert.ok(snapshot.sidebar.width > 0 && snapshot.noteEditor.width > 0,
    "Both sidebar and editor retain usable width");

  await page.locator(".knowledge-back-button").click();
  await waitForWorkspace(page);
  return snapshot;
}

async function checkFontSelectorAndPersistence(page) {
  await page.locator(".workspace-nav-item").nth(1).click();
  await page.getByRole("tab", { name: /notes/i }).click();
  const createButton = page.locator(".knowledge-notes-sidebar-heading .primary-button");
  await createButton.scrollIntoViewIfNeeded();
  await createButton.click();

  const title = page.locator(".knowledge-note-title-input");
  await title.waitFor({ state: "visible" });
  await title.fill("Responsive font persistence check");

  const editor = page.locator(".knowledge-standalone-editor .ProseMirror");
  await editor.waitFor({ state: "visible" });
  const fontSelect = page.locator(".knowledge-standalone-editor .rich-editor-font-select");
  await fontSelect.waitFor({ state: "visible" });
  const selectedFont = await fontSelect.locator("option").nth(1).getAttribute("value");
  assert.ok(selectedFont, "A built-in font choice is available");
  await fontSelect.selectOption(selectedFont);
  await editor.fill("A font selection must remain usable in a compact window.");
  const formattedText = editor.locator("[data-shihab-font-family]");
  await formattedText.waitFor({ state: "visible" });
  assert.equal(await formattedText.getAttribute("data-shihab-font-family"), selectedFont,
    "The selected font is actually applied to editable note text");

  await page.locator(".knowledge-back-button").click();
  await waitForWorkspace(page);
  await page.locator(".workspace-nav-item").nth(1).click();
  await page.getByRole("tab", { name: /notes/i }).click();
  const savedNote = page.locator(".knowledge-note-list-item").filter({ hasText: "Responsive font persistence check" });
  await savedNote.waitFor({ state: "visible" });
  await savedNote.click();
  const reopenedFont = page.locator(".knowledge-standalone-editor .ProseMirror [data-shihab-font-family]");
  await reopenedFont.waitFor({ state: "visible" });
  assert.equal(await reopenedFont.getAttribute("data-shihab-font-family"), selectedFont,
    "Font formatting survives leaving and reopening the standalone note");
  assert.ok((await reopenedFont.innerText()).includes("A font selection must remain usable"),
    "The note text survives leaving and reopening the editor");
  await page.locator(".knowledge-back-button").click();
  await waitForWorkspace(page);
}

async function checkPdfColourPopover(page) {
  await page.locator(".library-header-file-actions input[type='file'][accept='application/pdf,.pdf']").setInputFiles({
    name: "Responsive fixture.pdf",
    mimeType: "application/pdf",
    buffer: makeOnePagePdf()
  });
  const card = page.locator(".document-card").filter({ hasText: "Responsive fixture.pdf" });
  await card.waitFor({ state: "visible", timeout: 15_000 });
  await card.click();
  const reader = page.locator(".reader-shell");
  await reader.waitFor({ state: "visible" });
  const picker = page.locator(".annotation-color-picker");
  await picker.waitFor({ state: "visible", timeout: 15_000 });
  await picker.locator("summary").click();
  const popover = page.locator(".annotation-color-popover");
  await page.waitForFunction(() => {
    const element = document.querySelector(".annotation-color-popover");
    return !!element && getComputedStyle(element).visibility === "visible";
  });
  const firstPosition = await popover.boundingBox();
  assert.ok(firstPosition, "Colour popover has a rendered box");
  assert.ok(firstPosition.x >= 0 && firstPosition.y >= 0, "Colour popover does not open outside top/left edges");
  assert.ok(firstPosition.x + firstPosition.width <= page.viewportSize().width + 1,
    "Colour popover fits horizontally");
  assert.ok(firstPosition.y + firstPosition.height <= page.viewportSize().height + 1,
    "Colour popover fits vertically");

  await page.setViewportSize({ width: 520, height: 360 });
  await page.waitForTimeout(100);
  const compactPosition = await popover.boundingBox();
  assert.ok(compactPosition, "Colour popover remains rendered after resizing the window");
  assert.ok(compactPosition.x >= 0 && compactPosition.y >= 0);
  assert.ok(compactPosition.x + compactPosition.width <= 521,
    "Colour popover repositions inside a compact viewport");
  assert.ok(compactPosition.y + compactPosition.height <= 361,
    "Colour popover remains vertically accessible after resizing");

  const hexInput = popover.locator('input[type="text"]');
  await hexInput.fill("#123456");
  await hexInput.press("Enter");
  await page.locator(".reader-back").click();
}

try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  pageForFailure = page;
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /enter workspace/i }).click();
  await waitForWorkspace(page);

  const viewports = [
    [520, 360],
    [560, 640],
    [720, 700],
    [1024, 768],
    [1366, 768],
    [1920, 1080]
  ];
  const measurements = [];
  for (const [width, height] of viewports) {
    measurements.push(await measureKnowledgeLayout(page, width, height));
  }

  await page.setViewportSize({ width: 520, height: 360 });
  await checkFontSelectorAndPersistence(page);

  await page.setViewportSize({ width: 1366, height: 768 });
  await checkPdfColourPopover(page);

  assert.deepEqual(pageErrors, [], "No uncaught browser errors occur during the responsive interaction tests");
  console.log(JSON.stringify({ status: "passed", viewports: measurements }, null, 2));
} catch (error) {
  await mkdir("test-results", { recursive: true });
  if (pageForFailure) {
    try { await pageForFailure.screenshot({ path: "test-results/responsive-ui-failure.png", fullPage: true }); }
    catch {}
  }
  throw error;
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
