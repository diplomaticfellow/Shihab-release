import { invoke } from "@tauri-apps/api/core";
import type { PDFRangeSource } from "./pdfRangeSource";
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

const PDF_TRANSFER_CHUNK_SIZE = 512 * 1024;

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

export function deleteNativeDocument(id: string): Promise<void> {
  return invoke<void>("delete_library_document", { id });
}

export function isNativeReadingCopyCurrent(id: string): Promise<boolean> {
  return invoke<boolean>("is_library_reading_copy_current", { id });
}

async function sendBlobInChunks(id: string, kind: "original" | "reading", blob: Blob): Promise<void> {
  for (let offset = 0; offset < blob.size; offset += PDF_TRANSFER_CHUNK_SIZE) {
    const part = blob.slice(offset, Math.min(blob.size, offset + PDF_TRANSFER_CHUNK_SIZE));
    const bytes = new Uint8Array(await part.arrayBuffer());
    await invoke<void>("write_library_pdf_chunk", {
      id,
      kind,
      offset,
      bytes: Array.from(bytes)
    });
  }
}

export async function saveNativeDocument(
  name: string,
  original: Blob,
  readingCopy: Blob
): Promise<NativeLibraryDocument> {
  let id: string;
  try {
    id = await invoke<string>("begin_library_document_upload", { name });
  } catch (error) {
    throw new Error("Could not create the new document folder in the selected Shihab library. " +
      (error instanceof Error ? error.message : String(error)));
  }

  let saved: NativeLibraryDocument;
  try {
    await sendBlobInChunks(id, "original", original);
  } catch (error) {
    await invoke<void>("cancel_library_pdf_upload", { id, kind: "original" }).catch(() => undefined);
    throw new Error("Could not write the original PDF into the selected Shihab library. " +
      (error instanceof Error ? error.message : String(error)));
  }

  try {
    saved = await invoke<NativeLibraryDocument>("finish_library_document_upload", {
      id,
      name,
      expectedLength: original.size
    });
  } catch (error) {
    await invoke<void>("cancel_library_pdf_upload", { id, kind: "original" }).catch(() => undefined);
    throw new Error("Could not finalise the original PDF in the selected Shihab library. " +
      (error instanceof Error ? error.message : String(error)));
  }

  // A document is not considered imported until its normalized reading copy
  // has been written successfully. Preserve the original and roll back the
  // incomplete library entry if that second step fails.
  try {
    await replaceNativeReadingCopy(saved.id, readingCopy);
  } catch (error) {
    await deleteNativeDocument(saved.id).catch(cleanupError => {
      console.error("Could not clean up an incomplete PDF import.", cleanupError);
    });
    throw new Error("The original PDF was saved, but Shihab could not save the prepared reading copy. The incomplete library entry was rolled back. " +
      (error instanceof Error ? error.message : String(error)));
  }
  return saved;
}

/**
 * Open a native library PDF as a seekable byte-range source. The reader asks
 * for only the sections PDF.js needs instead of copying the complete file
 * across the Tauri IPC boundary.
 */
export async function getNativePdfRangeSource(
  id: string,
  kind: "original" | "reading" = "reading"
): Promise<PDFRangeSource> {
  const length = await invoke<number>("get_library_pdf_size", { id, kind });
  if (!Number.isSafeInteger(length) || length <= 0) {
    throw new Error("The stored PDF has an invalid file length.");
  }
  return {
    length,
    async readRange(begin, end) {
      if (!Number.isSafeInteger(begin) || !Number.isSafeInteger(end) || begin < 0 || end <= begin || end > length) {
        throw new RangeError("The requested PDF byte range is invalid.");
      }
      const buffer = await invoke<ArrayBuffer>("read_library_pdf_chunk", {
        id,
        kind,
        offset: begin,
        length: end - begin
      });
      const bytes = new Uint8Array(buffer);
      if (bytes.byteLength !== end - begin) {
        throw new Error("The library returned an incomplete PDF byte range.");
      }
      return bytes;
    }
  };
}

export async function readNativeDocumentPdf(
  id: string,
  kind: "original" | "reading" = "reading"
): Promise<Blob> {
  const chunks: BlobPart[] = [];
  const parallelReads = 4;
  let offset = 0;
  while (true) {
    // Bounded parallel reads cut IPC round trips for large PDFs without
    // materialising the entire file as one large JS number array.
    const offsets = Array.from({ length: parallelReads }, (_, index) =>
      offset + index * PDF_TRANSFER_CHUNK_SIZE
    );
    const batch = await Promise.all(offsets.map(chunkOffset =>
      invoke<number[]>("read_library_pdf_chunk", {
        id,
        kind,
        offset: chunkOffset,
        length: PDF_TRANSFER_CHUNK_SIZE
      })
    ));

    let finished = false;
    for (const bytes of batch) {
      if (!bytes.length) {
        finished = true;
        break;
      }
      const chunk = new Uint8Array(bytes);
      chunks.push(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer);
      offset += bytes.length;
      if (bytes.length < PDF_TRANSFER_CHUNK_SIZE) {
        finished = true;
        break;
      }
    }
    if (finished) break;
  }
  return new Blob(chunks, { type: "application/pdf" });
}

export async function replaceNativeReadingCopy(id: string, readingCopy: Blob): Promise<void> {
  await invoke<void>("begin_library_reading_copy_upload", { id });
  try {
    await sendBlobInChunks(id, "reading", readingCopy);
    await invoke<void>("finish_library_reading_copy_upload", {
      id,
      expectedLength: readingCopy.size
    });
  } catch (error) {
    await invoke<void>("cancel_library_pdf_upload", { id, kind: "reading" }).catch(() => undefined);
    throw error;
  }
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


export type NativeFolderKind = "pdf" | "note";

export function loadNativeFolderCollection(kind: NativeFolderKind): Promise<unknown> {
  return invoke<unknown>("load_library_folder_state", { kind });
}

const pendingFolderWrites = new Map<NativeFolderKind, Promise<void>>();

export function saveNativeFolderCollection(kind: NativeFolderKind, state: unknown): Promise<void> {
  const previous = pendingFolderWrites.get(kind) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(() =>
    invoke<void>("save_library_folder_state", { kind, state })
  );
  pendingFolderWrites.set(kind, next);
  void next.finally(() => {
    if (pendingFolderWrites.get(kind) === next) pendingFolderWrites.delete(kind);
  }).catch(() => undefined);
  return next;
}
