import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import Underline from "@tiptap/extension-underline";
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, Heading1, Heading2, Heading3, Pilcrow,
  Quote, List, ListOrdered, Highlighter, Undo2, Redo2, Link2
} from "lucide-react";
import { NoteReferenceMark, PinReferenceMark, StudyTagMark, decoratePlainHashtags, plainTextToRichHtml } from "./knowledgeMarks";
import type { PinReferenceOption } from "../utils/knowledge";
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
  const editorRef = useRef<Editor | null>(null);
  const [mention, setMention] = useState<{ kind: "pin" | "note"; query: string; from: number; to: number } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);

  const suggestions = useMemo(() => {
    if (!mention) return [];
    const query = mention.query.normalize("NFKC").toLocaleLowerCase();
    const options = mention.kind === "pin" ? pinOptions : noteOptions;
    return options.filter(option => !query || option.searchText.normalize("NFKC").toLocaleLowerCase().includes(query))
      .slice(0, 8);
  }, [mention, pinOptions, noteOptions]);

  const refreshMention = useCallback((current: Editor) => {
    if (!current.isEditable || !current.state.selection.empty) {
      setMention(null);
      return;
    }
    const $from = current.state.selection.$from;
    if (!$from.parent.isTextblock) { setMention(null); return; }
    const before = $from.parent.textBetween(0, $from.parentOffset, "\n", "\ufffc");
    const noteMatch = before.match(/\[\[([^\]\n]*)$/u);
    const pinMatch = before.match(/(?<![\p{L}\p{N}_])@([^@\n]*)$/u);
    const match = noteMatch || pinMatch;
    if (!match) { setMention(null); return; }
    const kind = noteMatch ? "note" : "pin";
    const trigger = noteMatch ? "[[" : "@";
    const triggerOffset = before.length - match[0].length + match[0].lastIndexOf(trigger);
    const next = { kind, query: match[1] || "", from: $from.start() + triggerOffset, to: $from.pos } as const;
    setMention(previous => previous && previous.kind === next.kind && previous.from === next.from && previous.to === next.to && previous.query === next.query ? previous : next);
    setMentionIndex(0);
  }, []);

  const chooseReference = useCallback((option: PinReferenceOption | NoteReferenceOption) => {
    const current = editorRef.current;
    if (!current || !mention) return;
    const isPin = mention.kind === "pin";
    const label = isPin ? (option as PinReferenceOption).label : (option as NoteReferenceOption).label;
    const mark = isPin
      ? { type: "pinReference", attrs: { pinId: option.id, fileId: (option as PinReferenceOption).fileId, label } }
      : { type: "noteReference", attrs: { noteId: option.id, label } };
    current.chain().focus().insertContentAt({ from: mention.from, to: mention.to }, {
      type: "text",
      text: label,
      marks: [mark]
    }).run();
    setMention(null);
    setMentionIndex(0);
  }, [mention]);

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
        if (mention && suggestions.length) {
          if (event.key === "ArrowDown") { event.preventDefault(); setMentionIndex(index => (index + 1) % suggestions.length); return true; }
          if (event.key === "ArrowUp") { event.preventDefault(); setMentionIndex(index => (index - 1 + suggestions.length) % suggestions.length); return true; }
          if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault();
            const option = suggestions[Math.max(0, Math.min(mentionIndex, suggestions.length - 1))];
            if (option) chooseReference(option);
            return true;
          }
          if (event.key === "Escape") { setMention(null); return true; }
        }
        if (event.key === " " && view.state.selection.empty) {
          const $from = view.state.selection.$from;
          const before = $from.parent.isTextblock ? $from.parent.textBetween(0, $from.parentOffset, "\n", "\ufffc") : "";
          const match = before.match(/(?:^|\s)#([\p{L}\p{N}][\p{L}\p{N}_/-]*)$/u);
          if (match) {
            const token = "#" + match[1]!;
            const from = $from.pos - token.length;
            const to = $from.pos;
            const markType = view.state.schema.marks.studyTag;
            if (markType) view.dispatch(view.state.tr.addMark(from, to, markType.create({ tag: match[1] })));
          }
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
    if (!editable) setMention(null);
  }, [editor, editable]);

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
          setMention(null);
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
      {editable && mention && suggestions.length > 0 && <div className="pin-reference-suggestions" role="listbox" aria-label={mention.kind === "pin" ? "Link to a numbered pin" : "Link to a standalone note"}>
        <div className="pin-reference-suggestions-heading"><Link2 size={13}/> {mention.kind === "pin" ? "Link to a numbered pin" : "Link to a standalone note"}</div>
        {suggestions.map((option, index) => <button type="button" role="option" aria-selected={index === mentionIndex}
          key={option.id} className={index === mentionIndex ? "pin-reference-option active" : "pin-reference-option"}
          onMouseDown={event => event.preventDefault()} onClick={() => chooseReference(option)}>
          <strong>{option.title}</strong><small>{mention.kind === "pin" ? (option as PinReferenceOption).fileName + " · page " + (option as PinReferenceOption).page : (option as NoteReferenceOption).preview}</small>
        </button>)}
      </div>}
    </div>
  );
}
