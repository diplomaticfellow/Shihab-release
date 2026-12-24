import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("large knowledge graphs hide overview labels and reveal them as the user zooms in", async () => {
  const graph = await read("src/components/KnowledgeGraph.tsx");
  assert.ok(graph.includes("const denseGraph = visibleNodes.length > 320"));
  assert.ok(graph.includes("clamp((relativeZoom - 1.25) / .65, 0, 1)"));
  assert.ok(graph.includes("isHovered ? 1"));
  assert.ok(graph.includes('node.type === "bookFolder" || node.type === "noteFolder" || node.type === "pdf"'));
});

test("book and notes folders are separate graph groups with distinct default colours", async () => {
  const graph = await read("src/components/KnowledgeGraph.tsx");
  const knowledge = await read("src/utils/knowledge.ts");
  assert.ok(knowledge.includes('type: scope === "pdf" ? "bookFolder" : "noteFolder"'));
  assert.ok(graph.includes('bookFolder: "#48E5F5"'));
  assert.ok(graph.includes('noteFolder: "#FF9F43"'));
  assert.ok(graph.includes('const NODE_ORDER: KnowledgeNodeType[] = ["bookFolder", "noteFolder"'));
  const palette = [...graph.matchAll(/(?:bookFolder|noteFolder|pdf|pin|text|note|tag): "(#[0-9A-Fa-f]{6})"/g)].map(match => match[1]);
  assert.equal(new Set(palette).size, 7, "each graph group must start with a distinct colour");
});
