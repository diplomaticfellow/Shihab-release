import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read=path=>readFile(new URL(path,import.meta.url),"utf8");
const [reader,editor,marks,css,polish,native,shortcuts,registry,options,pdfExport]=await Promise.all([
 read("../src/components/PDFReader.tsx"),read("../src/components/RichTextEditor.tsx"),read("../src/components/knowledgeMarks.ts"),
 read("../src/styles.css"),read("../src/styles-polish.css"),read("../src-tauri/src/lib.rs"),
 read("../src/utils/readerShortcuts.ts"),read("../src/utils/fontRegistry.ts"),read("../src/utils/fontOptions.ts"),read("../src/utils/pdfExport.ts")
]);
test("five shared annotation swatches remain, with spectrum and HEX picker",()=>{
 const palette = readFileSync(new URL("../src/utils/annotationPalette.ts", import.meta.url), "utf8");
 assert.match(reader,/import \{ ANNOTATION_COLORS \} from "\.\.\/utils\/annotationPalette"/);
 assert.match(reader,/const COLORS = ANNOTATION_COLORS/);
 for (const color of ["#7aa2f7", "#bb9af7", "#9ece6a", "#e0af68", "#f7768e"]) assert.ok(palette.includes(color));
 assert.match(reader,/COLORS\.map\(color => <button/);assert.match(reader,/<input type="color"/);assert.match(reader,/hexDraft/);
 assert.match(reader,/type: "text", page: pageNumber, color: activeColor, textColor: activeColor/);
});
test("night view filters only PDF canvas",()=>{
 assert.match(polish,/\.reader-shell\.night-view \.reader-canvas \{ filter: invert\(1\) hue-rotate\(180deg\); \}/);
 assert.doesNotMatch(polish,/night-view \.reader-annotation-layer/);assert.doesNotMatch(polish,/night-view \.reader-pin-layer/);
 assert.match(reader,/togglePdfNightView/);
});
test("revision guide has two halves and independently scrollable results",()=>{
 assert.match(reader,/revision-sidebar-upper/);assert.match(reader,/revision-sidebar-results/);
 assert.match(polish,/\.revision-sidebar-upper,\.revision-sidebar-results[\s\S]*?flex:1 1 50%/);
 assert.match(polish,/\.revision-sidebar-results \.revision-page-list[\s\S]*?overflow-y:auto/);
});
test("font registry supports built-ins and imported user fonts without touching PDF coordinates",()=>{
 assert.match(editor,/FontFamilyMark/);assert.match(editor,/TextColorMark/);assert.match(editor,/importCustomFontFile\(file\)/);
 assert.match(marks,/data-shihab-font-family/);assert.match(registry,/import_custom_font/);
 assert.match(native,/app_data_dir\(\)[\s\S]*?custom-fonts/);assert.match(native,/load_custom_fonts,[\s\S]*?import_custom_font/);
 for(const family of ["amiri","noto-naskh","noto-sans-arabic","lora"])assert.ok(options.includes(family));
 assert.match(css,/NotoNaskhArabic-Variable\.ttf/);assert.match(pdfExport,/resolveFontFamilyStack\(annotation\.fontFamily,hasArabic\)/);
 assert.match(reader,/x: Math\.min\(end\.x, \.72\), y: Math\.min\(end\.y, \.9\)/);
});
test("tags and wiki references inherit current text ink",()=>{
 assert.match(polish,/\.study-tag-token,\.knowledge-pin-reference,\.knowledge-note-reference,\.knowledge-pdf-reference\)[\s\S]*?color:inherit !important/);
 assert.match(polish,/reader-mark-text-visual \.rich-editor-content \{ color:inherit !important; \}/);
});
test("Ctrl+K stays reserved for library search",()=>assert.match(shortcuts,/"Ctrl\+K"/));
