export interface StudyNote {
  id: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface NoteReferenceOption {
  id: string;
  title: string;
  label: string;
  preview: string;
  searchText: string;
}

export function createNoteReferenceOptions(notes: readonly StudyNote[]): NoteReferenceOption[] {
  return notes.map(note => {
    const preview = stripMarkup(note.content).slice(0, 120) || "Empty note";
    const title = note.title.trim() || "Untitled note";
    return {
      id: note.id,
      title,
      label: "[[" + title + "]]",
      preview,
      searchText: [title, preview, stripMarkup(note.content)].join(" ")
    };
  }).sort((a, b) => a.title.localeCompare(b.title));
}

export function searchStandaloneNotes(notes: readonly StudyNote[], query: string): StudyNote[] {
  const normalized = query.normalize("NFKC").toLocaleLowerCase().trim();
  if (!normalized) return [];
  return notes.filter(note => [note.title, stripMarkup(note.content)].join(" ")
    .normalize("NFKC").toLocaleLowerCase().includes(normalized))
    .sort((a, b) => a.title.localeCompare(b.title));
}

function stripMarkup(value: string): string {
  return (value || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ").trim();
}
