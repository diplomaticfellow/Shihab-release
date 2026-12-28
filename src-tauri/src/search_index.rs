use pdfium_render::prelude::*;
use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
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
    pub id: String, pub kind: String, pub title: String, pub text: String,
    pub file_id: Option<String>, pub page: Option<u32>,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexedSearchResult {
    pub id: String, pub kind: String, pub title: String,
    pub file_id: Option<String>, pub page: Option<u32>, pub snippet: String,
}

fn db_path(app: &AppHandle, root: &Path) -> Result<PathBuf, String> {
    let directory = app.path().app_data_dir().map_err(|e| e.to_string())?.join("search-index-v2");
    fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let digest = Sha256::digest(root.to_string_lossy().as_bytes());
    let name = digest.iter().map(|byte| format!("{byte:02x}")).collect::<String>();
    Ok(directory.join(format!("{name}.sqlite3")))
}

fn open_db(app: &AppHandle, root: &Path) -> Result<Connection, String> {
    let connection = Connection::open(db_path(app, root)?).map_err(|e| e.to_string())?;
    connection.busy_timeout(Duration::from_secs(5)).map_err(|e| e.to_string())?;
    connection.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA synchronous=NORMAL;
         PRAGMA foreign_keys=ON;
         CREATE TABLE IF NOT EXISTS search_entries (
           id INTEGER PRIMARY KEY, kind TEXT NOT NULL, source_id TEXT NOT NULL,
           file_id TEXT, page INTEGER, title TEXT NOT NULL, original_text TEXT NOT NULL,
           normalized_title TEXT NOT NULL, normalized_text TEXT NOT NULL, updated_at INTEGER NOT NULL,
           UNIQUE(kind, source_id)
         );
         CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
           normalized_title, normalized_text, content='search_entries', content_rowid='id',
           tokenize='unicode61 remove_diacritics 0'
         );
         CREATE TRIGGER IF NOT EXISTS search_entries_ai AFTER INSERT ON search_entries BEGIN
           INSERT INTO search_fts(rowid, normalized_title, normalized_text)
           VALUES(new.id,new.normalized_title,new.normalized_text);
         END;
         CREATE TRIGGER IF NOT EXISTS search_entries_ad AFTER DELETE ON search_entries BEGIN
           INSERT INTO search_fts(search_fts,rowid,normalized_title,normalized_text)
           VALUES('delete',old.id,old.normalized_title,old.normalized_text);
         END;
         CREATE TRIGGER IF NOT EXISTS search_entries_au AFTER UPDATE ON search_entries BEGIN
           INSERT INTO search_fts(search_fts,rowid,normalized_title,normalized_text)
           VALUES('delete',old.id,old.normalized_title,old.normalized_text);
           INSERT INTO search_fts(rowid,normalized_title,normalized_text)
           VALUES(new.id,new.normalized_title,new.normalized_text);
         END;
         CREATE TABLE IF NOT EXISTS pdf_text_pages(
           document_id TEXT NOT NULL, page INTEGER NOT NULL, status TEXT NOT NULL,
           original_text TEXT NOT NULL, updated_at INTEGER NOT NULL,
           PRIMARY KEY(document_id,page)
         );
         CREATE TABLE IF NOT EXISTS pdf_text_jobs(
           document_id TEXT PRIMARY KEY, status TEXT NOT NULL, source_size INTEGER NOT NULL,
           source_modified_ns INTEGER NOT NULL, total_pages INTEGER NOT NULL DEFAULT 0,
           next_page INTEGER NOT NULL DEFAULT 0, completed_pages INTEGER NOT NULL DEFAULT 0,
           error TEXT, updated_at INTEGER NOT NULL
         );"
    ).map_err(|e| format!("Could not initialise the local PDF text index: {e}"))?;
    let version: i32 = connection.query_row("PRAGMA user_version", [], |row| row.get(0)).map_err(|e| e.to_string())?;
    if version < 1 {
        connection.execute("INSERT INTO search_fts(search_fts) VALUES('rebuild')", []).map_err(|e| e.to_string())?;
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
            '\u{0610}'..='\u{061A}' | '\u{064B}'..='\u{065F}' | '\u{0670}' |
            '\u{06D6}'..='\u{06ED}' | '\u{08D3}'..='\u{08FF}' | '\u{0640}' => continue,
            '\u{0622}' | '\u{0623}' | '\u{0625}' | '\u{0671}' => 'ا',
            '\u{0649}' | '\u{06CC}' | '\u{0626}' => 'ي',
            '\u{0629}' => 'ه', '\u{06A9}' => 'ك',
            '\u{0660}'..='\u{0669}' => char::from_u32('0' as u32 + character as u32 - 0x0660).unwrap_or(character),
            '\u{06F0}'..='\u{06F9}' => char::from_u32('0' as u32 + character as u32 - 0x06F0).unwrap_or(character),
            other => other,
        };
        output.push(if mapped.is_alphanumeric() || mapped.is_whitespace() { mapped } else { ' ' });
    }
    output.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn strip_markup(input: &str) -> String {
    let mut output = String::with_capacity(input.len());
    let mut inside_tag = false;
    for character in input.chars() {
        match character {
            '<' => inside_tag = true, '>' => inside_tag = false,
            _ if !inside_tag => output.push(character), _ => {}
        }
    }
    output.replace("&nbsp;"," ").replace("&#160;"," ").replace("&amp;","&")
        .replace("&lt;","<").replace("&gt;",">")
        .split_whitespace().collect::<Vec<_>>().join(" ")
}

fn indexable_pdf_text(text: &str, unicode_map_errors: usize) -> bool {
    let chars: Vec<char> = text.trim().chars().collect();
    if chars.len() < 3 { return false; }
    if unicode_map_errors > 0 && unicode_map_errors.saturating_mul(100) >= chars.len() { return false; }
    if chars.iter().any(|c| *c as u32 == 0xFFFD) { return false; }
    if chars.iter().any(|c| matches!(*c as u32, 0xE000..=0xF8FF | 0xF0000..=0xFFFFD | 0x100000..=0x10FFFD)) {
        return false;
    }
    !chars.iter().any(|c| c.is_control() && !c.is_whitespace())
}

fn upsert_entry(
    tx: &Transaction<'_>, kind: &str, source_id: &str, file_id: Option<&str>,
    page: Option<u32>, title: &str, original_text: &str,
) -> Result<(), String> {
    let visible_text = strip_markup(original_text);
    tx.execute(
        "INSERT INTO search_entries(kind,source_id,file_id,page,title,original_text,normalized_title,normalized_text,updated_at)
         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)
         ON CONFLICT(kind,source_id) DO UPDATE SET file_id=excluded.file_id,page=excluded.page,
         title=excluded.title,original_text=excluded.original_text,normalized_title=excluded.normalized_title,
         normalized_text=excluded.normalized_text,updated_at=excluded.updated_at",
        params![kind,source_id,file_id,page,title,original_text,
            normalize_arabic_search_text(title),normalize_arabic_search_text(&visible_text),now_seconds()],
    ).map_err(|e| format!("Could not update the local search index: {e}"))?;
    Ok(())
}

fn record_page(app: &AppHandle, root: &Path, id: &str, page: u32, title: &str, text: &str, indexable: bool) -> Result<(), String> {
    let mut connection = open_db(app, root)?;
    let tx = connection.transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "INSERT INTO pdf_text_pages(document_id,page,status,original_text,updated_at) VALUES(?1,?2,?3,?4,?5)
         ON CONFLICT(document_id,page) DO UPDATE SET status=excluded.status,original_text=excluded.original_text,updated_at=excluded.updated_at",
        params![id,page,if indexable{"indexed"}else{"unsearchable"},text,now_seconds()],
    ).map_err(|e| e.to_string())?;
    let source_id = format!("page:{id}:{page}");
    if indexable {
        let app_file_id = format!("native:{id}");
        upsert_entry(&tx,"page",&source_id,Some(&app_file_id),Some(page),title,text)?;
    } else {
        tx.execute("DELETE FROM search_entries WHERE kind='page' AND source_id=?1",[source_id]).map_err(|e|e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())
}

fn pdfium_for_app(app: &AppHandle) -> Result<&'static Pdfium, String> {
    match PDFIUM_INSTANCE.get_or_init(|| {
        let mut directories = Vec::new();
        if let Ok(resources) = app.path().resource_dir() {
            directories.push(resources.join("resources/native/pdfium"));
            directories.push(resources.join("resources/native"));
            directories.push(resources.join("native/pdfium"));
            directories.push(resources.join("native"));
        }
        if let Ok(executable) = std::env::current_exe() {
            if let Some(parent) = executable.parent() {
                directories.push(parent.join("resources/native/pdfium"));
                directories.push(parent.to_path_buf());
            }
        }
        for directory in directories {
            let library = Pdfium::pdfium_platform_library_name_at_path(&directory);
            if let Ok(bindings) = Pdfium::bind_to_library(library) { return Ok(Pdfium::new(bindings)); }
        }
        Pdfium::bind_to_system_library().map(Pdfium::new)
            .map_err(|error| format!("PDFium is unavailable in this installation: {error:?}"))
    }) {
        Ok(pdfium) => Ok(pdfium), Err(error) => Err(error.clone()),
    }
}

fn job_is_cancelled(app: &AppHandle, root: &Path, id: &str) -> bool {
    open_db(app,root).ok().and_then(|db| db.query_row(
        "SELECT status FROM pdf_text_jobs WHERE document_id=?1",[id],|row|row.get::<_,String>(0)
    ).ok()).is_none_or(|status|status=="cancelled")
}

fn set_job_state(app:&AppHandle,root:&Path,id:&str,status:&str,error:Option<&str>,total:Option<u32>)->Result<(),String>{
    let db=open_db(app,root)?;
    db.execute("UPDATE pdf_text_jobs SET status=?2,error=?3,total_pages=COALESCE(?4,total_pages),updated_at=?5
       WHERE document_id=?1 AND (?2!='running' OR status!='cancelled')",
       params![id,status,error,total.map(|v|v as i64),now_seconds()]).map_err(|e|e.to_string())?;
    Ok(())
}
fn update_job_page(app:&AppHandle,root:&Path,id:&str,page:u32,total:u32)->Result<(),String>{
    let db=open_db(app,root)?;
    db.execute("UPDATE pdf_text_jobs SET next_page=?2,completed_pages=?2,total_pages=?3,updated_at=?4
       WHERE document_id=?1 AND status='running'",
       params![id,page as i64,total as i64,now_seconds()]).map_err(|e|e.to_string())?;
    Ok(())
}
fn clear_document_index(db:&Connection,id:&str)->Result<(),String>{
    db.execute("DELETE FROM pdf_text_pages WHERE document_id=?1",[id]).map_err(|e|e.to_string())?;
    let app_file_id = format!("native:{id}");
    db.execute("DELETE FROM search_entries WHERE file_id=?1 OR file_id=?2",rusqlite::params![id,app_file_id]).map_err(|e|e.to_string())?;
    Ok(())
}

fn run_one_job(app:&AppHandle,root:&Path,id:&str)->Result<(),String>{
    if job_is_cancelled(app,root,id){return Ok(())}
    let path=root.join("documents").join(id).join("original.pdf");
    if !path.is_file(){return Err("The original PDF is missing from this library.".into())}
    let document=pdfium_for_app(app)?.load_pdf_from_file(&path,None)
        .map_err(|error|format!("PDFium could not open this PDF: {error:?}"))?;
    let total=document.pages().len() as u32;
    set_job_state(app,root,id,"running",None,Some(total))?;
    let title=root.join("documents").join(id).join("document.json");
    let title=fs::read_to_string(title).ok()
        .and_then(|s|serde_json::from_str::<serde_json::Value>(&s).ok())
        .and_then(|v|v.get("name").and_then(|n|n.as_str()).map(str::to_owned))
        .unwrap_or_else(||id.to_owned());
    for (index,page) in document.pages().iter().enumerate(){
        if job_is_cancelled(app,root,id){return Ok(())}
        let number=index as u32+1;
        let done={
            let db=open_db(app,root)?;
            db.query_row("SELECT status FROM pdf_text_pages WHERE document_id=?1 AND page=?2",
                params![id,number],|row|row.get::<_,String>(0)).optional().map_err(|e|e.to_string())?
                .is_some_and(|status|status=="indexed"||status=="unsearchable")
        };
        if done{update_job_page(app,root,id,number,total)?;continue}
        let (text,errors)=match page.text(){
            Ok(page_text)=>{
                let errors=page_text.chars().iter().filter(|c|c.has_unicode_map_error().unwrap_or(false)).count();
                (page_text.all(),errors)
            },
            Err(_)=>(String::new(),0),
        };
        record_page(app,root,id,number,&title,&text,indexable_pdf_text(&text,errors))?;
        update_job_page(app,root,id,number,total)?;
    }
    if job_is_cancelled(app,root,id){
        clear_document_index(&open_db(app,root)?,id)?;
    }else{
        set_job_state(app,root,id,"completed",None,Some(total))?;
    }
    Ok(())
}

fn next_queued_job(app:&AppHandle,root:&Path)->Result<Option<String>,String>{
    open_db(app,root)?.query_row(
        "SELECT document_id FROM pdf_text_jobs WHERE status='queued' ORDER BY updated_at LIMIT 1",
        [],|row|row.get(0)
    ).optional().map_err(|e|e.to_string())
}
fn run_worker_loop(app:&AppHandle,root:&Path){
    loop{
        let id=match next_queued_job(app,root){Ok(Some(id))=>id,_=>break};
        let _=set_job_state(app,root,&id,"running",None,None);
        if let Err(error)=run_one_job(app,root,&id){
            if root.join("documents").join(&id).join("original.pdf").is_file(){
                let _=set_job_state(app,root,&id,"failed",Some(&error),None);
            }
        }
        if !root.join("documents").join(&id).join("original.pdf").is_file(){
            if let Ok(mut db)=open_db(app,root){
                if let Ok(tx)=db.transaction(){
                    let _=clear_document_index(&tx,&id);
                    let _=tx.execute("DELETE FROM pdf_text_jobs WHERE document_id=?1",[&id]);
                    let _=tx.commit();
                }
            }
        }
        let _ = app.emit("shihab-pdf-index-updated", ());
    }
}
fn launch_worker(app:AppHandle,root:PathBuf){
    let should_start=match INDEX_WORKER_QUEUE.lock(){
        Ok(mut q)=>{
            if q.pending.iter().any(|(_,r)|r==&root){false}
            else if q.active_root.is_some(){q.pending.push((app.clone(),root.clone()));false}
            else{q.active_root=Some(root.clone());true}
        },
        Err(_)=>{eprintln!("The PDF text-index queue lock was poisoned.");false}
    };
    if !should_start{return}
    tauri::async_runtime::spawn_blocking(move||{
        let(mut active_app,mut active_root)=(app,root);
        loop{
            if let Ok(db)=open_db(&active_app,&active_root){
                let _=db.execute("UPDATE pdf_text_jobs SET status='queued',updated_at=?1 WHERE status='running'",[now_seconds()]);
            }
            run_worker_loop(&active_app,&active_root);
            let next=match INDEX_WORKER_QUEUE.lock(){
                Ok(mut q)=>{
                    if q.pending.is_empty(){q.active_root=None;None}
                    else{let(a,r)=q.pending.remove(0);q.active_root=Some(r.clone());Some((a,r))}
                },
                Err(_)=>None
            };
            match next{Some((a,r))=>{active_app=a;active_root=r},None=>break}
        }
    });
}

fn enqueue_pdf_text_job(app:&AppHandle,root:&Path,id:&str)->Result<(),String>{
    let path=root.join("documents").join(id).join("original.pdf");
    if !path.is_file(){return Err("The original PDF is missing from this library.".into())}
    let metadata=fs::metadata(&path).map_err(|e|e.to_string())?;
    let size=metadata.len() as i64;
    let modified=metadata.modified().ok().and_then(|t|t.duration_since(UNIX_EPOCH).ok())
        .map(|d|d.as_nanos().min(i64::MAX as u128)as i64).unwrap_or(0);
    let mut db=open_db(app,root)?;
    let tx=db.transaction().map_err(|e|e.to_string())?;
    let current:Option<(i64,i64,String)>=tx.query_row(
        "SELECT source_size,source_modified_ns,status FROM pdf_text_jobs WHERE document_id=?1",[id],
        |r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))
    ).optional().map_err(|e|e.to_string())?;
    match current{
        Some((old_size,old_modified,status)) if old_size==size&&old_modified==modified=>{
            if status=="failed"||status=="cancelled"{
                tx.execute("UPDATE pdf_text_jobs SET status='queued',error=NULL,updated_at=?2 WHERE document_id=?1",
                    params![id,now_seconds()]).map_err(|e|e.to_string())?;
            }
        },
        _=>{
            tx.execute("DELETE FROM pdf_text_pages WHERE document_id=?1",[id]).map_err(|e|e.to_string())?;
            let app_file_id = format!("native:{id}");
            tx.execute("DELETE FROM search_entries WHERE kind='page' AND (file_id=?1 OR file_id=?2)",params![id,app_file_id]).map_err(|e|e.to_string())?;
            tx.execute("INSERT INTO pdf_text_jobs(document_id,status,source_size,source_modified_ns,total_pages,next_page,completed_pages,error,updated_at)
                VALUES(?1,'queued',?2,?3,0,0,0,NULL,?4)
                ON CONFLICT(document_id) DO UPDATE SET status='queued',source_size=excluded.source_size,
                source_modified_ns=excluded.source_modified_ns,total_pages=0,next_page=0,completed_pages=0,error=NULL,updated_at=excluded.updated_at",
                params![id,size,modified,now_seconds()]).map_err(|e|e.to_string())?;
        }
    }
    tx.commit().map_err(|e|e.to_string())
}

#[tauri::command]
pub async fn start_pdf_text_indexing(app:AppHandle,id:String)->Result<(),String>{
    let id=crate::safe_id(&id)?.to_owned();
    let root=crate::library_root(&app)?;
    let worker_app=app.clone();let worker_root=root.clone();let worker_id=id.clone();
    tauri::async_runtime::spawn_blocking(move||enqueue_pdf_text_job(&worker_app,&worker_root,&worker_id))
        .await.map_err(|e|e.to_string())??;
    launch_worker(app,root);Ok(())
}

#[tauri::command]
pub async fn replace_knowledge_search_index(app:AppHandle,entries:Vec<KnowledgeIndexEntry>)->Result<(),String>{
    let root=crate::library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move||{
        let mut db=open_db(&app,&root)?;let tx=db.transaction().map_err(|e|e.to_string())?;
        let active:std::collections::HashSet<String>=entries.iter().filter(|e|e.kind=="pdf")
            .filter_map(|e|e.file_id.as_deref().map(|id| id.strip_prefix("native:").unwrap_or(id).to_owned())).collect();
        let previous={
            let mut statement=tx.prepare("SELECT document_id FROM pdf_text_jobs").map_err(|e|e.to_string())?;
            let rows=statement.query_map([],|r|r.get::<_,String>(0)).map_err(|e|e.to_string())?;
            rows.collect::<Result<Vec<_>,_>>().map_err(|e|e.to_string())?
        };
        for id in previous{
            if !active.contains(&id){
                tx.execute("UPDATE pdf_text_jobs SET status='cancelled',updated_at=?2 WHERE document_id=?1",
                    params![id,now_seconds()]).map_err(|e|e.to_string())?;
                tx.execute("DELETE FROM pdf_text_pages WHERE document_id=?1",[&id]).map_err(|e|e.to_string())?;
                let app_file_id = format!("native:{id}");
                tx.execute("DELETE FROM search_entries WHERE file_id=?1 OR file_id=?2",params![id,app_file_id]).map_err(|e|e.to_string())?;
            }
        }
        tx.execute("DELETE FROM search_entries WHERE kind!='page'",[]).map_err(|e|e.to_string())?;
        for entry in entries{
            if !matches!(entry.kind.as_str(),"pdf"|"note"|"pin"|"text"|"tag"|"folder"){continue}
            if entry.kind=="pdf"{
                tx.execute("UPDATE search_entries SET title=?2,normalized_title=?3 WHERE kind='page' AND file_id=?1",
                    params![entry.file_id,entry.title,normalize_arabic_search_text(&entry.title)])
                    .map_err(|e|e.to_string())?;
            }
            upsert_entry(&tx,&entry.kind,&entry.id,entry.file_id.as_deref(),entry.page,&entry.title,&entry.text)?;
        }
        tx.commit().map_err(|e|e.to_string())
    }).await.map_err(|e|e.to_string())?
}

#[tauri::command]
pub async fn search_library_index(app:AppHandle,query:String,limit:Option<u32>)->Result<Vec<IndexedSearchResult>,String>{
    let normalized=normalize_arabic_search_text(&query);if normalized.is_empty(){return Ok(Vec::new())}
    let expression=normalized.split_whitespace().map(|term|format!("\"{}\"",term.replace('"',"\"\""))).collect::<Vec<_>>().join(" AND ");
    let root=crate::library_root(&app)?;
    tauri::async_runtime::spawn_blocking(move||{
        let db=open_db(&app,&root)?;
        let mut statement=db.prepare("SELECT e.source_id,e.kind,e.title,e.file_id,e.page,e.original_text
            FROM search_fts JOIN search_entries e ON e.id=search_fts.rowid
            WHERE search_fts MATCH ?1 ORDER BY bm25(search_fts) LIMIT ?2").map_err(|e|e.to_string())?;
        let rows=statement.query_map(params![expression,limit.unwrap_or(40).clamp(1,100)],|row|{
            let original:String=row.get(5)?;
            Ok(IndexedSearchResult{
                id:row.get(0)?,kind:row.get(1)?,title:row.get(2)?,file_id:row.get(3)?,
                page:row.get::<_,Option<i64>>(4)?.map(|v|v.max(0)as u32),
                snippet:strip_markup(&original).chars().take(220).collect(),
            })
        }).map_err(|e|e.to_string())?;
        rows.collect::<Result<Vec<_>,_>>().map_err(|e|e.to_string())
    }).await.map_err(|e|e.to_string())?
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn arabic_normalization_strips_harakat_and_unifies_common_letters(){
        assert_eq!(normalize_arabic_search_text("إِنَّهُ عَلَىٰ هَدًى"),"انه علي هدي");
        assert_eq!(normalize_arabic_search_text("المدرسة"),"المدرسه");
        assert_eq!(normalize_arabic_search_text("كِتَابٌ"),"كتاب");
        assert_eq!(normalize_arabic_search_text("ﻻ"),"لا");
    }
    #[test]
    fn embedded_text_quality_checks_only_existing_text(){
        assert!(indexable_pdf_text("A readable paragraph with several words.",0));
        assert!(indexable_pdf_text("بسم الله الرحمن الرحيم",0));
        assert!(!indexable_pdf_text(" ",0));
        assert!(!indexable_pdf_text("ab",0));
        assert!(!indexable_pdf_text("abc\u{FFFD}def",0));
        assert!(!indexable_pdf_text("This text has enough characters.",4));
        assert!(!indexable_pdf_text("\u{E100}\u{E101}\u{E102}",0));
    }
    #[test]
    fn sqlite_fts5_indexes_and_removes_arabic_text(){
        let db=Connection::open_in_memory().expect("open SQLite");
        db.execute_batch("CREATE TABLE search_entries(id INTEGER PRIMARY KEY,normalized_text TEXT NOT NULL,original_text TEXT NOT NULL);
            CREATE VIRTUAL TABLE search_fts USING fts5(normalized_text,content='search_entries',content_rowid='id');
            CREATE TRIGGER search_entries_ai AFTER INSERT ON search_entries BEGIN INSERT INTO search_fts(rowid,normalized_text) VALUES(new.id,new.normalized_text); END;
            CREATE TRIGGER search_entries_ad AFTER DELETE ON search_entries BEGIN INSERT INTO search_fts(search_fts,rowid,normalized_text) VALUES('delete',old.id,old.normalized_text); END;")
            .expect("create FTS schema");
        db.execute("INSERT INTO search_entries(normalized_text,original_text) VALUES(?1,?2)",
            params![normalize_arabic_search_text("إِنَّهُ عَلَىٰ هُدًى"),"إِنَّهُ عَلَىٰ هُدًى"])
            .expect("insert indexed text");
        let count:i64=db.query_row("SELECT count(*) FROM search_fts WHERE search_fts MATCH ?1",["انه"],|r|r.get(0))
            .expect("search text");assert_eq!(count,1);
        db.execute("DELETE FROM search_entries",[]).expect("delete search entry");
        let remaining:i64=db.query_row("SELECT count(*) FROM search_fts WHERE search_fts MATCH ?1",["انه"],|r|r.get(0))
            .expect("query after deletion");assert_eq!(remaining,0);
    }
}
