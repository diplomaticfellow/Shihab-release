import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";

export interface NativeLibraryDocument {
  id: string;
  name: string;
  addedAt: number;
}

export interface NativeStudyData {
  pins: unknown[];
  marks: unknown[];
  nextPinNumber: number;
}

export function isNativeDesktop(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function chooseNativeLibraryFolder(): Promise<string | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Choose your Study Lab library folder"
  });
  return typeof selected === "string" ? selected : null;
}

export function getNativeLibraryRoot(): Promise<string | null> {
  return invoke<string | null>("get_library_root");
}

export function setNativeLibraryRoot(path: string): Promise<string> {
  return invoke<string>("set_library_root", { path });
}

export function listNativeDocuments(): Promise<NativeLibraryDocument[]> {
  return invoke<NativeLibraryDocument[]>("list_library_documents");
}

async function blobBytes(blob: Blob): Promise<number[]> {
  return Array.from(new Uint8Array(await blob.arrayBuffer()));
}

export async function saveNativeDocument(
  name: string,
  original: Blob,
  readingCopy: Blob
): Promise<NativeLibraryDocument> {
  const [originalBytes, readingBytes] = await Promise.all([
    blobBytes(original),
    blobBytes(readingCopy)
  ]);
  return invoke<NativeLibraryDocument>("save_library_document", {
    name,
    originalBytes,
    readingBytes
  });
}

export async function readNativeDocumentPdf(
  id: string,
  kind: "original" | "reading" = "reading"
): Promise<Blob> {
  const bytes = await invoke<number[]>("read_library_pdf", { id, kind });
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}

export async function replaceNativeReadingCopy(id: string, readingCopy: Blob): Promise<void> {
  const readingBytes = Array.from(new Uint8Array(await readingCopy.arrayBuffer()));
  await invoke<void>("replace_library_reading_copy", { id, readingBytes });
}

export function loadNativeStudyData(id: string): Promise<NativeStudyData> {
  return invoke<NativeStudyData>("load_document_study_data", { id });
}

const pendingStudyWrites = new Map<string, Promise<void>>();

export function saveNativeStudyData(
  id: string,
  pins: unknown[],
  marks: unknown[],
  nextPinNumber: number
): Promise<void> {
  const previous = pendingStudyWrites.get(id) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(() => invoke<void>("save_document_study_data", {
    id,
    pins,
    marks,
    nextPinNumber
  }));
  pendingStudyWrites.set(id, next);
  void next.finally(() => {
    if (pendingStudyWrites.get(id) === next) pendingStudyWrites.delete(id);
  }).catch(() => undefined);
  return next;
}


export async function writeNativeStudyBackup(blob: Blob): Promise<boolean> {
  const path = await save({
    title: "Export Study Lab backup",
    defaultPath: "Study-Lab-Backup.studybackup",
    filters: [{ name: "Study Lab backup", extensions: ["studybackup"] }]
  });
  if (!path) return false;
  const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
  await invoke<void>("write_study_backup", { path, bytes });
  return true;
}


export function loadNativeNotes(): Promise<unknown[]> {
  return invoke<unknown[]>("load_library_notes");
}

const pendingNotesWrite = { current: Promise.resolve() as Promise<void> };

export function saveNativeNotes(notes: unknown[]): Promise<void> {
  const next = pendingNotesWrite.current.catch(() => undefined).then(() =>
    invoke<void>("save_library_notes", { notes })
  );
  pendingNotesWrite.current = next;
  return next;
}

export async function writeNativeMarkdownExport(fileName: string, content: string): Promise<boolean> {
  const path = await save({
    title: "Export Markdown note",
    defaultPath: fileName,
    filters: [{ name: "Markdown", extensions: ["md"] }]
  });
  if (!path) return false;
  await invoke<void>("write_markdown_export", { path, content });
  return true;
}
