import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import Underline from "@tiptap/extension-underline";
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, Heading1, Heading2, Heading3, Pilcrow,
  Quote, List, ListOrdered, Highlighter, Undo2, Redo2, Link2, Hash
} from "lucide-react";
import { NoteReferenceMark, PinReferenceMark, StudyTagMark, decoratePlainHashtags, plainTextToRichHtml } from "./knowledgeMarks";
import { normalizeTag, type PinReferenceOption, type TagSummary } from "../utils/knowledge";
import type { NoteReferenceOption } from "../utils/standaloneNotes";

interface Props {
  value: string;
  editable: boolean;
  onChange?: (html: string) => void;
  placeholder?: string;
  className?: string;
  compact?: boolean;
  showToolbar?: boolean;
  pinOptions?: readonly PinReferenceOption[];
  noteOptions?: readonly NoteReferenceOption[];
  tagOptions?: readonly TagSummary[];
  onOpenTag?: (tag: string) => void;
  onNavigatePinReference?: (pinId: string) => void;
  onNavigateNote?: (noteId: string) => void;
  onEditFinished?: () => void;
}

function normalizeRichText(value: string): string {
  if (!value) return "<p></p>";
  const html = /<\/?[a-z][\s\S]*>/i.test(value) ? value : plainTextToRichHtml(value);
  return decoratePlainHashtags(html);
}

function ToolbarButton({ title, active, onClick, children }: {
  title: string; active?: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return <button type="button" title={title} aria-label={title}
    className={active ? "rich-editor-tool active" : "rich-editor-tool"}
    onMouseDown={event => event.preventDefault()} onClick={onClick}>{children}</button>;
}

export function RichTextEditor({
  value, editable, onChange, placeholder, className = "", compact = false,
  showToolbar = true, pinOptions = [], noteOptions = [], onOpenTag, onNavigatePinReference, onNavigateNote, onEditFinished
}: Props) {
  type MentionKind = "pin" | "note" | "tag";
  type MentionState = { kind: MentionKind; query: string; from: number; to: number };
  type TagOption = TagSummary;
  type AutocompleteOption = PinReferenceOption | NoteReferenceOption | TagOption;

  const editorRef = useRef<Editor | null>(null);
  const mentionRef = useRef<MentionState | null>(null);
  const suggestionsRef = useRef<AutocompleteOption[]>([]);
  const mentionIndexRef = useRef(0);
  const chooseReferenceRef = useRef<((option: AutocompleteOption, kind: MentionKind) => void) | null>(null);
  const [mention, setMention] = useState<MentionState | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);

  const setActiveMention = useCallback((next: MentionState | null) => {
    mentionRef.current = next;
    mentionIndexRef.current = 0;
    setMention(next);
    setMentionIndex(0);
  }, []);

  const suggestions = useMemo<AutocompleteOption[]>(() => {
    if (!mention) return [];
    const rawQuery = mention.query.normalize("NFKC").toLocaleLowerCase();
    if (mention.kind === "pin") {
      return pinOptions.filter(option => !rawQuery || option.searchText.normalize("NFKC").toLocaleLowerCase().includes(rawQuery)).slice(0, 10);
    }
    if (mention.kind === "note") {
      return noteOptions.filter(option => !rawQuery || option.searchText.normalize("NFKC").toLocaleLowerCase().includes(rawQuery)).slice(0, 10);
    }
    const query = normalizeTag(mention.query);
    return tagOptions.filter(option => !query || option.normalized.includes(query) || normalizeTag(option.tag).includes(query)).slice(0, 12);
  }, [mention, pinOptions, noteOptions, tagOptions]);

  // Tiptap may retain the keyboard callback created when the editor instance
  // was first mounted. Keep its input state current independently of closures.
  mentionRef.current = mention;
  suggestionsRef.current = suggestions;
  mentionIndexRef.current = mentionIndex;

  const refreshMention = useCallback((current: Editor) => {
    if (!current.isEditable || !current.state.selection.empty) {
      setActiveMention(null);
      return;
    }
    const $from = current.state.selection.$from;
    if (!$from.parent.isTextblock) { setActiveMention(null); return; }
    const before = $from.parent.textBetween(0, $from.parentOffset, "\n", "\ufffc");
    const candidates: { kind: MentionKind; match: RegExpMatchArray; trigger: string }[] = [];
    const noteMatch = before.match(/\[\[([^\]\n]*)$/u);
    const pinMatch = before.match(/(?<![\p{L}\p{N}_])@([^@\n#]*)$/u);
    const tagMatch = before.match(/(?<![\p{L}\p{N}_#])#([\p{L}\p{N}\p{M}_/-]*)$/u);
    if (noteMatch) candidates.push({ kind: "note", match: noteMatch, trigger: "[[" });
    if (pinMatch) candidates.push({ kind: "pin", match: pinMatch, trigger: "@" });
    if (tagMatch) candidates.push({ kind: "tag", match: tagMatch, trigger: "#" });
    if (!candidates.length) { setActiveMention(null); return; }
    candidates.sort((left, right) =>
      (before.length - right.match[0].length) - (before.length - left.match[0].length)
    );
    const candidate = candidates[candidates.length - 1]!;
    const start = before.length - candidate.match[0].length;
    const next = {
      kind: candidate.kind,
      query: candidate.match[1] || "",
      from: $from.start() + start,
      to: $from.pos
    };
    const previous = mentionRef.current;
    if (!previous || previous.kind !== next.kind || previous.query !== next.query || previous.from !== next.from || previous.to !== next.to) {
      setActiveMention(next);
    }
  }, [setActiveMention]);

  const chooseReference = useCallback((option: AutocompleteOption, kind: MentionKind) => {
    const current = editorRef.current;
    const active = mentionRef.current;
    if (!current || !active || active.kind !== kind) return;

    let text: string;
    let mark: { type: string; attrs: Record<string, string> };
    if (kind === "pin") {
      const pin = option as PinReferenceOption;
      text = pin.label;
      mark = { type: "pinReference", attrs: { pinId: pin.id, fileId: pin.fileId, label: pin.label } };
    } else if (kind === "note") {
      const note = option as NoteReferenceOption;
      text = note.label;
      mark = { type: "noteReference", attrs: { noteId: note.id, label: note.label } };
    } else {
      const tag = option as TagOption;
      text = "#" + tag.tag;
      mark = { type: "studyTag", attrs: { tag: tag.tag } };
    }

    current.chain().focus().insertContentAt({ from: active.from, to: active.to }, {
      type: "text",
      text,
      marks: [mark]
    }).run();
    setActiveMention(null);
  }, [setActiveMention]);

  chooseReferenceRef.current = chooseReference;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Highlight.configure({ multicolor: false }),
      Underline,
      StudyTagMark,
      PinReferenceMark,
      NoteReferenceMark
    ],
    content: normalizeRichText(value),
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "rich-editor-content",
        dir: "auto",
        "data-placeholder": placeholder || "Write your note…"
      },
      handleKeyDown: (view, event) => {
        const activeMention = mentionRef.current;
        const activeSuggestions = suggestionsRef.current;
        if (activeMention) {
          if (event.key === "ArrowDown" && activeSuggestions.length) {
            event.preventDefault();
            const next = (mentionIndexRef.current + 1) % activeSuggestions.length;
            mentionIndexRef.current = next;
            setMentionIndex(next);
            return true;
          }
          if (event.key === "ArrowUp" && activeSuggestions.length) {
            event.preventDefault();
            const next = (mentionIndexRef.current - 1 + activeSuggestions.length) % activeSuggestions.length;
            mentionIndexRef.current = next;
            setMentionIndex(next);
            return true;
          }
          if ((event.key === "Enter" || event.key === "Tab") && activeSuggestions.length) {
            event.preventDefault();
            const selected = activeSuggestions[Math.max(0, Math.min(mentionIndexRef.current, activeSuggestions.length - 1))];
            if (selected) chooseReferenceRef.current?.(selected, activeMention.kind);
            return true;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            setActiveMention(null);
            return true;
          }
        }
        if (event.key === " " && view.state.selection.empty) {
          const $from = view.state.selection.$from;
          const before = $from.parent.isTextblock ? $from.parent.textBetween(0, $from.parentOffset, "\n", "\ufffc") : "";
          const match = before.match(/(?:^|\s)#([\p{L}\p{N}][\p{L}\p{N}\p{M}_/-]*)$/u);
          if (match) {
            const token = "#" + match[1]!;
            const from = $from.pos - token.length;
            const to = $from.pos;
            const markType = view.state.schema.marks.studyTag;
            if (markType) view.dispatch(view.state.tr.addMark(from, to, markType.create({ tag: match[1] })));
          }
          setActiveMention(null);
        }
        return false;
      },
      handleClick: (_view, _position, event) => {
        const target = event.target as HTMLElement;
        const tag = target.closest<HTMLElement>("[data-study-tag]")?.dataset.studyTag;
        if (tag && onOpenTag) { event.preventDefault(); onOpenTag(tag); return true; }
        const pinId = target.closest<HTMLElement>("[data-pin-ref]")?.dataset.pinRef;
        if (pinId && onNavigatePinReference) { event.preventDefault(); onNavigatePinReference(pinId); return true; }
        const noteId = target.closest<HTMLElement>("[data-note-ref]")?.dataset.noteRef;
        if (noteId && onNavigateNote) { event.preventDefault(); onNavigateNote(noteId); return true; }
        return false;
      }
    },
    onUpdate: ({ editor: current }) => {
      onChange?.(current.getHTML());
      refreshMention(current);
    },
    onSelectionUpdate: ({ editor: current }) => refreshMention(current)
  });

  useEffect(() => { editorRef.current = editor; }, [editor]);

  useEffect(() => {
    if (!editor) return;
    if (editor.isEditable !== editable) editor.setEditable(editable);
    if (!editable) setActiveMention(null);
  }, [editor, editable, setActiveMention]);

  useEffect(() => {
    if (!editor) return;
    const next = normalizeRichText(value);
    if (next !== editor.getHTML()) editor.commands.setContent(next, { emitUpdate: false });
  }, [editor, value]);

  if (!editor) return <div className={"rich-editor-loading " + className}/>;

  return (
    <div className={"rich-editor " + className + (editable ? " editable" : " readonly") + (compact ? " compact" : "")}
      onBlurCapture={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setActiveMention(null);
          onEditFinished?.();
        }
      }}>
      {editable && showToolbar && <div className="rich-editor-toolbar" role="toolbar" aria-label="Note formatting">
        <ToolbarButton title="Paragraph" active={editor.isActive("paragraph")} onClick={() => editor.chain().focus().setParagraph().run()}><Pilcrow size={15}/></ToolbarButton>
        <ToolbarButton title="Heading 1" active={editor.isActive("heading", { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}><Heading1 size={16}/></ToolbarButton>
        <ToolbarButton title="Heading 2" active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 size={16}/></ToolbarButton>
        <ToolbarButton title="Heading 3" active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 size={16}/></ToolbarButton>
        <span className="rich-editor-divider"/>
        <ToolbarButton title="Bold" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={15}/></ToolbarButton>
        <ToolbarButton title="Italic" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={15}/></ToolbarButton>
        <ToolbarButton title="Underline" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon size={15}/></ToolbarButton>
        <ToolbarButton title="Strikethrough" active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={15}/></ToolbarButton>
        <ToolbarButton title="Highlight" active={editor.isActive("highlight")} onClick={() => editor.chain().focus().toggleHighlight().run()}><Highlighter size={15}/></ToolbarButton>
        <ToolbarButton title="Quote" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote size={15}/></ToolbarButton>
        <span className="rich-editor-divider"/>
        <ToolbarButton title="Bulleted list" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}><List size={15}/></ToolbarButton>
        <ToolbarButton title="Numbered list" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={15}/></ToolbarButton>
        <span className="rich-editor-divider"/>
        <ToolbarButton title="Undo" onClick={() => editor.chain().focus().undo().run()}><Undo2 size={15}/></ToolbarButton>
        <ToolbarButton title="Redo" onClick={() => editor.chain().focus().redo().run()}><Redo2 size={15}/></ToolbarButton>
      </div>}
      <EditorContent editor={editor}/>
      {editable && mention && <div className={"pin-reference-suggestions" + (mention.kind === "tag" ? " tag-reference-suggestions" : "")}
        role="listbox" aria-label={mention.kind === "pin" ? "Link to a numbered pin" : mention.kind === "note" ? "Link to a standalone note" : "Choose an existing tag"}>
        <div className="pin-reference-suggestions-heading">
          {mention.kind === "tag" ? <Hash size={13}/> : <Link2 size={13}/>}
          {mention.kind === "pin" ? "Link to a numbered pin" : mention.kind === "note" ? "Link to a standalone note" : "Choose an existing tag"}
        </div>
        {suggestions.map((option, index) => <button type="button" role="option" aria-selected={index === mentionIndex}
          key={mention.kind === "tag" ? (option as TagOption).normalized : option.id}
          className={index === mentionIndex ? "pin-reference-option active" : "pin-reference-option"}
          onMouseDown={event => event.preventDefault()}
          onClick={() => chooseReference(option, mention.kind)}>
          {mention.kind === "tag" ? (
            <><strong>#{(option as TagOption).tag}</strong><small>{(option as TagOption).count} existing mention{(option as TagOption).count === 1 ? "" : "s"}</small></>
          ) : (
            <><strong>{mention.kind === "pin" ? (option as PinReferenceOption).label : (option as NoteReferenceOption).title}</strong>
              <small>{mention.kind === "pin" ? (option as PinReferenceOption).fileName + " · page " + (option as PinReferenceOption).page : (option as NoteReferenceOption).preview}</small></>
          )}
        </button>)}
        {!suggestions.length && <div className="pin-reference-empty">
          {mention.kind === "pin" ? "No numbered pins match. Create another pin first." : mention.kind === "note" ? "No standalone notes match this search." : "No existing tags match. Press Space to create this tag."}
        </div>}
      </div>}
    </div>
  );
}
