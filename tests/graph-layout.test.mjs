import test from "node:test";
import assert from "node:assert/strict";
import { layoutKnowledgeGraph, relaxKnowledgeGraph } from "../src/utils/graphLayout.ts";

const nodes = [
  { id: "pdf:a", type: "pdf", label: "Usul al-Thalatha.pdf" },
  { id: "pin:a1", type: "pin", label: "Pin 1" },
  { id: "pin:a2", type: "pin", label: "Pin 2" },
  { id: "tag:tawheed", type: "tag", label: "#Tawheed" },
  { id: "note:one", type: "note", label: "Meaning of worship" },
  { id: "pdf:b", type: "pdf", label: "Kashf al-Shubuhat.pdf" }
];
const edges = [
  { id: "a1", source: "pdf:a", target: "pin:a1", type: "contains" },
  { id: "a2", source: "pdf:a", target: "pin:a2", type: "contains" },
  { id: "a3", source: "pin:a1", target: "tag:tawheed", type: "tag" },
  { id: "a4", source: "note:one", target: "pin:a2", type: "reference" },
  { id: "a5", source: "pdf:b", target: "tag:tawheed", type: "contains" }
];
const data = { nodes, edges };

test("force-directed graph layout is deterministic for the same graph", () => {
  const first = layoutKnowledgeGraph(data);
  const second = layoutKnowledgeGraph(data);
  assert.deepEqual(Array.from(first.entries()), Array.from(second.entries()));
});

test("layout creates finite positions and draws connected ideas together", () => {
  const positions = layoutKnowledgeGraph(data);
  assert.equal(positions.size, nodes.length);
  for (const point of positions.values()) {
    assert.ok(Number.isFinite(point.x));
    assert.ok(Number.isFinite(point.y));
  }
  const pdf = positions.get("pdf:a"), pin = positions.get("pin:a1"), otherPdf = positions.get("pdf:b");
  assert.ok(pdf && pin && otherPdf);
  assert.ok(Math.hypot(pdf.x - pin.x, pdf.y - pin.y) < Math.hypot(pdf.x - otherPdf.x, pdf.y - otherPdf.y));
});

test("saved node positions are kept while new connected nodes are added", () => {
  const saved = new Map([["pdf:a", { x: 900, y: -320 }]]);
  const positions = layoutKnowledgeGraph(data, saved);
  assert.deepEqual(positions.get("pdf:a"), { x: 900, y: -320 });
  assert.ok(positions.get("pin:a1"));
  assert.ok(Math.hypot(positions.get("pin:a1").x - 900, positions.get("pin:a1").y + 320) < 400);
});

test("local settle keeps the dragged node pinned and retains all graph nodes", () => {
  const initial = layoutKnowledgeGraph(data);
  const dragged = new Map(initial);
  dragged.set("pin:a1", { x: 420, y: -210 });
  const relaxed = relaxKnowledgeGraph(data, dragged, new Set(["pin:a1"]), 18);
  assert.deepEqual(relaxed.get("pin:a1"), { x: 420, y: -210 });
  assert.equal(relaxed.size, nodes.length);
  for (const point of relaxed.values()) {
    assert.ok(Number.isFinite(point.x));
    assert.ok(Number.isFinite(point.y));
  }
});
