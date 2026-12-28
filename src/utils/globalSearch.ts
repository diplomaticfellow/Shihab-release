import { normalizeSearchText } from "./pinNotes.ts";
import type { KnowledgeSource, TagSummary } from "./knowledge.ts";

export interface GlobalSearchPDF {
  id: string;
  name: string;
}

export interface GlobalSearchFolder {
  id: string;
  name: string;
  scope: "pdf" | "note";
}

export type GlobalSearchResult =
  | { id: string; kind: "pdf"; title: string; detail: string; fileId: string }
  | { id: string; kind: "page"; title: string; detail: string; fileId: string; page: number; snippet: string }
  | { id: string; kind: "page"; title: string; detail: string; fileId: string; page: number; snippet: string }
  | { id: string; kind: "pin" | "text"; title: string; detail: string; fileId: string; page: number; pinId?: string; markId?: string }
  | { id: string; kind: "note"; title: string; detail: string; noteId: string }
  | { id: string; kind: "tag"; title: string; detail: string; tag: string }
  | { id: string; kind: "folder"; title: string; detail: string; folderId: string; scope: "pdf" | "note" };

export function searchLibrary(
  query: string,
  files: readonly GlobalSearchPDF[],
  sources: readonly KnowledgeSource[],
  tags: readonly TagSummary[],
  folders: readonly GlobalSearchFolder[] = [],
  limit = 40
): GlobalSearchResult[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return [];

  const results: Array<GlobalSearchResult & { score: number }> = [];
  for (const file of files) {
    const name = normalizeSearchText(file.name);
    if (!name.includes(normalizedQuery)) continue;
    results.push({
      id: "pdf:" + file.id,
      kind: "pdf",
      title: file.name,
      detail: "PDF · Source document",
      fileId: file.id,
      score: name.startsWith(normalizedQuery) ? 120 : 90
    });
  }

  for (const source of sources) {
    const title = normalizeSearchText(source.title);
    const body = normalizeSearchText(source.plainText || source.content);
    const fileName = normalizeSearchText(source.fileName);
    if (!title.includes(normalizedQuery) && !body.includes(normalizedQuery) && !fileName.includes(normalizedQuery)) continue;

    const score = title.startsWith(normalizedQuery) ? 110
      : title.includes(normalizedQuery) ? 85
      : fileName.includes(normalizedQuery) ? 65
      : body.includes(normalizedQuery) ? 45 : 0;
    const detail = source.type === "note"
      ? "Standalone note"
      : (source.fileName || "PDF") + " · Page " + source.page + (source.type === "pin" ? " · Numbered pin" : " · PDF annotation");
    if (source.type === "note" && source.noteId) {
      results.push({ id: "note:" + source.noteId, kind: "note", title: source.title, detail, noteId: source.noteId, score });
    } else if (source.type === "pin" && source.pinId) {
      results.push({ id: "pin:" + source.pinId, kind: "pin", title: source.title, detail, fileId: source.fileId, page: source.page, pinId: source.pinId, score });
    } else if (source.type === "text" && source.markId) {
      results.push({ id: "text:" + source.markId, kind: "text", title: source.title, detail, fileId: source.fileId, page: source.page, markId: source.markId, score });
    }
  }

  for (const folder of folders) {
    const name = normalizeSearchText(folder.name);
    if (!name.includes(normalizedQuery)) continue;
    results.push({
      id: "folder:" + folder.scope + ":" + folder.id,
      kind: "folder",
      title: folder.name,
      detail: folder.scope === "pdf" ? "PDF folder" : "Notes folder",
      folderId: folder.id,
      scope: folder.scope,
      score: name.startsWith(normalizedQuery) ? 105 : 75
    });
  }

  for (const tag of tags) {
    if (!normalizeSearchText(tag.tag).includes(normalizedQuery)) continue;
    results.push({
      id: "tag:" + tag.normalized,
      kind: "tag",
      title: "#" + tag.tag,
      detail: tag.count + " tagged occurrence" + (tag.count === 1 ? "" : "s"),
      tag: tag.normalized,
      score: normalizeSearchText(tag.tag).startsWith(normalizedQuery) ? 80 : 60
    });
  }

  const deduplicated = new Map<string, GlobalSearchResult & { score: number }>();
  for (const result of results) {
    const current = deduplicated.get(result.id);
    if (!current || current.score < result.score) deduplicated.set(result.id, result);
  }
  return [...deduplicated.values()]
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, Math.max(1, Math.min(100, limit)))
    .map(({ score: _score, ...result }) => result);
}


export interface NativeIndexedSearchRow {
  id: string;
  kind: string;
  title: string;
  fileId: string | null;
  page: number | null;
  snippet: string;
}

export function mapNativeIndexedSearchResult(row: NativeIndexedSearchRow): GlobalSearchResult | null {
  const fileId = row.fileId || "";
  if (row.kind === "page" && fileId && row.page) {
    const snippet = row.snippet.trim();
    return {
      id: row.id,
      kind: "page",
      title: snippet ? snippet.slice(0, 120) : row.title,
      detail: row.title + " · Page " + row.page + " · PDF text",
      fileId,
      page: row.page,
      snippet
    };
  }
  if (row.kind === "pdf" && fileId) {
    return { id: "pdf:" + fileId, kind: "pdf", title: row.title, detail: "PDF · Source document", fileId };
  }
  if (row.kind === "note") {
    const noteId = row.id.replace(/^note:/, "");
    return { id: "note:" + noteId, kind: "note", title: row.title, detail: "Standalone note", noteId };
  }
  if (row.kind === "pin" && fileId && row.page) {
    const pinId = row.id.slice(row.id.lastIndexOf(":") + 1);
    return { id: "pin:" + pinId, kind: "pin", title: row.title,
      detail: row.title + " · Page " + row.page + " · Numbered pin", fileId, page: row.page, pinId };
  }
  if (row.kind === "text" && fileId && row.page) {
    const markId = row.id.slice(row.id.lastIndexOf(":") + 1);
    return { id: "text:" + markId, kind: "text", title: row.title,
      detail: row.title + " · Page " + row.page + " · PDF annotation", fileId, page: row.page, markId };
  }
  if (row.kind === "tag") {
    const tag = row.title.replace(/^#/, "");
    return { id: "tag:" + row.id.replace(/^tag:/, ""), kind: "tag", title: row.title, detail: "Tag", tag };
  }
  if (row.kind === "folder") {
    const match = row.id.match(/^folder:(pdf|note):(.+)$/);
    if (!match) return null;
    return { id: row.id, kind: "folder", title: row.title,
      detail: match[1] === "pdf" ? "PDF folder" : "Notes folder",
      folderId: match[2]!, scope: match[1] as "pdf" | "note" };
  }
  return null;
}
