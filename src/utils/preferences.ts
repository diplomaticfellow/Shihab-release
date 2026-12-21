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
    knowledge: "Knowledge"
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
    knowledge: "المعارف"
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
