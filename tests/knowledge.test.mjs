import test from "node:test";
import assert from "node:assert/strict";
import { renameHashtagInPlainText } from "../src/components/knowledgeMarks.ts";
import {
  buildKnowledgeGraph,
  buildKnowledgeIndex,
  createPinReferenceOptions,
  extractHashtags,
  extractNoteReferenceIds,
  extractPinReferenceIds,
  normalizeTag
} from "../src/utils/knowledge.ts";
import { createNoteReferenceOptions, markdownFilename, richHtmlToMarkdown, searchStandaloneNotes } from "../src/utils/standaloneNotes.ts";
import { getDueRevisionItems, scheduleRevision } from "../src/utils/revisionSchedule.ts";

test("hashtags are extracted, case-insensitively normalized and unique per source", () => {
  assert.deepEqual(extractHashtags("<p>Explain #Tawheed and #Aqeedah, then revisit #Tawheed.</p>"), ["Tawheed", "Aqeedah"]);
  assert.equal(normalizeTag("Tawheed"), "tawheed");
});

test("hashtags work after punctuation and Arabic diacritics normalize to the same tag", () => {
  const tags = extractHashtags("Principle:#Tawheed, #العَقِيدَة and ##not-a-tag; C# is not a tag.");
  assert.deepEqual(tags, ["Tawheed", "العَقِيدَة"]);
  assert.equal(normalizeTag("العَقِيدَة"), normalizeTag("العقيدة"));
});

test("the knowledge index finds tags in numbered pin notes and PDF text annotations across PDFs", () => {
  const files = [{ id: "a", name: "Usul al-Thalatha.pdf" }, { id: "b", name: "Another book.pdf" }];
  const pins = {
    a: [{ id: "pin-a", type: "pin", page: 12, x: .3, y: .4, color: "#7aa2f7", number: 1, noteTitle: "First note", noteContent: "<p>Principle: #Tawheed</p>", createdAt: 1, updatedAt: 1 }],
    b: [{ id: "pin-b", type: "pin", page: 7, x: .5, y: .5, color: "#7aa2f7", number: 1, noteTitle: "Second note", noteContent: "<p>#Tawheed is mentioned again.</p>", createdAt: 1, updatedAt: 1 }]
  };
  const marks = {
    a: [],
    b: [{ id: "text-b", type: "text", page: 9, color: "#bb9af7", text: "A snippet about #Tawheed", textHtml: "<p>A snippet about <span data-study-tag=\"Tawheed\">#Tawheed</span></p>", createdAt: 1, updatedAt: 1 }]
  };
  const index = buildKnowledgeIndex(files, pins, marks);
  const tawheed = index.tags.find(tag => tag.normalized === "tawheed");
  assert.equal(tawheed?.count, 3);
  assert.deepEqual(new Set(index.occurrences.map(item => item.fileId)), new Set(["a", "b"]));
  assert.ok(index.occurrences.some(item => item.type === "text" && item.page === 9));
});

test("pin references are extracted from rich text and produce cross-note graph edges", () => {
  const files = [{ id: "a", name: "First.pdf" }, { id: "b", name: "Second.pdf" }];
  const pins = {
    a: [{ id: "pin-a", type: "pin", page: 2, x: .2, y: .2, color: "#7aa2f7", number: 1, noteTitle: "Source", noteContent: '<p>See <span data-pin-ref="pin-b" data-pin-file="b">@Pin 2</span></p>', createdAt: 1, updatedAt: 1 }],
    b: [{ id: "pin-b", type: "pin", page: 8, x: .3, y: .3, color: "#7aa2f7", number: 2, noteTitle: "Target", noteContent: "<p>#Tawheed</p>", createdAt: 1, updatedAt: 1 }]
  };
  const refs = extractPinReferenceIds(pins.a[0].noteContent);
  assert.deepEqual(refs, ["pin-b"]);
  const index = buildKnowledgeIndex(files, pins, { a: [], b: [] });
  const graph = buildKnowledgeGraph(files, pins, { a: [], b: [] }, index);
  assert.ok(graph.edges.some(edge => edge.type === "reference" && edge.source === "pin:a:pin-a" && edge.target === "pin:b:pin-b"));
  assert.ok(graph.edges.some(edge => edge.type === "tag" && edge.target === "tag:tawheed"));
});

test("pin reference suggestions include notes from the entire library", () => {
  const options = createPinReferenceOptions(
    [{ id: "a", name: "Usul al-Thalatha.pdf" }],
    { a: [{ id: "pin-a", type: "pin", page: 4, x: 0, y: 0, color: "#7aa2f7", number: 3, noteTitle: "Tawheed principle", noteContent: "", createdAt: 1, updatedAt: 1 }] }
  );
  assert.equal(options.length, 1);
  assert.match(options[0].label, /Pin 3/);
  assert.match(options[0].searchText, /Tawheed/);
  assert.match(options[0].searchText, /Pin 3/);
});


test("standalone notes contribute tags and cross-note references to the knowledge graph", () => {
  const notes = [
    { id: "note-a", title: "The meaning of Tawheed", content: '<p>#Tawheed connects to <span data-note-ref="note-b" data-note-label="Conditions of Tawheed">[[Conditions of Tawheed]]</span></p>', createdAt: 1, updatedAt: 1 },
    { id: "note-b", title: "Conditions of Tawheed", content: "<p>Seven conditions.</p>", createdAt: 1, updatedAt: 1 }
  ];
  assert.deepEqual(extractNoteReferenceIds(notes[0].content), ["note-b"]);
  const index = buildKnowledgeIndex([], {}, {}, notes);
  assert.ok(index.tags.some(tag => tag.normalized === "tawheed"));
  const graph = buildKnowledgeGraph([], {}, {}, index);
  assert.ok(graph.nodes.some(node => node.type === "note" && node.noteId === "note-a"));
  assert.ok(graph.edges.some(edge => edge.type === "reference" && edge.source === "note:note-a" && edge.target === "note:note-b"));
});


test("hashtag rename updates matching tags without touching embedded hashes", () => {
  assert.equal(
    renameHashtagInPlainText("Explain #Tawheed, #العَقِيدَة and C#.", "العقيدة", "Aqeedah"),
    "Explain #Tawheed, #Aqeedah and C#."
  );
  assert.equal(
    renameHashtagInPlainText("Use #Tawheed and #tawheed again", "Tawheed", "IslamicAqeedah"),
    "Use #IslamicAqeedah and #IslamicAqeedah again"
  );
});


test("standalone notes are searchable and provide wikilink suggestions", () => {
  const notes = [
    { id: "n1", title: "Tawheed", content: "<p>One worship.</p>", createdAt: 1, updatedAt: 1 },
    { id: "n2", title: "Shirk", content: "<p>Opposite of Tawheed.</p>", createdAt: 1, updatedAt: 1 }
  ];
  assert.deepEqual(searchStandaloneNotes(notes, "opposite").map(note => note.id), ["n2"]);
  const options = createNoteReferenceOptions(notes);
  assert.equal(options.length, 2);
  assert.equal(options.find(option => option.id === "n1")?.label, "[[Tawheed]]");
});


test("revision queue schedules marked passages with transparent Leitner intervals", () => {
  const mark = { id: "tick-1", type: "symbol", symbol: "tick", page: 10, color: "#e0af68", createdAt: 1, updatedAt: 1 };
  const files = [{ id: "book-a", name: "Usul al-Thalatha.pdf" }];
  const due = getDueRevisionItems(files, { "book-a": [mark] }, 1_000);
  assert.equal(due.length, 1);
  assert.equal(due[0].mark.id, "tick-1");

  const now = 10_000;
  const good = scheduleRevision(mark, "good", now);
  assert.equal(good.reviewStep, 1);
  assert.equal(good.reviewNextAt, now + 3 * 24 * 60 * 60 * 1000);
  assert.equal(getDueRevisionItems(files, { "book-a": [good] }, now).length, 0);

  const again = scheduleRevision(good, "again", now);
  assert.equal(again.reviewStep, 0);
  assert.equal(again.reviewNextAt, now + 10 * 60 * 1000);
  assert.equal(again.reviewCount, 2);
});


test("Markdown export sanitizes filenames and preserves readable plain-text content", () => {
  assert.equal(markdownFilename('Tawheed: "Principles"/Notes'), "Tawheed- - Principles--Notes.md");
  assert.equal(richHtmlToMarkdown("<p>#Tawheed &amp; Shirk</p>"), "#Tawheed & Shirk");
});
