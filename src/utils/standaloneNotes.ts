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


export function richHtmlToMarkdown(html: string): string {
  if (typeof DOMParser === "undefined") {
    return (html || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ")
      .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
      .replace(/\\s+/g, " ").trim();
  }
  const document = new DOMParser().parseFromString(html || "", "text/html");

  const render = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || "";
    if (!(node instanceof HTMLElement)) return Array.from(node.childNodes).map(render).join("");
    const children = Array.from(node.childNodes).map(render).join("");
    switch (node.tagName) {
      case "BR": return "\\n";
      case "H1": return "# " + children.trim() + "\\n\\n";
      case "H2": return "## " + children.trim() + "\\n\\n";
      case "H3": return "### " + children.trim() + "\\n\\n";
      case "P": return children.trim() ? children.trim() + "\\n\\n" : "";
      case "STRONG": case "B": return "**" + children + "**";
      case "EM": case "I": return "*" + children + "*";
      case "S": case "DEL": return "~~" + children + "~~";
      case "BLOCKQUOTE": return children.trim().split("\\n").map(line => line ? "> " + line : ">").join("\\n") + "\\n\\n";
      case "CODE": return "`" + children.replace(/`/g, "\\\\`") + "`";
      case "PRE": return "```\\n" + node.textContent + "\\n```\\n\\n";
      case "UL": return Array.from(node.children).filter(child => child.tagName === "LI")
        .map(child => "- " + Array.from(child.childNodes).map(render).join("").trim().replace(/\\n/g, "\\n  ") + "\\n")
        .join("") + "\\n";
      case "OL": return Array.from(node.children).filter(child => child.tagName === "LI")
        .map((child, index) => (index + 1) + ". " + Array.from(child.childNodes).map(render).join("").trim().replace(/\\n/g, "\\n   ") + "\\n")
        .join("") + "\\n";
      case "LI": return children;
      case "SPAN":
        if (node.hasAttribute("data-note-ref")) return node.dataset.noteLabel || "[[" + children + "]]";
        if (node.hasAttribute("data-pin-ref")) return children;
        return children;
      default: return children;
    }
  };

  return Array.from(document.body.childNodes).map(render).join("")
    .replace(/[ \\t]+\\n/g, "\\n")
    .replace(/\\n{3,}/g, "\\n\\n")
    .trim() + "\\n";
}

export function markdownFilename(title: string): string {
  const safe = (title || "Untitled note").normalize("NFKC")
    .replace(/[<>:"/\\\\|?*\\x00-\\x1F]/g, "-")
    .replace(/\\s+/g, " ").trim();
  return (safe || "Untitled note").slice(0, 100) + ".md";
}
