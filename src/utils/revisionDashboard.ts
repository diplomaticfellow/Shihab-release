import type { StudyPin } from "./pinNotes.ts";
import type { PDFMark, PDFMarkSymbol } from "./pdfMarks.ts";

export interface LibraryRevisionEntry {
  id: string;
  kind: "mark" | "pin";
  fileId: string;
  fileName: string;
  page: number;
  updatedAt: number;
  markId?: string;
  symbol?: PDFMarkSymbol;
  pinId?: string;
  pinNumber?: number;
  title: string;
}

export function buildLibraryRevisionEntries(
  files: readonly { id: string; name: string }[],
  pinsByFile: Readonly<Record<string, readonly StudyPin[]>>,
  marksByFile: Readonly<Record<string, readonly PDFMark[]>>
): LibraryRevisionEntry[] {
  const entries: LibraryRevisionEntry[] = [];
  for (const file of files) {
    for (const mark of marksByFile[file.id] ?? []) {
      if (mark.type !== "symbol" || !mark.symbol) continue;
      entries.push({
        id: "mark:" + file.id + ":" + mark.id,
        kind: "mark",
        fileId: file.id,
        fileName: file.name,
        page: mark.page,
        updatedAt: mark.updatedAt,
        markId: mark.id,
        symbol: mark.symbol,
        title: ""
      });
    }
    for (const pin of pinsByFile[file.id] ?? []) {
      entries.push({
        id: "pin:" + file.id + ":" + pin.id,
        kind: "pin",
        fileId: file.id,
        fileName: file.name,
        page: pin.page,
        updatedAt: pin.updatedAt,
        pinId: pin.id,
        pinNumber: pin.number,
        title: pin.noteTitle.trim()
      });
    }
  }
  return entries.sort((a, b) =>
    b.updatedAt - a.updatedAt ||
    a.fileName.localeCompare(b.fileName) ||
    a.page - b.page ||
    a.id.localeCompare(b.id)
  );
}

export type LibraryRevisionFilter = "all" | "pins" | PDFMarkSymbol;

export function filterLibraryRevisionEntries(
  entries: readonly LibraryRevisionEntry[],
  filter: LibraryRevisionFilter,
  query: string
): LibraryRevisionEntry[] {
  const normalized = (query || "").normalize("NFKC").toLocaleLowerCase().trim();
  return entries.filter(entry => {
    if (filter === "pins" && entry.kind !== "pin") return false;
    if (filter !== "all" && filter !== "pins" && (entry.kind !== "mark" || entry.symbol !== filter)) return false;
    if (!normalized) return true;
    return (entry.fileName + " " + entry.title + " " + (entry.pinNumber ?? "") + " " + (entry.symbol ?? ""))
      .normalize("NFKC").toLocaleLowerCase().includes(normalized);
  });
}
