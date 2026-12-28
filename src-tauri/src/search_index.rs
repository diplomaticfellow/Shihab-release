use image::DynamicImage;
use pdfium_render::prelude::*;
use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{Mutex, OnceLock},
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager};
use unicode_normalization::UnicodeNormalization;

static PDFIUM_INSTANCE: OnceLock<Result<Pdfium, String>> = OnceLock::new();

struct IndexWorkerQueue {
    active_root: Option<PathBuf>,
    pending: Vec<(AppHandle, PathBuf)>,
}

static INDEX_WORKER_QUEUE: Mutex<IndexWorkerQueue> = Mutex::new(IndexWorkerQueue {
    active_root: None,
    pending: Vec::new(),
});

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeIndexEntry {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub text: String,
    pub file_id: Option<String>,
    pub page: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfIndexStatus {
    pub status: String,
    pub total_pages: u32,
    pub indexed_pages: u32,
    pub needs_ocr_pages: u32,
    pub completed_pages: u32,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexedSearchResult {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub file_id: Option<String>,
    pub page: Option<u32>,
    pub snippet: String,
}

fn db_path(app: &AppHandle, root: &Path) -> Result<PathBuf, String> {
    let app_data = app.path().app_data_dir().map_err(|error| error.to_string())?;
    let directory = app_data.join("search-index");
    fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    // A local search database is derived state and deliberately does not live in
    // the library folder or the Google Drive sync tree.
    let digest = Sha256::digest(root.to_string_lossy().as_bytes());
    let name = digest.iter().map(|byte| format!("{byte:02x}")).collect::<String>();
    Ok(directory.join(format!("{name}.sqlite3")))
}

fn open_db(app: &AppHandle, root: &Path) -> Result<Connection, String> {
    let connection = Connection::open(db_path(app, root).map_err(|e| e.to_string())?)
        .map_err(|error| format!("Could not open the local search index: {error}"))?;
    connection.busy_timeout(Duration::from_secs(5)).map_err(|e| e.to_string())?;
    connection.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA synchronous=NORMAL;
         PRAGMA foreign_keys=ON;
         CREATE TABLE IF NOT EXISTS search_entries (
             id INTEGER PRIMARY KEY,
             kind TEXT NOT NULL,
             source_id TEXT NOT NULL,
             file_id TEXT,
             page INTEGER,
             title TEXT NOT NULL,
             original_text TEXT NOT NULL,
             normalized_title TEXT NOT NULL,
             normalized_text TEXT NOT NULL,
             updated_at INTEGER NOT NULL,
             UNIQUE(kind, source_id)
         );
         CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
             normalized_title,
             normalized_text,
             content='search_entries',
             content_rowid='id',
             tokenize='unicode61 remove_diacritics 0'
         );
         CREATE TRIGGER IF NOT EXISTS search_entries_ai AFTER INSERT ON search_entries BEGIN
             INSERT INTO search_fts(rowid, normalized_title, normalized_text)
             VALUES (new.id, new.normalized_title, new.normalized_text);
         END;
         CREATE TRIGGER IF NOT EXISTS search_entries_ad AFTER DELETE ON search_entries BEGIN
             INSERT INTO search_fts(search_fts, rowid, normalized_title, normalized_text)
             VALUES ('delete', old.id, old.normalized_title, old.normalized_text);
         END;
         CREATE TRIGGER IF NOT EXISTS search_entries_au AFTER UPDATE ON search_entries BEGIN
             INSERT INTO search_fts(search_fts, rowid, normalized_title, normalized_text)
             VALUES ('delete', old.id, old.normalized_title, old.normalized_text);
             INSERT INTO search_fts(rowid, normalized_title, normalized_text)
             VALUES (new.id, new.normalized_title, new.normalized_text);
         END;
         CREATE TABLE IF NOT EXISTS pdf_pages (
             document_id TEXT NOT NULL,
             page INTEGER NOT NULL,
             status TEXT NOT NULL,
             extraction_method TEXT NOT NULL,
             original_text TEXT NOT NULL,
             reason TEXT,
             updated_at INTEGER NOT NULL,
             PRIMARY KEY(document_id, page)
         );
         CREATE TABLE IF NOT EXISTS ocr_jobs (
             document_id TEXT PRIMARY KEY,
             status TEXT NOT NULL,
             source_size INTEGER NOT NULL,
             source_modified_ns INTEGER NOT NULL,
             total_pages INTEGER NOT NULL DEFAULT 0,
             next_page INTEGER NOT NULL DEFAULT 0,
             completed_pages INTEGER NOT NULL DEFAULT 0,
             error TEXT,
             updated_at INTEGER NOT NULL
         );"
    ).map_err(|error| format!("Could not initialise the local FTS5 index: {error}"))?;

    let version: i32 = connection.query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if version < 1 {
        connection.execute("INSERT INTO search_fts(search_fts) VALUES ('rebuild')", [])
            .map_err(|error| format!("Could not initialise the full-text index: {error}"))?;
        connection.pragma_update(None, "user_version", 1).map_err(|e| e.to_string())?;
    }
    Ok(connection)
}

fn now_seconds() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs() as i64
}

pub fn normalize_arabic_search_text(input: &str) -> String {
    let mut output = String::with_capacity(input.len());
    for character in input.nfkc().flat_map(|value| value.to_lowercase()) {
        let mapped = match character {
            '\u{0610}'..='\u{061A}' | '\u{064B}'..='\u{065F}' | '\u{0670}' | '\u{06D6}'..='\u{06ED}' | '\u{08D3}'..='\u{08FF}' | '\u{0640}' => continue,
            '\u{0622}' | '\u{0623}' | '\u{0625}' | '\u{0671}' => 'ا',
            '\u{0649}' | '\u{06CC}' | '\u{0626}' => 'ي',
            '\u{0629}' => 'ه',
            '\u{06A9}' => 'ك',
            '\u{0660}'..='\u{0669}' => char::from_u32('0' as u32 + (character as u32 - '\u{0660}' as u32)).unwrap_or(character),
            '\u{06F0}'..='\u{06F9}' => char::from_u32('0' as u32 + (character as u32 - '\u{06F0}' as u32)).unwrap_or(character),
            other => other,
        };
        if mapped.is_alphanumeric() || mapped.is_whitespace() {
            output.push(mapped);
        } else {
            output.push(' ');
        }
    }
    output.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn strip_markup(input: &str) -> String {
    let mut output = String::with_capacity(input.len());
    let mut inside_tag = false;
    for character in input.chars() {
        match character {
            '<' => inside_tag = true,
            '>' => inside_tag = false,
            _ if !inside_tag => output.push(character),
            _ => {}
        }
    }
    output.replace("&nbsp;", " ")
        .replace("&#160;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .split_whitespace().collect::<Vec<_>>().join(" ")
}

fn upsert_entry(
    tx: &Transaction<'_>,
    kind: &str,
    source_id: &str,
    file_id: Option<&str>,
    page: Option<u32>,
    title: &str,
    original_text: &str,
) -> Result<(), String> {
    let visible_text = strip_markup(original_text);
    tx.execute(
        "INSERT INTO search_entries(kind, source_id, file_id, page, title, original_text,
                                   normalized_title, normalized_text, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(kind, source_id) DO UPDATE SET
             file_id=excluded.file_id, page=excluded.page, title=excluded.title,
             original_text=excluded.original_text, normalized_title=excluded.normalized_title,
             normalized_text=excluded.normalized_text, updated_at=excluded.updated_at",
        params![
            kind, source_id, file_id, page, title, original_text,
            normalize_arabic_search_text(title),
            normalize_arabic_search_text(&visible_text),
            now_seconds()
        ],
    ).map_err(|error| format!("Could not update the search index: {error}"))?;
    Ok(())
}

fn record_page(
    app: &AppHandle,
    root: &Path,
    document_id: &str,
    page: u32,
    title: &str,
    text: &str,
    status: &str,
    method: &str,
    reason: Option<&str>,
) -> Result<(), String> {
    let mut connection = open_db(app, root)?;
    let tx = connection.transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "INSERT INTO pdf_pages(document_id,page,status,extraction_method,original_text,reason,updated_at)
         VALUES(?1,?2,?3,?4,?5,?6,?7)
         ON CONFLICT(document_id,page) DO UPDATE SET
           status=excluded.status, extraction_method=excluded.extraction_method,
           original_text=excluded.original_text, reason=excluded.reason, updated_at=excluded.updated_at",
        params![document_id, page, status, method, text, reason, now_seconds()],
    ).map_err(|e| e.to_string())?;
    let entry_id = format!("page:{document_id}:{page}");
    if status != "indexed" || text.trim().is_empty() {
        tx.execute("DELETE FROM search_entries WHERE kind='page' AND source_id=?1", [&entry_id])
            .map_err(|e| e.to_string())?;
    } else {
        upsert_entry(&tx, "page", &entry_id, Some(document_id), Some(page), title, text)?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    let _ = app.emit("shihab-pdf-index-updated", (document_id, page, status));
    Ok(())
}

fn pdfium_for_app(app: &AppHandle) -> Result<&'static Pdfium, String> {
    match PDFIUM_INSTANCE.get_or_init(|| {
        let mut directories = Vec::new();
        if let Ok(resources) = app.path().resource_dir() {
            // Windows resource_dir() is the directory containing the executable.
            // Tauri preserves the "resources/native" source path inside that directory.
            directories.push(resources.join("resources").join("native").join("pdfium"));
            directories.push(resources.join("resources").join("native"));
            directories.push(resources.join("native").join("pdfium"));
            directories.push(resources.join("native"));
        }
        if let Ok(executable) = std::env::current_exe() {
            if let Some(parent) = executable.parent() {
                directories.push(parent.join("resources").join("native").join("pdfium"));
                directories.push(parent.to_path_buf());
            }
        }
        for directory in directories {
            let library = Pdfium::pdfium_platform_library_name_at_path(&directory);
            if let Ok(bindings) = Pdfium::bind_to_library(library) {
                return Ok(Pdfium::new(bindings));
            }
        }
        Pdfium::bind_to_system_library()
            .map(Pdfium::new)
            .map_err(|error| format!("PDFium is not available. Install or package the Shihab PDF engine. {error:?}"))
    }) {
        Ok(pdfium) => Ok(pdfium),
        Err(error) => Err(error.clone()),
    }
}

fn locate_tesseract(app: &AppHandle) -> Option<(PathBuf, PathBuf)> {
    let mut roots = Vec::new();
    if let Ok(resources) = app.path().resource_dir() {
        // Match Tauri's preserved resources/native bundle path on Windows,
        // while retaining the alternate flat layout for development builds.
        roots.push(resources.join("resources").join("native").join("tesseract"));
        roots.push(resources.join("resources").join("native"));
        roots.push(resources.join("native").join("tesseract"));
        roots.push(resources.join("native"));
    }
    if let Ok(executable) = std::env::current_exe() {
        if let Some(parent) = executable.parent() {
            roots.push(parent.join("resources").join("native").join("tesseract"));
            roots.push(parent.join("resources").join("native"));
        }
    }
    if let Some(path) = std::env::var_os("SHIHAB_TESSERACT_PATH") {
        let executable = PathBuf::from(path);
        if let Some(parent) = executable.parent() {
            roots.push(parent.to_path_buf());
        }
    }
    for root in roots {
        let candidates = [
            root.join("tesseract.exe"),
            root.join("bin").join("tesseract.exe"),
            root.join("tesseract"),
        ];
        let tessdata_candidates = [root.join("tessdata"), root.join("share").join("tessdata")];
        for executable in candidates {
            for tessdata in &tessdata_candidates {
                if executable.is_file() && tessdata.join("ara.traineddata").is_file() {
                    return Some((executable, tessdata.clone()));
                }
            }
        }
    }
    if let Some(path) = std::env::var_os("SHIHAB_TESSDATA_DIR") {
        let tessdata = PathBuf::from(path);
        if tessdata.join("ara.traineddata").is_file() {
            #[cfg(windows)]
            let command = PathBuf::from("tesseract.exe");
            #[cfg(not(windows))]
            let command = PathBuf::from("tesseract");
            return Some((command, tessdata));
        }
    }
    #[cfg(windows)]
    let command = PathBuf::from("tesseract.exe");
    #[cfg(not(windows))]
    let command = PathBuf::from("tesseract");
    if Command::new(&command).arg("--version").stdout(Stdio::null()).stderr(Stdio::null()).status().is_ok() {
        // PATH-based Tesseract can use its normal TESSDATA_PREFIX configuration.
        if let Some(path) = std::env::var_os("TESSDATA_PREFIX") {
            let tessdata = PathBuf::from(path);
            if tessdata.join("ara.traineddata").is_file() {
                return Some((command, tessdata));
            }
        }
    }
    None
}

fn job_is_cancelled(app: &AppHandle, root: &Path, document_id: &str) -> bool {
    open_db(app, root).ok().and_then(|connection| {
        connection.query_row(
            "SELECT status FROM ocr_jobs WHERE document_id=?1",
            [document_id],
            |row| row.get::<_, String>(0),
        ).ok()
    }).is_some_and(|status| status == "cancelled")
}

fn run_tesseract(
    app: &AppHandle,
    root: &Path,
    document_id: &str,
    image_path: &Path,
    output_base: &Path,
) -> Result<Option<String>, String> {
    let Some((executable, tessdata)) = locate_tesseract(app) else {
        return Ok(None);
    };
    let language = if tessdata.join("eng.traineddata").is_file() { "ara+eng" } else { "ara" };
    let stderr_path = output_base.with_extension("stderr.log");
    let stderr_file = fs::File::create(&stderr_path)
        .map_err(|error| format!("Could not create the OCR diagnostic log: {error}"))?;
    let mut child: Child = Command::new(executable)
        .arg(image_path)
        .arg(output_base)
        .arg("-l").arg(language)
        .arg("--oem").arg("1")
        .arg("--psm").arg("3")
        .arg("--tessdata-dir").arg(&tessdata)
        .env("OMP_THREAD_LIMIT", "1")
        .env("OMP_NUM_THREADS", "1")
        .stdout(Stdio::null())
        .stderr(Stdio::from(stderr_file))
        .spawn()
        .map_err(|error| format!("Could not start local Tesseract OCR: {error}"))?;

    loop {
        if job_is_cancelled(app, root, document_id) {
            let _ = child.kill();
            let _ = child.wait();
            return Ok(None);
        }
        match child.try_wait().map_err(|error| error.to_string())? {
            Some(status) if status.success() => break,
            Some(status) => {
                let diagnostic = fs::read_to_string(&stderr_path).unwrap_or_default();
                let detail = diagnostic.split_whitespace().take(60).collect::<Vec<_>>().join(" ");
                let exit_code = status.code().map(|code| code.to_string()).unwrap_or_else(|| "unknown".into());
                return Err(if detail.is_empty() {
                    format!("Tesseract exited with code {exit_code} and did not recognise this page.")
                } else {
                    format!("Tesseract exited with code {exit_code}: {detail}")
                });
            }
            None => thread::sleep(Duration::from_millis(150)),
        }
    }
    let output = output_base.with_extension("txt");
    let text = fs::read_to_string(output).map_err(|error| format!("Tesseract did not produce text: {error}"))?;
    Ok(Some(text))
}

fn has_visible_page_ink(image: &DynamicImage) -> bool {
    let rgba = image.to_rgba8();
    let total = (rgba.width() as usize).saturating_mul(rgba.height() as usize);
    if total == 0 {
        return false;
    }
    // Ignore fully transparent canvas pixels. Some PDFium builds render page
    // surfaces with transparency, which must not be mistaken for a black scan.
    let dark_pixels = rgba.pixels().filter(|pixel| {
        let [red, green, blue, alpha] = pixel.0;
        let luminance = (red as u32 * 299 + green as u32 * 587 + blue as u32 * 114) / 1000;
        alpha > 16 && luminance < 220
    }).count();
    // A tiny amount of scan noise or a black page border should not turn an
    // otherwise blank page into a full OCR job.
    dark_pixels.saturating_mul(1000) / total > 2
}

fn arabic_letter(character: char) -> bool {
    matches!(character as u32,
        0x0600..=0x06FF | 0x0750..=0x077F | 0x08A0..=0x08FF |
        0xFB50..=0xFDFF | 0xFE70..=0xFEFF)
}

fn extraction_failure(text: &str, unicode_map_errors: usize) -> Option<&'static str> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Some("empty-text-layer");
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if unicode_map_errors >= 3 || (unicode_map_errors > 0 && unicode_map_errors * 100 >= chars.len().max(1)) {
        return Some("broken-or-missing-to-unicode-cmap");
    }
    if chars.iter().any(|character| *character == '\u{FFFD}') {
        return Some("unicode-replacement-character");
    }
    let private_use = chars.iter().filter(|character| matches!(**character as u32,
        0xE000..=0xF8FF | 0xF0000..=0xFFFFD | 0x100000..=0x10FFFD)).count();
    if private_use > 0 {
        return Some("private-use-glyph-mapping");
    }
    let controls = chars.iter().filter(|character| character.is_control() && !character.is_whitespace()).count();
    if controls > 0 {
        return Some("unexpected-control-characters");
    }
    let arabic_count = chars.iter().filter(|character| arabic_letter(**character)).count();
    let letter_count = chars.iter().filter(|character| character.is_alphabetic()).count();
    let word_count = trimmed.split_whitespace().filter(|word| word.chars().any(arabic_letter)).count();
    if arabic_count >= 24 && word_count <= 1 {
        return Some("suspicious-arabic-word-density");
    }
    if letter_count >= 80 && arabic_count > 0 && arabic_count * 100 < letter_count {
        return Some("suspicious-arabic-character-density");
    }
    if chars.len() < 6 {
        return Some("very-short-text-layer");
    }
    None
}

fn update_job_page(
    app: &AppHandle,
    root: &Path,
    document_id: &str,
    page: u32,
    total_pages: u32,
) -> Result<(), String> {
    let connection = open_db(app, root)?;
    connection.execute(
        "UPDATE ocr_jobs SET next_page=?2, completed_pages=?2, total_pages=?3, updated_at=?4
         WHERE document_id=?1",
        params![document_id, page as i64, total_pages as i64, now_seconds()],
    ).map_err(|e| e.to_string())?;
    Ok(())
}

fn mark_interrupted_ocr_pages_for_retry(connection: &Connection, document_id: &str) -> Result<usize, String> {
    connection.execute(
        "UPDATE pdf_pages
         SET status='needs_ocr', reason='ocr-worker-failed', updated_at=?2
         WHERE document_id=?1 AND status='ocr_in_progress'",
        params![document_id, now_seconds()],
    ).map_err(|error| format!("Could not reset interrupted OCR pages: {error}"))
}

fn set_job_state(
    app: &AppHandle,
    root: &Path,
    document_id: &str,
    status: &str,
    error: Option<&str>,
    total_pages: Option<u32>,
) -> Result<(), String> {
    let connection = open_db(app, root)?;
    connection.execute(
        "UPDATE ocr_jobs SET status=?2, error=?3, total_pages=COALESCE(?4,total_pages), updated_at=?5
         WHERE document_id=?1 AND (?2 != 'running' OR status != 'cancelled')",
        params![document_id, status, error, total_pages.map(|value| value as i64), now_seconds()],
    ).map_err(|e| e.to_string())?;
    Ok(())
}

fn run_one_job(app: &AppHandle, root: &Path, document_id: &str) -> Result<(), String> {
    if job_is_cancelled(app, root, document_id) {
        return Ok(());
    }
    let pdf_path = root.join("documents").join(document_id).join("original.pdf");
    if !pdf_path.is_file() {
        return Err("The original PDF is missing from this library.".into());
    }
    let pdfium = pdfium_for_app(app)?;
    let document = pdfium.load_pdf_from_file(&pdf_path, None)
        .map_err(|error| format!("PDFium could not open this PDF: {error:?}"))?;
    let total_pages = document.pages().len() as u32;
    {
        let connection = open_db(app, root)?;
        connection.execute(
            "UPDATE ocr_jobs SET total_pages=?2, status='running', error=NULL, updated_at=?3 WHERE document_id=?1",
            params![document_id, total_pages, now_seconds()],
        ).map_err(|e| e.to_string())?;
    }

    let title = root.join("documents").join(document_id).join("document.json");
    let title = fs::read_to_string(title).ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|value| value.get("name").and_then(|name| name.as_str()).map(str::to_owned))
        .unwrap_or_else(|| document_id.to_string());

    for (index, page) in document.pages().iter().enumerate() {
        if job_is_cancelled(app, root, document_id) {
            return Ok(());
        }
        let page_number = index as u32 + 1;
        let already_indexed = {
            let connection = open_db(app, root)?;
            connection.query_row(
                "SELECT status FROM pdf_pages WHERE document_id=?1 AND page=?2",
                params![document_id, page_number],
                |row| row.get::<_, String>(0),
            ).optional().map_err(|e| e.to_string())?
                .is_some_and(|status| status == "indexed")
        };
        if already_indexed {
            update_job_page(app, root, document_id, page_number, total_pages)?;
            continue;
        }

        let (extracted, unicode_map_errors) = match page.text() {
            Ok(text_page) => {
                let errors = text_page.chars().iter()
                    .filter(|character| character.has_unicode_map_error().unwrap_or(false)).count();
                (text_page.all(), errors)
            }
            Err(_) => (String::new(), 1),
        };
        if let Some(reason) = extraction_failure(&extracted, unicode_map_errors) {
            if reason != "empty-text-layer" && locate_tesseract(app).is_none() {
                record_page(app, root, document_id, page_number, &title, &extracted,
                    "needs_ocr", "pdfium", Some("tesseract-ara-not-installed"))?;
                update_job_page(app, root, document_id, page_number, total_pages)?;
                continue;
            }

            record_page(app, root, document_id, page_number, &title, &extracted,
                "ocr_in_progress", "pdfium", Some(reason))?;

            let temp = tempfile::tempdir().map_err(|error| error.to_string())?;
            let image_path = temp.path().join("page.png");
            let output_base = temp.path().join("recognized");
            let rendered = page.render_with_config(
                &PdfRenderConfig::new().set_target_width(1800).set_maximum_height(2400)
            ).map_err(|error| format!("Could not rasterize page {page_number} for OCR: {error:?}"))?;
            let bitmap = rendered.as_image()
                .map_err(|error| format!("Could not create page bitmap: {error:?}"))?;

            // An empty text layer can simply be a blank separator page. Render a
            // bounded single-page preview, detect ink, and avoid feeding blank
            // pages to OCR or leaving them in Needs OCR.
            if reason == "empty-text-layer" && !has_visible_page_ink(&bitmap) {
                record_page(app, root, document_id, page_number, &title, "",
                    "indexed", "pdfium-empty", Some("blank-page-no-text-layer"))?;
                drop(bitmap);
                drop(temp);
                update_job_page(app, root, document_id, page_number, total_pages)?;
                continue;
            }
            if locate_tesseract(app).is_none() {
                record_page(app, root, document_id, page_number, &title, &extracted,
                    "needs_ocr", "pdfium", Some("tesseract-ara-not-installed"))?;
                drop(bitmap);
                drop(temp);
                update_job_page(app, root, document_id, page_number, total_pages)?;
                continue;
            }
            bitmap.save(&image_path)
                .map_err(|error| format!("Could not write temporary OCR image: {error}"))?;
            drop(bitmap);

            match run_tesseract(app, root, document_id, &image_path, &output_base)? {
                Some(ocr_text) if !ocr_text.trim().is_empty() => {
                    record_page(app, root, document_id, page_number, &title, &ocr_text,
                        "indexed", "tesseract-ara", None)?;
                }
                Some(_) => {
                    record_page(app, root, document_id, page_number, &title, &extracted,
                        "needs_ocr", "pdfium", Some("ocr-returned-no-text"))?;
                }
                None if job_is_cancelled(app, root, document_id) => {
                    record_page(app, root, document_id, page_number, &title, &extracted,
                        "needs_ocr", "pdfium", Some("cancelled-during-ocr"))?;
                    return Ok(());
                }
                None => {
                    record_page(app, root, document_id, page_number, &title, &extracted,
                        "needs_ocr", "pdfium", Some("tesseract-ara-not-installed"))?;
                }
            }
            // The page bitmap and OCR output are removed here, before the next
            // page is opened. At most one page bitmap and one OCR process exist.
            drop(temp);
        } else {
            record_page(app, root, document_id, page_number, &title, &extracted,
                "indexed", "pdfium", None)?;
        }
        update_job_page(app, root, document_id, page_number, total_pages)?;
    }
    if !job_is_cancelled(app, root, document_id) {
        set_job_state(app, root, document_id, "completed", None, Some(total_pages))?;
    }
    Ok(())
}

fn next_queued_job(app: &AppHandle, root: &Path) -> Result<Option<String>, String> {
    let connection = open_db(app, root)?;
    connection.query_row(
        "SELECT document_id FROM ocr_jobs WHERE status='queued' ORDER BY updated_at ASC LIMIT 1",
        [],
        |row| row.get(0),
    ).optional().map_err(|e| e.to_string())
}

fn run_worker_loop(app: &AppHandle, root: &Path) {
    loop {
        let document_id = match next_queued_job(app, root) {
            Ok(Some(id)) => id,
            _ => break,
        };
        let _ = set_job_state(app, root, &document_id, "running", None, None);
        if let Err(error) = run_one_job(app, root, &document_id) {
            // If PDFium rendering or the Tesseract process fails after a page was
            // marked active, do not leave that page stuck in OCR-in-progress.
            if let Ok(connection) = open_db(app, root) {
                if let Ok(changed) = mark_interrupted_ocr_pages_for_retry(&connection, &document_id) {
                    if changed > 0 {
                        let _ = app.emit("shihab-pdf-index-updated", (&document_id, 0_u32, "needs_ocr"));
                    }
                }
            }
            let _ = set_job_state(app, root, &document_id, "failed", Some(&error), None);
        }
        let original = root.join("documents").join(&document_id).join("original.pdf");
        if !original.is_file() {
            if let Ok(mut connection) = open_db(app, root) {
                if let Ok(tx) = connection.transaction() {
                    let _ = tx.execute("DELETE FROM pdf_pages WHERE document_id=?1", [&document_id]);
                    let _ = tx.execute("DELETE FROM search_entries WHERE file_id=?1", [&document_id]);
                    let _ = tx.execute("DELETE FROM ocr_jobs WHERE document_id=?1", [&document_id]);
                    let _ = tx.commit();
                }
            }
        }
    }
}

fn launch_worker(app: AppHandle, root: PathBuf) {
    let should_start = match INDEX_WORKER_QUEUE.lock() {
        Ok(mut queue) => {
            if queue.pending.iter().any(|(_, pending_root)| pending_root == &root) {
                false
            } else if queue.active_root.is_some() {
                // Queue even the active root once: a job can be enqueued just
                // after the worker observes an empty queue but before it exits.
                // This extra wake-up closes that lost-wakeup race.
                queue.pending.push((app.clone(), root.clone()));
                false
            } else {
                queue.active_root = Some(root.clone());
                true
            }
        }
        Err(_) => {
            eprintln!("The PDF indexing queue is unavailable because its lock was poisoned.");
            false
        }
    };

    if !should_start {
        return;
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut active_app = app;
        let mut active_root = root;

        loop {
            // A crash or forced process exit can leave a row in "running".
            // Reset it to queued and resume using page-level checkpoints.
            if let Ok(connection) = open_db(&active_app, &active_root) {
                let _ = connection.execute(
                    "UPDATE ocr_jobs SET status='queued', updated_at=?1 WHERE status='running'",
                    [now_seconds()],
                );
            }
            run_worker_loop(&active_app, &active_root);

            let next = match INDEX_WORKER_QUEUE.lock() {
                Ok(mut queue) => {
                    if queue.pending.is_empty() {
                        queue.active_root = None;
                        None
                    } else {
                        let (next_app, next_root) = queue.pending.remove(0);
                        queue.active_root = Some(next_root.clone());
                        Some((next_app, next_root))
                    }
                }
                Err(_) => {
                    eprintln!("The PDF indexing queue stopped because its lock was poisoned.");
                    None
                }
            };

            match next {
                Some((next_app, next_root)) => {
                    active_app = next_app;
                    active_root = next_root;
                }
                None => break,
            }
        }
    });
}

fn enqueue_pdf_job(app: &AppHandle, root: &Path, document_id: &str, retry_needs_ocr: bool) -> Result<(), String> {
    let pdf_path = root.join("documents").join(document_id).join("original.pdf");
    if !pdf_path.is_file() {
        return Err("The original PDF is missing from this library.".into());
    }
    let metadata = fs::metadata(&pdf_path).map_err(|e| e.to_string())?;
    let source_size = metadata.len() as i64;
    let source_modified_ns = metadata.modified().ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_nanos().min(i64::MAX as u128) as i64)
        .unwrap_or(0);
    let mut connection = open_db(app, root)?;
    let tx = connection.transaction().map_err(|e| e.to_string())?;
    let current: Option<(i64, i64, String)> = tx.query_row(
        "SELECT source_size,source_modified_ns,status FROM ocr_jobs WHERE document_id=?1",
        [document_id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    ).optional().map_err(|e| e.to_string())?;
    match current {
        Some((old_size, old_modified, status)) if old_size == source_size && old_modified == source_modified_ns => {
            if status == "completed" && retry_needs_ocr {
                tx.execute(
                    "UPDATE ocr_jobs SET status='queued',next_page=0,completed_pages=0,error=NULL,updated_at=?2 WHERE document_id=?1",
                    params![document_id, now_seconds()],
                ).map_err(|e| e.to_string())?;
            } else if status == "cancelled" || status == "failed" {
                tx.execute(
                    "UPDATE ocr_jobs SET status='queued',error=NULL,updated_at=?2 WHERE document_id=?1",
                    params![document_id, now_seconds()],
                ).map_err(|e| e.to_string())?;
            }
        }
        _ => {
            tx.execute("DELETE FROM pdf_pages WHERE document_id=?1", [document_id]).map_err(|e| e.to_string())?;
            tx.execute("DELETE FROM search_entries WHERE kind='page' AND file_id=?1", [document_id]).map_err(|e| e.to_string())?;
            tx.execute(
                "INSERT INTO ocr_jobs(document_id,status,source_size,source_modified_ns,total_pages,next_page,completed_pages,error,updated_at)
                 VALUES(?1,'queued',?2,?3,0,0,0,NULL,?4)
                 ON CONFLICT(document_id) DO UPDATE SET status='queued',source_size=excluded.source_size,
                   source_modified_ns=excluded.source_modified_ns,total_pages=0,next_page=0,completed_pages=0,error=NULL,updated_at=excluded.updated_at",
                params![document_id, source_size, source_modified_ns, now_seconds()],
            ).map_err(|e| e.to_string())?;
        }
    }
    tx.commit().map_err(|e| e.to_string())
}

fn status_for_document(app: &AppHandle, root: &Path, document_id: &str) -> Result<PdfIndexStatus, String> {
    let connection = open_db(app, root)?;
    let job: Option<(String, i64, i64, Option<String>)> = connection.query_row(
        "SELECT status,total_pages,completed_pages,error FROM ocr_jobs WHERE document_id=?1",
        [document_id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
    ).optional().map_err(|e| e.to_string())?;
    let (job_status,total_pages,completed_pages,job_error) = job
        .unwrap_or_else(|| ("not_indexed".into(),0,0,None));
    let page_reason: Option<String> = connection.query_row(
        "SELECT reason FROM pdf_pages
         WHERE document_id=?1 AND status='needs_ocr' AND reason IS NOT NULL
         ORDER BY page ASC LIMIT 1",
        [document_id],
        |row| row.get(0),
    ).optional().map_err(|e| e.to_string())?;
    let page_error = page_reason.map(|reason| match reason.as_str() {
        "tesseract-ara-not-installed" =>
            "Arabic OCR is unavailable because the bundled Tesseract engine or Arabic language data could not be found.".to_string(),
        "ocr-returned-no-text" =>
            "OCR ran but did not find readable text on one or more pages. Some scans or page layouts may need manual review.".to_string(),
        "cancelled-during-ocr" =>
            "OCR was cancelled before this page completed. Retry OCR to resume the unfinished pages.".to_string(),
        "ocr-worker-failed" =>
            "The OCR worker stopped before this page completed. Retry OCR to resume the unfinished pages.".to_string(),
        other => format!("OCR is required for at least one page ({other})."),
    });
    let error = job_error.or(page_error);
    let (indexed,needs_ocr,ocr_running): (i64,i64,i64) = connection.query_row(
        "SELECT
           SUM(CASE WHEN status='indexed' THEN 1 ELSE 0 END),
           SUM(CASE WHEN status='needs_ocr' THEN 1 ELSE 0 END),
           SUM(CASE WHEN status='ocr_in_progress' THEN 1 ELSE 0 END)
         FROM pdf_pages WHERE document_id=?1",
        [document_id],
        |row| Ok((row.get::<_,Option<i64>>(0)?.unwrap_or(0),row.get::<_,Option<i64>>(1)?.unwrap_or(0),row.get::<_,Option<i64>>(2)?.unwrap_or(0))),
    ).map_err(|e| e.to_string())?;
    let status = if ocr_running > 0 {
        "ocr_in_progress"
    } else if job_status == "queued" || job_status == "running" {
        "indexing"
    } else if needs_ocr > 0 {
        "needs_ocr"
    } else if job_status == "completed" && indexed as u32 == total_pages as u32 {
        "indexed"
    } else if job_status == "failed" {
        "failed"
    } else if job_status == "cancelled" {
        "cancelled"
    } else {
        "not_indexed"
    };
    Ok(PdfIndexStatus {
        status: status.into(),
        total_pages: total_pages.max(0) as u32,
        indexed_pages: indexed.max(0) as u32,
        needs_ocr_pages: needs_ocr.max(0) as u32,
        completed_pages: completed_pages.max(0) as u32,
        error,
    })
}

#[tauri::command]
pub async fn start_pdf_indexing(app: AppHandle, id: String, retry_needs_ocr: bool) -> Result<PdfIndexStatus, String> {
    let id = crate::safe_id(&id)?.to_owned();
    let root = crate::library_root(&app)?;
    let app_for_worker = app.clone();
    let root_for_worker = root.clone();
    let enqueue_id = id.clone();
    tauri::async_runtime::spawn_blocking(move || enqueue_pdf_job(&app_for_worker, &root_for_worker, &enqueue_id, retry_needs_ocr))
        .await.map_err(|e| e.to_string())??;
    launch_worker(app.clone(), root.clone());
    status_for_document(&app, &root, &id)
}

#[tauri::command]
pub async fn cancel_pdf_indexing(app: AppHandle, id: String) -> Result<PdfIndexStatus, String> {
    let id = crate::safe_id(&id)?.to_owned();
    let root = crate::library_root(&app)?;
    let app_for_job = app.clone();
    let root_for_job = root.clone();
    let id_for_job = id.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let connection = open_db(&app_for_job, &root_for_job)?;
        connection.execute(
            "UPDATE ocr_jobs SET status='cancelled',updated_at=?2 WHERE document_id=?1 AND status IN ('queued','running')",
            params![id_for_job, now_seconds()],
        ).map_err(|e| e.to_string())?;
        Ok::<(),String>(())
    }).await.map_err(|e| e.to_string())??;
    status_for_document(&app, &root, &id)
}

#[tauri::command]
pub async fn get_pdf_index_status(app: AppHandle, id: String) -> Result<PdfIndexStatus, String> {
    let id = crate::safe_id(&id)?.to_owned();
    let root = crate::library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || status_for_document(&app, &root, &id))
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn replace_knowledge_search_index(app: AppHandle, entries: Vec<KnowledgeIndexEntry>) -> Result<(), String> {
    let root = crate::library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut connection = open_db(&app, &root)?;
        let tx = connection.transaction().map_err(|e| e.to_string())?;
        let active_document_ids: std::collections::HashSet<String> = entries.iter()
            .filter(|entry| entry.kind == "pdf")
            .filter_map(|entry| entry.file_id.clone())
            .collect();
        let indexed_document_ids = {
            let mut statement = tx.prepare("SELECT document_id,status FROM ocr_jobs")
                .map_err(|e| e.to_string())?;
            let rows = statement.query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            }).map_err(|e| e.to_string())?;
            rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())?
        };
        for (document_id, status) in indexed_document_ids {
            if !active_document_ids.contains(&document_id) {
                // A worker may already have dequeued the document or may be
                // between its queue read and status update. Keep a cancelled tombstone
                // so it cannot mistake the missing job row for "not cancelled". A
                // worker that sees the missing original removes this tombstone.
                let _previous_status = status;
                tx.execute(
                    "UPDATE ocr_jobs SET status='cancelled',updated_at=?2 WHERE document_id=?1",
                    params![document_id, now_seconds()],
                ).map_err(|e| e.to_string())?;
                tx.execute("DELETE FROM pdf_pages WHERE document_id=?1", [&document_id])
                    .map_err(|e| e.to_string())?;
                tx.execute("DELETE FROM search_entries WHERE file_id=?1", [&document_id])
                    .map_err(|e| e.to_string())?;
            }
        }
        tx.execute("DELETE FROM search_entries WHERE kind != 'page'", [])
            .map_err(|e| e.to_string())?;
        for entry in entries {
            if !matches!(entry.kind.as_str(), "pdf" | "note" | "pin" | "text" | "tag" | "folder") {
                continue;
            }
            if entry.kind == "pdf" {
                tx.execute(
                    "UPDATE search_entries SET title=?2, normalized_title=?3
                     WHERE kind='page' AND file_id=?1",
                    params![entry.file_id, entry.title, normalize_arabic_search_text(&entry.title)],
                ).map_err(|e| e.to_string())?;
            }
            upsert_entry(&tx, &entry.kind, &entry.id, entry.file_id.as_deref(), entry.page,
                &entry.title, &entry.text)?;
        }
        tx.commit().map_err(|e| e.to_string())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn search_library_index(app: AppHandle, query: String, limit: Option<u32>) -> Result<Vec<IndexedSearchResult>, String> {
    let normalized = normalize_arabic_search_text(&query);
    if normalized.is_empty() {
        return Ok(Vec::new());
    }
    let expression = normalized.split_whitespace()
        .map(|term| format!("\"{}\"", term.replace('"', "\"\"")))
        .collect::<Vec<_>>().join(" AND ");
    let root = crate::library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let connection = open_db(&app, &root)?;
        let mut statement = connection.prepare(
            "SELECT e.source_id,e.kind,e.title,e.file_id,e.page,e.original_text
             FROM search_fts
             JOIN search_entries e ON e.id=search_fts.rowid
             WHERE search_fts MATCH ?1
             ORDER BY bm25(search_fts)
             LIMIT ?2"
        ).map_err(|e| e.to_string())?;
        let rows = statement.query_map(params![expression, limit.unwrap_or(40).clamp(1,100)], |row| {
            let original: String = row.get(5)?;
            let snippet = strip_markup(&original).chars().take(220).collect::<String>();
            Ok(IndexedSearchResult {
                id: row.get(0)?,
                kind: row.get(1)?,
                title: row.get(2)?,
                file_id: row.get(3)?,
                page: row.get::<_,Option<i64>>(4)?.map(|value| value.max(0) as u32),
                snippet,
            })
        }).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>,_>>().map_err(|e| e.to_string())
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arabic_normalization_strips_harakat_and_unifies_common_letters() {
        assert_eq!(normalize_arabic_search_text("إِنَّهُ عَلَىٰ هَدًى"), "انه علي هدي");
        assert_eq!(normalize_arabic_search_text("المدرسة"), "المدرسه");
        assert_eq!(normalize_arabic_search_text("كِتَابٌ"), "كتاب");
        assert_eq!(normalize_arabic_search_text("ﻻ"), "لا");
    }

    #[test]
    fn extraction_quality_rejects_empty_broken_and_dense_arabic_layers() {
        assert_eq!(extraction_failure("  ", 0), Some("empty-text-layer"));
        assert_eq!(extraction_failure("abc\u{FFFD}def", 0), Some("unicode-replacement-character"));
        assert_eq!(extraction_failure("some Arabic text that contains enough letters", 3), Some("broken-or-missing-to-unicode-cmap"));
        assert_eq!(extraction_failure("ﻻ".repeat(30).as_str(), 0), Some("suspicious-arabic-word-density"));
        assert_eq!(extraction_failure("This is a readable English paragraph with enough ordinary words.", 0), None);
    }

    #[test]
    fn interrupted_ocr_pages_are_reset_to_needs_ocr_after_worker_failure() {
        let connection = Connection::open_in_memory().expect("open in-memory SQLite");
        connection.execute_batch(
            "CREATE TABLE pdf_pages(
                document_id TEXT NOT NULL,
                page INTEGER NOT NULL,
                status TEXT NOT NULL,
                reason TEXT,
                updated_at INTEGER NOT NULL,
                PRIMARY KEY(document_id, page)
             );
             INSERT INTO pdf_pages(document_id,page,status,reason,updated_at)
             VALUES('book-1', 3, 'ocr_in_progress', 'empty-text-layer', 0),
                   ('book-1', 4, 'indexed', NULL, 0),
                   ('book-2', 1, 'ocr_in_progress', 'empty-text-layer', 0);"
        ).expect("create test page states");

        let changed = mark_interrupted_ocr_pages_for_retry(&connection, "book-1")
            .expect("reset interrupted OCR page");
        assert_eq!(changed, 1);
        let status: String = connection.query_row(
            "SELECT status FROM pdf_pages WHERE document_id='book-1' AND page=3",
            [],
            |row| row.get(0),
        ).expect("read reset page status");
        assert_eq!(status, "needs_ocr");
        let other_status: String = connection.query_row(
            "SELECT status FROM pdf_pages WHERE document_id='book-2' AND page=1",
            [],
            |row| row.get(0),
        ).expect("read unrelated page status");
        assert_eq!(other_status, "ocr_in_progress");
    }

    #[test]
    fn bundled_sqlite_supports_fts5_and_external_content_triggers() {
        let connection = Connection::open_in_memory().expect("open in-memory SQLite");
        connection.execute_batch(
            "CREATE TABLE search_entries(
                id INTEGER PRIMARY KEY,
                original_text TEXT NOT NULL,
                normalized_text TEXT NOT NULL
             );
             CREATE VIRTUAL TABLE search_fts USING fts5(
                normalized_text,
                content='search_entries',
                content_rowid='id',
                tokenize='unicode61 remove_diacritics 0'
             );
             CREATE TRIGGER search_entries_ai AFTER INSERT ON search_entries BEGIN
                INSERT INTO search_fts(rowid, normalized_text)
                VALUES (new.id, new.normalized_text);
             END;
             CREATE TRIGGER search_entries_ad AFTER DELETE ON search_entries BEGIN
                INSERT INTO search_fts(search_fts, rowid, normalized_text)
                VALUES ('delete', old.id, old.normalized_text);
             END;"
        ).expect("create FTS5 schema");

        connection.execute(
            "INSERT INTO search_entries(original_text, normalized_text) VALUES(?1, ?2)",
            params!["إِنَّهُ عَلَىٰ هُدًى", normalize_arabic_search_text("إِنَّهُ عَلَىٰ هُدًى")],
        ).expect("insert original and normalized Arabic text");

        let count: i64 = connection.query_row(
            "SELECT count(*) FROM search_fts WHERE search_fts MATCH ?1",
            ["انه"],
            |row| row.get(0),
        ).expect("search normalized Arabic word");
        assert_eq!(count, 1);

        connection.execute("DELETE FROM search_entries", []).expect("delete indexed row");
        let remaining: i64 = connection.query_row(
            "SELECT count(*) FROM search_fts WHERE search_fts MATCH ?1",
            ["انه"],
            |row| row.get(0),
        ).expect("confirm deleted row removed from FTS");
        assert_eq!(remaining, 0);
    }
}
