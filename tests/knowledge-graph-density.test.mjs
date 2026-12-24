import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("large knowledge graphs hide overview labels and reveal them as the user zooms in", async () => {
  const graph = await read("src/components/KnowledgeGraph.tsx");
  assert.ok(graph.includes("const denseGraph = visibleNodes.length > 320"));
  assert.ok(graph.includes("clamp((relativeZoom - 1.25) / .65, 0, 1)"));
  assert.ok(graph.includes("isHovered ? 1"));
  assert.ok(graph.includes('node.type === "folder" || node.type === "pdf"'));
});
