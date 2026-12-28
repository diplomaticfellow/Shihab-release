import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { collectLinkedGraphNodeIds, collectTopDegreeLabelIds, graphNodeLabelOpacity, shouldShowGraphNodeLabels } from "../src/utils/graphLayout.ts";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("non-folder labels stay hidden at fit/normal zoom and reveal only at close zoom", async () => {
  assert.equal(shouldShowGraphNodeLabels(.75, false), false);
  assert.equal(shouldShowGraphNodeLabels(1, false), false);
  assert.equal(shouldShowGraphNodeLabels(1.31, false), false);
  assert.equal(shouldShowGraphNodeLabels(1.32, false), true);
  assert.ok(graphNodeLabelOpacity(1.32, true) > 0);
  assert.equal(graphNodeLabelOpacity(1.8, true), 1);
  const graph = await read("src/components/KnowledgeGraph.tsx");
  assert.ok(graph.includes("topDegreeLabelIds.has(node.id)"));
  assert.ok(graph.includes("showFullLabel ? node.label : shortLabel(node.label, 32)"));
  assert.ok(graph.includes("|| isHovered || isConnected"));
});

test("node label hysteresis keeps labels visible while zooming out, then hides them below the lower threshold", () => {
  assert.equal(shouldShowGraphNodeLabels(1.2, true), true);
  assert.equal(shouldShowGraphNodeLabels(1.16, true), false);
  assert.equal(shouldShowGraphNodeLabels(1.2, false), false);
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


test("hide-unlinked filtering identifies only nodes participating in real edges", () => {
  const nodes = [{ id: "book" }, { id: "pin" }, { id: "topic" }, { id: "isolated" }];
  const edges = [{ source: "book", target: "pin" }, { source: "pin", target: "topic" }, { source: "missing", target: "book" }];
  assert.deepEqual([...collectLinkedGraphNodeIds(nodes, edges)].sort(), ["book", "pin", "topic"]);
});


test("overview labels are limited to high-degree nodes and skip colliding labels", () => {
  const degree = new Map([["hub-a", 8], ["hub-b", 6], ["hub-c", 4], ["hub-d", 2]]);
  const positions = new Map([
    ["hub-a", { x: 0, y: 0 }],
    ["hub-b", { x: 60, y: 0 }],
    ["hub-c", { x: 260, y: 0 }],
    ["hub-d", { x: 520, y: 0 }]
  ]);
  assert.deepEqual([...collectTopDegreeLabelIds(degree, positions)], ["hub-a", "hub-c", "hub-d"]);
});
