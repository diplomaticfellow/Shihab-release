export type AppLanguage = "en" | "ar";
export type TextDirection = "ltr" | "rtl";

const LANGUAGE_STORAGE_KEY = "shihab:interface-language:v1";

const messages = {
  en: {
    languageLabel: "Interface language",
    english: "English",
    arabic: "العربية",
    setupTagline: "Your study materials stay in a folder you control.",
    storageHeading: "CHOOSE YOUR STORAGE",
    setupTitle: "Set up your Shihab library",
    setupDescription: "Choose where Shihab should keep your PDFs, reading copies, annotations and notes.",
    localStorageTitle: "Local library",
    localStorageDescription: "Keep your library in a folder on this computer. No account or sign-in is required. Your files stay on this device.",
    chooseLocalFolder: "Choose library folder",
    preparingLibrary: "Preparing library…",
    driveStorageTitle: "Google Drive",
    driveStorageDescription: "Use one library across your computers with two-way sync and a local offline cache.",
    notAvailable: "Not available in this build",
    driveNotReady: "Google Drive sync is not active in this build. Nothing will be uploaded.",
    localPrivacy: "You can move or back up the folder like any other folder. Shihab does not upload local-library data.",
    dashboardTagline: "Your personal workspace for reading, annotation and connected knowledge.",
    uploadPdfs: "Upload PDFs",
    importing: "Importing…",
    exportBackup: "Export backup",
    working: "Working…",
    importBackup: "Import backup",
    library: "Library",
    knowledge: "Knowledge",
    toolSelect: "Select", toolHighlight: "Highlight", toolUnderline: "Underline", toolBracket: "Bracket",
    toolMustRevise: "Must revise", toolImportant: "Important", toolReadPassage: "Read passage", toolOptional: "Optional",
    toolStars: "Stars", toolMemorise: "Memorise", toolText: "Text", toolAreaMarker: "Area marker",
    readerBackToLibrary: "Back to library", page: "Page", zoomOut: "Zoom out", zoomIn: "Zoom in",
    exportAnnotatedPdf: "Download a flattened PDF with annotations, numbered markers and a pin-notes appendix. These are not clickable; the original notes remain in Shihab.",
    revisionGuide: "Revision guide", showHideRevisionGuide: "Show or hide revision guide",
    addNumberedPin: "Add numbered pin", clickPageToPlacePin: "Click page to place pin",
    outlineArea: "Outline a region for revision; this does not crop the PDF.",
    insertImage: "Insert image on the current page", image: "Image", readerShortcuts: "Shortcuts",
    showReaderShortcuts: "Show reader keyboard shortcuts",
    deleteAllPdfAnnotations: "Delete all PDF annotations in this document (keeps numbered note pins)",
    confirmDeleteAnnotations: "Delete all {count} PDF annotations from this document? Numbered note pins will be kept.",
    starPriority: "Star priority", textFormatting: "Text annotation formatting", textSize: "Text size",
    bold: "Bold", italic: "Italic", underline: "Underline", quoteStyle: "Quote style", quoteBlock: "Quote block",
    textAlignment: "Text alignment", left: "Left", center: "Center", right: "Right", textColour: "Text colour",
    setTextColour: "Set text colour to", chooseCustomTextColour: "Choose custom text colour",
    annotationColour: "Annotation colour", closeRevisionGuide: "Close revision guide",
    chooseMarkForPages: "Choose a mark to find its pages.",
    bookmarkExplanation: "A tick is the bookmark: highest priority, must-revise material.",
    noPagesWithMark: "No pages have this mark yet.", openingPdf: "Opening PDF…", writeYourNote: "Write your note…",
    paragraph: "Paragraph", heading1: "Heading 1", heading2: "Heading 2", heading3: "Heading 3",
    strikethrough: "Strikethrough", highlight: "Highlight", quote: "Quote", bulletedList: "Bulleted list",
    numberedList: "Numbered list", undo: "Undo", redo: "Redo", noteFormatting: "Note formatting",
    linkNumberedPin: "Link to a numbered pin", linkStandaloneNote: "Link to a standalone note",
    chooseExistingTag: "Choose an existing tag", existingMentions: "existing mentions",
    graphEmpty: "Add numbered notes, PDF text snippets, standalone notes or tags to build your knowledge graph.",
    searchGraph: "Search this graph…", clearGraphSearch: "Clear graph search", fitGraph: "Fit graph to view",
    resetNodeLayout: "Reset node layout",
    graphAccessible: "Interactive knowledge graph. Drag the background to pan, scroll to zoom, drag a node to reposition it, and click a node to open it.",
    graphHint: "Scroll to zoom · Drag background to pan · Drag nodes to arrange · Click to open",
    graphFilters: "Graph filters", nodes: "nodes", groupColours: "Group colours",
    individualTagColours: "Individual tag colours", noTagsToCustomise: "No tags to customise yet.",
    resetColours: "Reset colours", belongsToPdf: "Belongs to PDF", usesTag: "Uses tag",
    linksToNoteOrPin: "Links to note or pin", graphTypePdfs: "PDFs", graphTypePins: "Numbered pins",
    graphTypeText: "Text snippets", graphTypeNotes: "Standalone notes", graphTypeTags: "Tags"
  },
  ar: {
    languageLabel: "لغة الواجهة",
    english: "English",
    arabic: "العربية",
    setupTagline: "تبقى موادك الدراسية في مجلد تتحكم فيه.",
    storageHeading: "اختر مكان التخزين",
    setupTitle: "إعداد مكتبة شهاب",
    setupDescription: "اختر المكان الذي سيحفظ فيه شهاب ملفات PDF ونسخ القراءة والتعليقات والملاحظات.",
    localStorageTitle: "مكتبة محلية",
    localStorageDescription: "احفظ مكتبتك في مجلد على هذا الكمبيوتر. لا تحتاج إلى حساب أو تسجيل دخول، وتبقى ملفاتك على هذا الجهاز.",
    chooseLocalFolder: "اختيار مجلد المكتبة",
    preparingLibrary: "جارٍ تجهيز المكتبة…",
    driveStorageTitle: "Google Drive",
    driveStorageDescription: "استخدم مكتبة واحدة على أجهزتك مع مزامنة ثنائية الاتجاه ونسخة محلية للاستخدام دون اتصال.",
    notAvailable: "غير متاح في هذا الإصدار",
    driveNotReady: "مزامنة Google Drive غير مفعّلة في هذا الإصدار. لن يتم رفع أي ملفات.",
    localPrivacy: "يمكنك نقل المجلد أو نسخه احتياطيًا كأي مجلد عادي. لا يرفع شهاب بيانات المكتبة المحلية.",
    dashboardTagline: "مساحة عملك الشخصية للقراءة والتعليق وربط المعارف.",
    uploadPdfs: "إضافة ملفات PDF",
    importing: "جارٍ الاستيراد…",
    exportBackup: "تصدير نسخة احتياطية",
    working: "جارٍ العمل…",
    importBackup: "استيراد نسخة احتياطية",
    library: "المكتبة",
    knowledge: "المعارف",
    toolSelect: "تحديد", toolHighlight: "تمييز", toolUnderline: "تسطير", toolBracket: "قوس",
    toolMustRevise: "يجب مراجعته", toolImportant: "مهم", toolReadPassage: "قراءة المقطع", toolOptional: "اختياري",
    toolStars: "نجوم", toolMemorise: "حفظ", toolText: "نص", toolAreaMarker: "تحديد منطقة",
    readerBackToLibrary: "العودة إلى المكتبة", page: "صفحة", zoomOut: "تصغير", zoomIn: "تكبير",
    exportAnnotatedPdf: "تنزيل ملف PDF مسطّح يتضمن التعليقات والعلامات المرقمة وملحق ملاحظات العلامات. هذه العناصر غير قابلة للنقر، وتبقى الملاحظات الأصلية في شهاب.",
    revisionGuide: "دليل المراجعة", showHideRevisionGuide: "إظهار أو إخفاء دليل المراجعة",
    addNumberedPin: "إضافة علامة مرقمة", clickPageToPlacePin: "انقر على الصفحة لوضع العلامة",
    outlineArea: "حدّد منطقة للمراجعة؛ لا يؤدي ذلك إلى قص ملف PDF.",
    insertImage: "إدراج صورة في الصفحة الحالية", image: "صورة", readerShortcuts: "اختصارات",
    showReaderShortcuts: "إظهار اختصارات لوحة مفاتيح القارئ",
    deleteAllPdfAnnotations: "حذف جميع تعليقات PDF في هذا المستند مع الإبقاء على علامات الملاحظات المرقمة",
    confirmDeleteAnnotations: "هل تريد حذف تعليقات PDF البالغ عددها {count} من هذا المستند؟ ستبقى علامات الملاحظات المرقمة.",
    starPriority: "أولوية النجوم", textFormatting: "تنسيق التعليق النصي", textSize: "حجم النص",
    bold: "عريض", italic: "مائل", underline: "تسطير", quoteStyle: "نمط الاقتباس", quoteBlock: "كتلة اقتباس",
    textAlignment: "محاذاة النص", left: "يسار", center: "توسيط", right: "يمين", textColour: "لون النص",
    setTextColour: "تعيين لون النص إلى", chooseCustomTextColour: "اختيار لون مخصص للنص",
    annotationColour: "لون التعليق", closeRevisionGuide: "إغلاق دليل المراجعة",
    chooseMarkForPages: "اختر علامة للعثور على صفحاتها.",
    bookmarkExplanation: "علامة الصح هي إشارة مرجعية لأعلى درجات الأولوية وللمادة التي يجب مراجعتها.",
    noPagesWithMark: "لا توجد صفحات تحمل هذه العلامة بعد.", openingPdf: "جارٍ فتح ملف PDF…", writeYourNote: "اكتب ملاحظتك…",
    paragraph: "فقرة", heading1: "عنوان 1", heading2: "عنوان 2", heading3: "عنوان 3",
    strikethrough: "يتوسطه خط", highlight: "تمييز", quote: "اقتباس", bulletedList: "قائمة نقطية",
    numberedList: "قائمة مرقمة", undo: "تراجع", redo: "إعادة", noteFormatting: "تنسيق الملاحظة",
    linkNumberedPin: "ربط بعلامة مرقمة", linkStandaloneNote: "ربط بملاحظة مستقلة",
    chooseExistingTag: "اختر وسمًا موجودًا", existingMentions: "إشارات موجودة",
    graphEmpty: "أضف ملاحظات مرقمة أو مقتطفات من ملفات PDF أو ملاحظات مستقلة أو وسومًا لبناء شبكة معارفك.",
    searchGraph: "ابحث في هذه الشبكة…", clearGraphSearch: "مسح البحث في الشبكة", fitGraph: "ملاءمة الشبكة للعرض",
    resetNodeLayout: "إعادة ضبط ترتيب العقد",
    graphAccessible: "شبكة معارف تفاعلية. اسحب الخلفية للتحريك، ومرّر للتكبير، واسحب العقدة لتغيير موضعها، وانقر على العقدة لفتحها.",
    graphHint: "مرّر للتكبير · اسحب الخلفية للتحريك · اسحب العقد لترتيبها · انقر للفتح",
    graphFilters: "مرشحات الشبكة", nodes: "عقد", groupColours: "ألوان المجموعات",
    individualTagColours: "ألوان الوسوم الفردية", noTagsToCustomise: "لا توجد وسوم لتخصيصها بعد.",
    resetColours: "إعادة ضبط الألوان", belongsToPdf: "ينتمي إلى ملف PDF", usesTag: "يستخدم وسمًا",
    linksToNoteOrPin: "يرتبط بملاحظة أو علامة", graphTypePdfs: "ملفات PDF", graphTypePins: "علامات مرقمة",
    graphTypeText: "مقتطفات نصية", graphTypeNotes: "ملاحظات مستقلة", graphTypeTags: "وسوم"
  }
} as const;

export type TranslationKey = keyof typeof messages.en;

export function normalizeLanguage(value: unknown): AppLanguage {
  return value === "ar" ? "ar" : "en";
}

export function getTextDirection(language: AppLanguage): TextDirection {
  return language === "ar" ? "rtl" : "ltr";
}

export function translate(language: AppLanguage, key: TranslationKey): string {
  return messages[normalizeLanguage(language)][key] ?? messages.en[key];
}

export function loadPreferredLanguage(): AppLanguage {
  try {
    return normalizeLanguage(globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return "en";
  }
}

export function savePreferredLanguage(language: AppLanguage): void {
  try {
    globalThis.localStorage?.setItem(LANGUAGE_STORAGE_KEY, normalizeLanguage(language));
  } catch {
    // Language selection is a preference; a restricted storage context should
    // not prevent the application from launching.
  }
}
