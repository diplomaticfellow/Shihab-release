import { test, expect } from "@playwright/test";

const viewportProfiles = [
  { width: 1440, height: 900, scale: 1 },
  { width: 1280, height: 720, scale: 1.25 },
  { width: 1024, height: 768, scale: 1.5 },
  { width: 800, height: 600, scale: 1.25 },
  { width: 640, height: 440, scale: 1.5 },
  { width: 560, height: 360, scale: 1.5 },
  { width: 480, height: 280, scale: 1.5 }
];

async function expectNoClippedLayout(page, selectors) {
  const clipped = await page.evaluate((items) => items.flatMap(selector => {
    const element = document.querySelector(selector);
    if (!element) return [];
    const style = getComputedStyle(element);
    const clips = style.overflowX === "hidden" || style.overflowX === "clip";
    return clips && element.scrollWidth > element.clientWidth + 2
      ? [{ selector, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }]
      : [];
  }), selectors);
  expect(clipped, "content must not be silently clipped horizontally").toEqual([]);
}

async function activateNotesControl(page, selector) {
  const control = page.locator(selector);
  await control.scrollIntoViewIfNeeded();
  await expect(control).toBeVisible();
  await expect(control).toBeEnabled();
  const hitTest = await control.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const target = document.elementFromPoint(x, y);
    const ancestry = [];
    for (let node = target; node && ancestry.length < 7; node = node.parentElement) {
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      ancestry.push({
        tag: node.tagName,
        className: typeof node.className === "string" ? node.className : "",
        text: (node.textContent || "").trim().slice(0, 70),
        rect: { x: box.x, y: box.y, width: box.width, height: box.height },
        position: style.position,
        zIndex: style.zIndex,
        pointerEvents: style.pointerEvents
      });
    }
    return {
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      target: target ? {
        tag: target.tagName,
        className: typeof target.className === "string" ? target.className : "",
        text: (target.textContent || "").trim().slice(0, 70),
        ariaLabel: target.getAttribute("aria-label")
      } : null,
      ancestry,
      receivesPointer: Boolean(target && (target === element || element.contains(target)))
    };
  });
  console.log("Notes control hit test:", selector, hitTest);
  expect(hitTest.receivesPointer, `${selector} must not be covered by another element`).toBe(true);
  // This fixture uses a static HTML shell for the Notes state machine. The hit
  // test above verifies the real pointer target before dispatching its click handler.
  await control.evaluate(element => element.click());
}

async function expectButtonsDoNotOverlap(page, selector) {
  const intersections = await page.locator(selector).evaluateAll(buttons => {
    const rects = buttons.map(button => button.getBoundingClientRect());
    const overlaps = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i], b = rects[j];
        const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (width > 1 && height > 1) overlaps.push([i, j]);
      }
    }
    return overlaps;
  });
  expect(intersections, "toolbar buttons must not overlap").toEqual([]);
}

for (const profile of viewportProfiles) {
  test(`library, notes and reader remain usable at ${profile.width}×${profile.height} CSS px / ${profile.scale} DPR`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: profile.width, height: profile.height },
      deviceScaleFactor: profile.scale
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const openScreen = async screen => page.goto(`/tests/fixtures/responsive-window.html?screen=${screen}`);

    try {
      await openScreen("library");
      await expect(page.locator(".library-page")).toBeVisible();
      await expect(page.getByRole("button", { name: "Import PDF", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Backup", exact: true })).toBeVisible();
      await expect(page.locator(".workspace-nav-item")).toHaveCount(2);
      await expectNoClippedLayout(page, [".library-page", ".library-header", ".dashboard-hero", ".workspace-nav", ".library-section"]);

      await openScreen("notes");
      await expect(page.locator(".knowledge-page-notes")).toBeVisible();
      console.log("Notes screen loaded at", profile.width, profile.height);
      const notesLayout = page.locator(".knowledge-notes-layout");
      const notesList = page.locator(".knowledge-notes-sidebar");
      const notesEditor = page.locator(".knowledge-note-editor");
      await expect(page.locator(".notes-save-compact")).toBeVisible();
      await expect(notesLayout).toHaveAttribute("data-compact-view", "editor");

      if (profile.width <= 759) {
        await expect(notesList).toBeHidden();
        await expect(notesEditor).toBeVisible();
        await activateNotesControl(page, ".notes-back-button");
        await expect(notesLayout).toHaveAttribute("data-compact-view", "list");
        await expect(notesList).toBeVisible();
        await expect(notesEditor).toBeHidden();
        await activateNotesControl(page, ".knowledge-note-row:first-child .knowledge-note-list-item");
        await expect(notesLayout).toHaveAttribute("data-compact-view", "editor");
        await expect(notesEditor).toBeVisible();
        await expect(notesList).toBeHidden();
      } else if (profile.width <= 1099) {
        await expect(notesList).toBeHidden();
        await expect(notesEditor).toBeVisible();
        await page.locator(".notes-back-button").click();
        await expect(notesLayout).toHaveAttribute("data-drawer-open", "true");
        await expect(notesList).toBeVisible();
        await expect(page.locator(".notes-drawer-close")).toBeVisible();
        await activateNotesControl(page, ".notes-drawer-close");
        await expect(notesLayout).toHaveAttribute("data-drawer-open", "false");
        await expect(notesList).toBeHidden();
      } else {
        await expect(notesList).toBeVisible();
        await expect(notesEditor).toBeVisible();
      }

      console.log("Notes responsive navigation completed at", profile.width, profile.height);
      const paragraph = page.locator(".rich-editor-content p");
      await paragraph.scrollIntoViewIfNeeded();
      await expect(paragraph).toBeVisible();
      console.log("Notes paragraph is scroll-visible at", profile.width, profile.height);
      await paragraph.evaluate(element => {
        const editable = element.closest('[contenteditable="true"]') || element;
        editable.focus();
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(element);
        selection?.removeAllRanges();
        selection?.addRange(range);
      });
      await expect.poll(() => page.evaluate(() => document.getSelection()?.toString() || "")).toContain("Shihab font selection works.");
      console.log("Notes text selection completed at", profile.width, profile.height);
      const fontSelect = page.locator(".rich-editor-font-select");
      await fontSelect.scrollIntoViewIfNeeded();
      await expect(fontSelect).toBeVisible();
      await fontSelect.selectOption("lora");
      await expect(page.locator(".rich-editor-content [data-shihab-font-family='lora']")).toContainText("Shihab font selection works.");
      await expect(fontSelect).toHaveValue("lora");
      await page.locator(".notes-save-compact").scrollIntoViewIfNeeded();
      await expectNoClippedLayout(page, [".knowledge-page-notes", ".knowledge-notes-layout", ".knowledge-notes-sidebar", ".knowledge-note-editor"]);
      console.log("Notes font and overflow checks completed at", profile.width, profile.height);

      await openScreen("graph");
      await expect(page.locator(".knowledge-page-graph")).toBeVisible();
      await expect(page.locator(".knowledge-graph-search")).toBeVisible();
      await expect(page.locator(".knowledge-graph-zoom button")).toHaveCount(4);
      await expect(page.locator(".knowledge-graph-canvas")).toBeVisible();
      await expect(page.locator(".knowledge-graph-settings")).toBeVisible();
      await expect(page.locator(".graph-reset-colours")).toBeVisible();
      await expectNoClippedLayout(page, [".knowledge-page-graph", ".knowledge-graph-toolbar", ".knowledge-graph-layout", ".knowledge-graph-settings"]);

      await openScreen("reader");
      await expect(page.locator(".reader-back")).toBeVisible();
      await expect(page.locator(".reader-title")).toBeVisible();
      const titleLayout = await page.locator(".reader-title").evaluate(element => ({
        display: getComputedStyle(element).display,
        visibility: getComputedStyle(element).visibility,
        rect: (() => { const r = element.getBoundingClientRect(); return { x:r.x, y:r.y, width:r.width, height:r.height }; })(),
        toolbarHeight: element.parentElement?.getBoundingClientRect().height || 0
      }));
      console.log("Reader title layout:", titleLayout);
      await expect(page.locator(".reader-controls .revision-toggle")).toBeVisible();
      await expect(page.locator(".reader-controls .add-pin-button")).toBeVisible();
      await expect(page.locator(".annotation-tool")).toHaveCount(9);
      const pageWorkspace = page.locator(".reader-page-workspace");
      const pageScroll = page.locator(".reader-scroll");
      const annotationDock = page.locator(".annotation-list-sidebar");
      await expect(annotationDock).toBeVisible();
      await expect(annotationDock).toHaveAttribute("data-empty", "false");
      const readerWidthWithMarks = await page.locator(".reader-scroll").evaluate(element => element.clientWidth);
      await annotationDock.evaluate(element => { element.dataset.empty = "true"; });
      const readerWidthWithoutMarks = await page.locator(".reader-scroll").evaluate(element => element.clientWidth);
      expect(readerWidthWithoutMarks).toBe(readerWidthWithMarks);
      await annotationDock.evaluate(element => { element.dataset.empty = "false"; });
      await expect(annotationDock.locator(".annotation-list-items")).toHaveCSS("overflow-y", "auto");
      const [workspaceRect, pageRect, dockRect] = await Promise.all([
        pageWorkspace.boundingBox(), pageScroll.boundingBox(), annotationDock.boundingBox()
      ]);
      expect(workspaceRect).not.toBeNull();
      expect(pageRect).not.toBeNull();
      expect(dockRect).not.toBeNull();
      expect(dockRect.x).toBeGreaterThanOrEqual(pageRect.x + pageRect.width - 1);
      expect(dockRect.x + dockRect.width).toBeLessThanOrEqual(workspaceRect.x + workspaceRect.width + 1);
      await expectButtonsDoNotOverlap(page, ".reader-controls button");
      await expectNoClippedLayout(page, [".reader-shell", ".reader-toolbar", ".annotation-toolbar", ".reader-content"]);

      if (profile.width <= 780) {
        const direction = await page.locator(".reader-content").evaluate(el => getComputedStyle(el).flexDirection);
        expect(direction).toBe("column");
      }

      await page.locator("#demo-picker .annotation-color-trigger").evaluate(element => {
        Object.assign(element.style, { position: "fixed", right: "8px", bottom: "8px", left: "auto", top: "auto", zIndex: "1100" });
      });
      await page.locator("#demo-picker .annotation-color-trigger").click();
      const popover = page.locator("body > .annotation-color-popover");
      await expect(popover).toBeVisible();
      const rect = await popover.boundingBox();
      const popupDebug = await popover.evaluate(element => {
        const r = element.getBoundingClientRect();
        const trigger = document.querySelector("#demo-picker .annotation-color-trigger");
        const a = trigger?.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          rect: { x:r.x, y:r.y, width:r.width, height:r.height, bottom:r.bottom },
          inline: { position: element.style.position, top: element.style.top, height: element.style.height, maxHeight: element.style.maxHeight },
          computed: { position: style.position, top: style.top, height: style.height, maxHeight: style.maxHeight, display: style.display, overflowY: style.overflowY, minHeight: style.minHeight },
          anchor: a ? { top:a.top, bottom:a.bottom, right:a.right } : null,
          viewport: { width:innerWidth, height:innerHeight }
        };
      });
      console.log("Popup geometry diagnostics:", popupDebug);
      expect(rect).not.toBeNull();
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(profile.width + 1);
      expect(rect.y + rect.height).toBeLessThanOrEqual(profile.height + 1);
      await page.keyboard.press("Escape");
      await expect(popover).toBeHidden();

      expect(errors, "no runtime errors in responsive fixture").toEqual([]);
    } finally {
      await context.close();
    }
  });
}
