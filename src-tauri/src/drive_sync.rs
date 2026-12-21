use crate::{
    drive::DriveSession,
    sync_engine::{
        plan_file_sync, LocalFileSnapshot, LocalSyncBaseline, RemoteRevisionEvent,
        SyncDecision,
    },
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeSet, HashMap, HashSet},
    fs::{self, File},
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;

const SYNC_STATE_FILE: &str = ".shihab-sync-state.json";
const OBJECT_ROLE: &str = "content-object";
const EVENT_ROLE: &str = "revision-event";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncConflictRecord {
    pub relative_path: String,
    pub reason: String,
    pub local_sha256: Option<String>,
    pub remote_revision_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveSyncSummary {
    pub uploaded_files: usize,
    pub downloaded_files: usize,
    pub deleted_files: usize,
    pub conflicts: Vec<SyncConflictRecord>,
    pub synced_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct DeviceSyncState {
    schema_version: u32,
    device_id: String,
    baselines: HashMap<String, LocalSyncBaseline>,
    conflicts: Vec<SyncConflictRecord>,
    last_synced_at: Option<u64>,
}

impl Default for DeviceSyncState {
    fn default() -> Self {
        Self {
            schema_version: 1,
            device_id: String::new(),
            baselines: HashMap::new(),
            conflicts: Vec::new(),
            last_synced_at: None,
        }
    }
}

fn now_unix_seconds() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH)
        .unwrap_or_default().as_secs()
}

fn hex_digest(bytes: impl AsRef<[u8]>) -> String {
    bytes.as_ref().iter().map(|byte| format!("{byte:02x}")).collect()
}

fn sync_state_path(root: &Path) -> PathBuf {
    root.join(SYNC_STATE_FILE)
}

fn load_state(root: &Path) -> Result<DeviceSyncState, String> {
    let path = sync_state_path(root);
    let mut state = if path.exists() {
        let bytes = fs::read(&path).map_err(|error| format!("Could not read local sync history: {error}"))?;
        serde_json::from_slice::<DeviceSyncState>(&bytes)
            .map_err(|error| format!("Local sync history is invalid; no library files were changed: {error}"))?
    } else {
        DeviceSyncState::default()
    };
    if state.schema_version != 1 {
        return Err("This library's sync history uses an unsupported version. Export a backup before changing it.".into());
    }
    if state.device_id.trim().is_empty() {
        state.device_id = Uuid::new_v4().simple().to_string();
    }
    Ok(state)
}

fn save_state(root: &Path, state: &DeviceSyncState) -> Result<(), String> {
    let path = sync_state_path(root);
    let mut temp = tempfile::NamedTempFile::new_in(root).map_err(|error| error.to_string())?;
    serde_json::to_writer_pretty(&mut temp, state).map_err(|error| error.to_string())?;
    temp.flush().map_err(|error| error.to_string())?;
    temp.as_file().sync_all().map_err(|error| error.to_string())?;
    temp.persist(path).map_err(|error| format!("Could not persist local sync history: {}", error.error))?;
    Ok(())
}

fn collect_files(root: &Path, current: &Path, files: &mut HashMap<String, PathBuf>) -> Result<(), String> {
    for entry in fs::read_dir(current).map_err(|error| format!("Could not scan the local library: {error}"))? {
        let entry = entry.map_err(|error| error.to_string())?;
        let file_type = entry.file_type().map_err(|error| error.to_string())?;
        if file_type.is_symlink() {
            continue;
        }
        let path = entry.path();
        if file_type.is_dir() {
            collect_files(root, &path, files)?;
            continue;
        }
        if !file_type.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name == SYNC_STATE_FILE || name.starts_with(".tmp") || name.ends_with(".uploading") {
            continue;
        }
        let relative = path.strip_prefix(root).map_err(|error| error.to_string())?
            .to_string_lossy().replace('\\', "/");
        crate::sync_engine::validate_relative_path(&relative)?;
        files.insert(relative, path);
    }
    Ok(())
}

fn sha256_reader(reader: &mut impl Read) -> Result<String, String> {
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 128 * 1024];
    loop {
        let count = reader.read(&mut buffer).map_err(|error| error.to_string())?;
        if count == 0 { break; }
        hasher.update(&buffer[..count]);
    }
    Ok(hex_digest(hasher.finalize()))
}

fn sha256_path(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|error| error.to_string())?;
    sha256_reader(&mut file)
}

fn remote_events(
    session: &DriveSession,
    event_folder_id: &str,
) -> Result<Vec<RemoteRevisionEvent>, String> {
    let files = session.list_role_files(event_folder_id, EVENT_ROLE)?;
    let mut events = Vec::with_capacity(files.len());
    for file in files {
        let bytes = session.download_bytes(&file.id)?;
        let event: RemoteRevisionEvent = serde_json::from_slice(&bytes)
            .map_err(|error| format!("A Shihab Drive revision record is invalid ({}): {error}", file.name))?;
        crate::sync_engine::validate_relative_path(&event.relative_path)?;
        if event.revision_id.is_empty() || event.revision_id.len() > 100
            || !event.revision_id.chars().all(|character| character.is_ascii_alphanumeric() || character == '-')
            || event.device_id.is_empty()
        {
            return Err(format!("A Shihab Drive revision record has invalid identifiers ({}).", file.name));
        }
        if !event.deleted {
            let hash = event.sha256.as_deref().unwrap_or_default();
            if hash.len() != 64 || !hash.chars().all(|character| character.is_ascii_hexdigit())
                || event.object_id.as_deref().unwrap_or_default().is_empty()
            {
                return Err(format!("A Shihab Drive revision record has incomplete content metadata ({}).", file.name));
            }
        }
        events.push(event);
    }
    Ok(events)
}

fn baseline_for(event: &RemoteRevisionEvent) -> LocalSyncBaseline {
    LocalSyncBaseline {
        revision_id: event.revision_id.clone(),
        sha256: event.sha256.clone(),
        deleted: event.deleted,
    }
}

fn app_properties(role: &str, hash: Option<&str>) -> Value {
    let mut properties = serde_json::Map::new();
    properties.insert("shihabApp".into(), Value::String("shihab".into()));
    properties.insert("shihabRole".into(), Value::String(role.into()));
    properties.insert("shihabSchema".into(), Value::String("1".into()));
    if let Some(value) = hash {
        properties.insert("shihabHash".into(), Value::String(value.into()));
    }
    Value::Object(properties)
}

fn ensure_object(
    session: &DriveSession,
    object_folder_id: &str,
    hash: &str,
    local_path: &Path,
    known_objects: &mut HashMap<String, String>,
) -> Result<String, String> {
    if let Some(id) = known_objects.get(hash) {
        return Ok(id.clone());
    }
    let mut file = File::open(local_path).map_err(|error| format!("Could not open a local library file for upload: {error}"))?;
    let length = file.metadata().map_err(|error| error.to_string())?.len();
    let actual_hash = sha256_reader(&mut file)?;
    if actual_hash != hash {
        return Err("A library file changed during sync. No revision was published for that file; sync again.".into());
    }
    file.seek(SeekFrom::Start(0)).map_err(|error| error.to_string())?;
    let name = format!("object-{hash}");
    let id = session.upload_reader(
        object_folder_id,
        &name,
        "application/octet-stream",
        app_properties(OBJECT_ROLE, Some(hash)),
        length,
        file,
    )?;
    known_objects.insert(hash.to_string(), id.clone());
    Ok(id)
}

fn publish_event(
    session: &DriveSession,
    event_folder_id: &str,
    event: &RemoteRevisionEvent,
) -> Result<(), String> {
    let bytes = serde_json::to_vec(event).map_err(|error| error.to_string())?;
    let name = format!("event-{}.json", event.revision_id);
    session.upload_bytes(
        event_folder_id,
        &name,
        "application/json",
        app_properties(EVENT_ROLE, None),
        bytes,
    )?;
    Ok(())
}

fn new_revision(
    relative_path: &str,
    parent_revision_id: Option<String>,
    sha256: Option<String>,
    object_id: Option<String>,
    deleted: bool,
    device_id: &str,
) -> RemoteRevisionEvent {
    RemoteRevisionEvent {
        relative_path: relative_path.to_string(),
        revision_id: Uuid::new_v4().simple().to_string(),
        parent_revision_id,
        merge_parent_revision_ids: Vec::new(),
        sha256,
        object_id,
        deleted,
        device_id: device_id.to_string(),
        created_at: now_unix_seconds(),
    }
}

fn conflict_copy_path(root: &Path, relative_path: &str, revision_id: &str) -> PathBuf {
    let digest = Sha256::digest(relative_path.as_bytes());
    let short_path = hex_digest(digest);
    let short_revision = revision_id.chars().take(12).collect::<String>();
    let extension = Path::new(relative_path).extension()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty() && value.len() <= 12 && value.chars().all(|character| character.is_ascii_alphanumeric()))
        .unwrap_or("conflict");
    root.join("Conflicts").join(format!("{}-{}.remote.{}", &short_path[..12], short_revision, extension))
}

fn preserve_remote_conflict(
    session: &DriveSession,
    root: &Path,
    event: &RemoteRevisionEvent,
) -> Result<(), String> {
    if event.deleted {
        return Ok(());
    }
    let object_id = event.object_id.as_deref()
        .ok_or_else(|| "A conflict revision is missing its content object.".to_string())?;
    let sha256 = event.sha256.as_deref()
        .ok_or_else(|| "A conflict revision is missing its checksum.".to_string())?;
    let destination = conflict_copy_path(root, &event.relative_path, &event.revision_id);
    if !destination.exists() {
        session.download_verified(object_id, &destination, sha256)?;
    } else if sha256_path(&destination)? != sha256 {
        return Err("A conflict-copy filename already exists with different content. The existing file was not overwritten.".into());
    }
    Ok(())
}

/// Synchronizes the complete local library tree using immutable content objects
/// and revision events. Downloads are checksum-verified and atomically installed.
/// Concurrent edits are preserved as visible copies under the Conflicts folder;
/// the original local file is never silently overwritten.
pub fn sync_library(root: &Path, library_folder_id: &str) -> Result<DriveSyncSummary, String> {
    if !root.is_dir() {
        return Err("The local Shihab library folder is unavailable. Choose the library folder again.".into());
    }
    let session = DriveSession::new(library_folder_id)?;
    let event_folder_id = session.ensure_child_folder(library_folder_id, "_events", "events-folder")?;
    let object_folder_id = session.ensure_child_folder(library_folder_id, "_objects", "objects-folder")?;

    let mut state = load_state(root)?;
    let mut local_files = HashMap::new();
    collect_files(root, root, &mut local_files)?;
    let mut local_hashes = HashMap::new();
    for (relative, path) in &local_files {
        local_hashes.insert(relative.clone(), sha256_path(path)?);
    }

    let events = remote_events(&session, &event_folder_id)?;
    let remote_object_files = session.list_role_files(&object_folder_id, OBJECT_ROLE)?;
    let mut known_objects: HashMap<String, String> = remote_object_files.into_iter()
        .filter_map(|file| {
            let hash = file.app_properties.get("shihabHash").and_then(Value::as_str)?.to_string();
            Some((hash, file.id))
        }).collect();

    let mut all_paths: BTreeSet<String> = local_files.keys().cloned().collect();
    all_paths.extend(state.baselines.keys().cloned());
    all_paths.extend(events.iter().map(|event| event.relative_path.clone()));

    let mut uploaded_files = 0usize;
    let mut downloaded_files = 0usize;
    let mut deleted_files = 0usize;
    let mut conflicts = Vec::new();

    for relative_path in all_paths {
        crate::sync_engine::validate_relative_path(&relative_path)?;
        let local_path = root.join(PathBuf::from(&relative_path));
        let local_snapshot = match local_hashes.get(&relative_path) {
            Some(hash) => LocalFileSnapshot::Present { sha256: hash.clone() },
            None => LocalFileSnapshot::Missing,
        };
        let baseline = state.baselines.get(&relative_path);
        let decision = plan_file_sync(&relative_path, &local_snapshot, baseline, &events)?;

        match decision {
            SyncDecision::NoChange { .. } => {}
            SyncDecision::UploadLocal { parent_revision_id, sha256 } => {
                let path = local_files.get(&relative_path)
                    .ok_or_else(|| format!("The local file disappeared during sync: {relative_path}"))?;
                let object_id = ensure_object(&session, &object_folder_id, &sha256, path, &mut known_objects)?;
                let event = new_revision(
                    &relative_path, parent_revision_id, Some(sha256.clone()),
                    Some(object_id), false, &state.device_id,
                );
                publish_event(&session, &event_folder_id, &event)?;
                state.baselines.insert(relative_path, baseline_for(&event));
                uploaded_files += 1;
            }
            SyncDecision::UploadDelete { parent_revision_id } => {
                let event = new_revision(
                    &relative_path, Some(parent_revision_id), None, None, true, &state.device_id,
                );
                publish_event(&session, &event_folder_id, &event)?;
                state.baselines.insert(relative_path, baseline_for(&event));
                uploaded_files += 1;
            }
            SyncDecision::DownloadRemote { revision_id, object_id, sha256 } => {
                session.download_verified(&object_id, &local_path, &sha256)?;
                let event = events.iter().find(|event| event.revision_id == revision_id)
                    .ok_or_else(|| "A remote revision disappeared from the sync history.".to_string())?;
                state.baselines.insert(relative_path, baseline_for(event));
                downloaded_files += 1;
            }
            SyncDecision::DeleteLocal { revision_id } => {
                if local_path.is_file() {
                    fs::remove_file(&local_path)
                        .map_err(|error| format!("Could not apply a remote deletion to {relative_path}: {error}"))?;
                }
                let event = events.iter().find(|event| event.revision_id == revision_id)
                    .ok_or_else(|| "A remote deletion disappeared from the sync history.".to_string())?;
                state.baselines.insert(relative_path, baseline_for(event));
                deleted_files += 1;
            }
            SyncDecision::AdoptRemote { revision_id, .. } => {
                let event = events.iter().find(|event| event.revision_id == revision_id)
                    .ok_or_else(|| "A remote revision disappeared from the sync history.".to_string())?;
                state.baselines.insert(relative_path, baseline_for(event));
            }
            SyncDecision::Conflict { reason, local_sha256, remote_revision_ids } => {
                let event_set: HashSet<&str> = remote_revision_ids.iter().map(String::as_str).collect();
                for event in events.iter().filter(|event|
                    event.relative_path == relative_path && event_set.contains(event.revision_id.as_str())
                ) {
                    preserve_remote_conflict(&session, root, event)?;
                }
                conflicts.push(SyncConflictRecord {
                    relative_path,
                    reason: format!("{reason:?}"),
                    local_sha256,
                    remote_revision_ids,
                });
            }
        }
    }

    let synced_at = now_unix_seconds();
    state.conflicts = conflicts.clone();
    state.last_synced_at = Some(synced_at);
    save_state(root, &state)?;

    Ok(DriveSyncSummary {
        uploaded_files,
        downloaded_files,
        deleted_files,
        conflicts,
        synced_at,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn sync_state_is_local_and_gets_a_stable_device_id() {
        let directory = tempdir().unwrap();
        let first = load_state(directory.path()).unwrap();
        let mut saved = first.clone();
        save_state(directory.path(), &saved).unwrap();
        saved = load_state(directory.path()).unwrap();
        assert!(!first.device_id.is_empty());
        assert_eq!(saved.device_id, first.device_id);
    }

    #[test]
    fn local_scanner_ignores_only_internal_and_partial_files() {
        let directory = tempdir().unwrap();
        fs::create_dir_all(directory.path().join("documents/book")).unwrap();
        fs::write(directory.path().join("documents/book/original.pdf"), b"%PDF-test").unwrap();
        fs::write(directory.path().join(".shihab-sync-state.json"), b"{}").unwrap();
        fs::write(directory.path().join("documents/book/original.uploading"), b"partial").unwrap();
        let mut files = HashMap::new();
        collect_files(directory.path(), directory.path(), &mut files).unwrap();
        assert!(files.contains_key("documents/book/original.pdf"));
        assert!(!files.contains_key(SYNC_STATE_FILE));
        assert!(!files.contains_key("documents/book/original.uploading"));
    }

    #[test]
    fn conflict_copy_names_are_stable_and_do_not_reuse_user_file_names() {
        let root = Path::new("C:/Study/Shihab");
        let first = conflict_copy_path(root, "documents/book/original.pdf", "revision-123456");
        let second = conflict_copy_path(root, "documents/book/original.pdf", "revision-123456");
        assert_eq!(first, second);
        assert!(first.to_string_lossy().contains("Conflicts"));
        assert!(first.to_string_lossy().ends_with(".remote.pdf"));
    }

    #[test]
    fn sha256_reader_matches_known_digest() {
        let mut input = std::io::Cursor::new(b"abc".to_vec());
        assert_eq!(
            sha256_reader(&mut input).unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
