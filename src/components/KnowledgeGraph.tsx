import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minus, Plus, RotateCcw, Search, X } from "lucide-react";
import type { KnowledgeGraphData, KnowledgeNode, KnowledgeNodeType } from "../utils/knowledge";
import { layoutKnowledgeGraph, relaxKnowledgeGraph, type GraphPoint } from "../utils/graphLayout";

export type GraphColours = Record<KnowledgeNodeType, string> & { tagOverrides?: Record<string, string> };
interface Props {
  data: KnowledgeGraphData;
  colours: GraphColours;
  onColoursChange: (colours: GraphColours) => void;
  onOpenNode: (node: KnowledgeNode) => void;
}
interface Camera { x: number; y: number; k: number; }
interface HoveredNode { node: KnowledgeNode; x: number; y: number; }
type GraphInteraction =
  | { kind: "pan"; pointerId: number; start: GraphPoint; camera: Camera; moved: boolean }
  | { kind: "node"; pointerId: number; nodeId: string; start: GraphPoint; origin: GraphPoint; moved: boolean };

const NODE_ORDER: KnowledgeNodeType[] = ["pdf", "pin", "text", "note", "tag"];
const NODE_LABELS: Record<KnowledgeNodeType, string> = {
  pdf: "PDFs", pin: "Numbered pins", text: "Text snippets", note: "Standalone notes", tag: "Tags"
};
const DEFAULT_COLOURS: GraphColours = {
  pdf: "#7294e8", pin: "#e0af68", text: "#9ece6a", note: "#f7768e", tag: "#bb9af7"
};
const CAMERA_KEY = "study-lab:knowledge-graph-camera:v2";
const POSITIONS_KEY = "study-lab:knowledge-graph-positions:v2";
const CLICK_SLOP = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
function readCamera(): Camera | null {
  try {
    const raw = localStorage.getItem(CAMERA_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Camera>;
    if (
      typeof value.x === "number" && Number.isFinite(value.x) &&
      typeof value.y === "number" && Number.isFinite(value.y) &&
      typeof value.k === "number" && Number.isFinite(value.k) && value.k > 0
    ) return { x: value.x, y: value.y, k: clamp(value.k, .12, 5) };
  } catch { /* Corrupt camera data is treated as a first visit. */ }
  return null;
}
function readPositions(): Map<string, GraphPoint> {
  try {
    const raw = localStorage.getItem(POSITIONS_KEY);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw) as Record<string, Partial<GraphPoint>>;
    const positions = new Map<string, GraphPoint>();
    for (const [id, point] of Object.entries(parsed)) {
      if (point && typeof point.x === "number" && Number.isFinite(point.x) &&
          typeof point.y === "number" && Number.isFinite(point.y)) {
        positions.set(id, { x: point.x, y: point.y });
      }
    }
    return positions;
  } catch { /* Rebuild a clean layout if the stored positions are invalid. */ }
  return new Map();
}
function persistPositions(positions: ReadonlyMap<string, GraphPoint>): void {
  try {
    const stored: Record<string, GraphPoint> = {};
    for (const [id, point] of positions) stored[id] = point;
    localStorage.setItem(POSITIONS_KEY, JSON.stringify(stored));
  } catch (error) { console.warn("Could not persist knowledge graph positions.", error); }
}
function persistCamera(camera: Camera): void {
  try { localStorage.setItem(CAMERA_KEY, JSON.stringify(camera)); }
  catch (error) { console.warn("Could not persist the knowledge graph camera.", error); }
}
function nodeRadius(node: KnowledgeNode, degree: number): number {
  if (node.type === "pdf") return 13;
  if (node.type === "tag") return 9 + Math.min(7, degree * .9);
  if (node.type === "note") return 9.5;
  if (node.type === "pin") return 8.5;
  return 7.5;
}
function nodeColour(node: KnowledgeNode, colours: GraphColours): string {
  if (node.type === "tag" && node.tag && colours.tagOverrides?.[node.tag]) return colours.tagOverrides[node.tag]!;
  return colours[node.type] || DEFAULT_COLOURS[node.type];
}
function rgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const expanded = clean.length === 3 ? clean.split("").map(value => value + value).join("") : clean;
  const value = Number.parseInt(expanded, 16);
  if (!Number.isFinite(value)) return "rgba(130,145,175," + alpha + ")";
  return "rgba(" + ((value >> 16) & 255) + "," + ((value >> 8) & 255) + "," + (value & 255) + "," + alpha + ")";
}
function shortLabel(value: string, max = 28): string {
  const label = value.replace(/\s+/g, " ").trim();
  return label.length > max ? label.slice(0, max - 1) + "…" : label;
}
function convexHull(points: GraphPoint[]): GraphPoint[] {
  if (points.length <= 2) return points;
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: GraphPoint, a: GraphPoint, b: GraphPoint) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: GraphPoint[] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: GraphPoint[] = [];
  for (let index = sorted.length - 1; index >= 0; index--) {
    const point = sorted[index]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}
function expandHull(points: GraphPoint[], padding: number): GraphPoint[] {
  if (!points.length) return [];
  const center = points.reduce((sum, point) => ({
    x: sum.x + point.x / points.length, y: sum.y + point.y / points.length
  }), { x: 0, y: 0 });
  return points.map(point => {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    const length = Math.hypot(dx, dy) || 1;
    return { x: point.x + dx / length * padding, y: point.y + dy / length * padding };
  });
}
function graphBounds(positions: ReadonlyMap<string, GraphPoint>) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of positions.values()) {
    minX = Math.min(minX, point.x); minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x); maxY = Math.max(maxY, point.y);
  }
  if (!Number.isFinite(minX)) return { minX: -100, minY: -100, maxX: 100, maxY: 100, centerX: 0, centerY: 0 };
  return { minX, minY, maxX, maxY, centerX: (minX + maxX) / 2, centerY: (minY + maxY) / 2 };
}

export function KnowledgeGraph({ data, colours, onColoursChange, onOpenNode }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const positionsRef = useRef<Map<string, GraphPoint>>(new Map());
  const cameraRef = useRef<Camera>({ x: 0, y: 0, k: 1 });
  const savedCameraRef = useRef<Camera | null>(readCamera());
  const cameraInitializedRef = useRef(false);
  const fitScaleRef = useRef(1);
  const interactionRef = useRef<GraphInteraction | null>(null);
  const drawRef = useRef<() => void>(() => undefined);
  const fitRef = useRef<() => void>(() => undefined);

  const [query, setQuery] = useState("");
  const [zoomPercent, setZoomPercent] = useState(100);
  const [hovered, setHovered] = useState<HoveredNode | null>(null);
  const [visible, setVisible] = useState<Record<KnowledgeNodeType, boolean>>({
    pdf: true, pin: true, text: true, note: true, tag: true
  });
  const [positionsVersion, setPositionsVersion] = useState(0);

  const layout = useMemo(() => layoutKnowledgeGraph(data, readPositions()), [data]);
  useEffect(() => {
    positionsRef.current = layout;
    persistPositions(layout);
    setPositionsVersion(value => value + 1);
  }, [layout]);

  const visibleNodes = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return data.nodes.filter(node => {
      if (!visible[node.type]) return false;
      return !normalized || (node.label + " " + (node.subtitle || "")).toLocaleLowerCase().includes(normalized);
    });
  }, [data.nodes, visible, query]);
  const visibleIds = useMemo(() => new Set(visibleNodes.map(node => node.id)), [visibleNodes]);
  useEffect(() => {
    if (hovered && !visibleIds.has(hovered.node.id)) setHovered(null);
  }, [hovered, visibleIds]);
  const visibleEdges = useMemo(
    () => data.edges.filter(edge => visibleIds.has(edge.source) && visibleIds.has(edge.target)),
    [data.edges, visibleIds]
  );
  const degree = useMemo(() => {
    const counts = new Map<string, number>();
    for (const edge of visibleEdges) {
      counts.set(edge.source, (counts.get(edge.source) || 0) + 1);
      counts.set(edge.target, (counts.get(edge.target) || 0) + 1);
    }
    return counts;
  }, [visibleEdges]);
  const visibleNodesRef = useRef(visibleNodes);
  visibleNodesRef.current = visibleNodes;

  const pickNodeAt = useCallback((screenX: number, screenY: number): KnowledgeNode | null => {
    const camera = cameraRef.current;
    const positions = positionsRef.current;
    let picked: KnowledgeNode | null = null;
    let bestDistance = Infinity;
    for (const node of visibleNodesRef.current) {
      const point = positions.get(node.id);
      if (!point) continue;
      const radius = nodeRadius(node, degree.get(node.id) || 0) * camera.k + 11;
      const x = point.x * camera.k + camera.x;
      const y = point.y * camera.k + camera.y;
      const distance = Math.hypot(screenX - x, screenY - y);
      if (distance <= radius && distance < bestDistance) {
        picked = node;
        bestDistance = distance;
      }
    }
    return picked;
  }, [degree]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (width <= 0 || height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = "#151a27";
    context.fillRect(0, 0, width, height);

    const camera = cameraRef.current;
    const spacing = 38;
    const offsetX = ((camera.x % spacing) + spacing) % spacing;
    const offsetY = ((camera.y % spacing) + spacing) % spacing;
    context.fillStyle = "rgba(150,166,202,.17)";
    for (let x = offsetX; x < width; x += spacing) {
      for (let y = offsetY; y < height; y += spacing) context.fillRect(x, y, 1.1, 1.1);
    }

    const positions = positionsRef.current;
    const hoverId = hovered?.node.id ?? null;
    const relativeZoom = camera.k / Math.max(.001, fitScaleRef.current);
    const labelAlpha = clamp((relativeZoom - .48) / .42, 0, 1);
    const clusterAlpha = 1 - labelAlpha;

    context.save();
    context.translate(camera.x, camera.y);
    context.scale(camera.k, camera.k);

    const visibleNodeIds = new Set(visibleNodes.map(node => node.id));
    const pdfNodes = data.nodes.filter(node => node.type === "pdf" && visibleNodeIds.has(node.id));
    const contained = new Map<string, GraphPoint[]>();
    for (const pdf of pdfNodes) {
      const point = positions.get(pdf.id);
      if (point) contained.set(pdf.id, [point]);
    }
    for (const edge of visibleEdges) {
      if (edge.type !== "contains" || !contained.has(edge.source)) continue;
      const point = positions.get(edge.target);
      if (point) contained.get(edge.source)!.push(point);
    }
    for (const pdf of pdfNodes) {
      const points = contained.get(pdf.id);
      if (!points || points.length < 2) continue;
      const hull = expandHull(convexHull(points), 34);
      if (hull.length < 3) continue;
      const colour = nodeColour(pdf, colours);
      context.beginPath();
      context.moveTo(hull[0]!.x, hull[0]!.y);
      for (let index = 1; index < hull.length; index++) context.lineTo(hull[index]!.x, hull[index]!.y);
      context.closePath();
      context.fillStyle = rgba(colour, .075);
      context.fill();
      context.strokeStyle = rgba(colour, .27);
      context.lineWidth = 1 / camera.k;
      context.setLineDash([7 / camera.k, 6 / camera.k]);
      context.stroke();
      context.setLineDash([]);
      if (clusterAlpha > .06) {
        const boundsMap = new Map(hull.map((point, index) => [String(index), point]));
        const bounds = graphBounds(boundsMap);
        context.globalAlpha = clusterAlpha;
        context.fillStyle = rgba(colour, .95);
        context.font = "600 " + (11 / camera.k) + "px Inter, system-ui, sans-serif";
        context.textAlign = "center";
        context.fillText(shortLabel(pdf.label, 46), bounds.centerX, bounds.minY - 8 / camera.k);
        context.globalAlpha = 1;
      }
    }

    for (const edge of visibleEdges) {
      const source = positions.get(edge.source), target = positions.get(edge.target);
      if (!source || !target) continue;
      const sourceNode = data.nodes.find(node => node.id === edge.source);
      const targetNode = data.nodes.find(node => node.id === edge.target);
      if (!sourceNode || !targetNode) continue;
      const sourceRadius = nodeRadius(sourceNode, degree.get(sourceNode.id) || 0);
      const targetRadius = nodeRadius(targetNode, degree.get(targetNode.id) || 0);
      const dx = target.x - source.x, dy = target.y - source.y;
      const distance = Math.hypot(dx, dy) || 1;
      const ux = dx / distance, uy = dy / distance;
      const x1 = source.x + ux * sourceRadius, y1 = source.y + uy * sourceRadius;
      const x2 = target.x - ux * targetRadius, y2 = target.y - uy * targetRadius;
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.lineWidth = (edge.type === "reference" ? 1.65 : 1.05) / camera.k;
      context.strokeStyle = edge.type === "tag" ? "rgba(187,154,247,.52)"
        : edge.type === "reference" ? "rgba(224,175,104,.82)" : "rgba(128,145,180,.34)";
      if (edge.type === "contains") context.setLineDash([3 / camera.k, 5 / camera.k]);
      else context.setLineDash([]);
      context.stroke();
      context.setLineDash([]);
      if (edge.type === "reference") {
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const length = 7 / camera.k;
        context.beginPath();
        context.moveTo(x2, y2);
        context.lineTo(x2 - Math.cos(angle - .48) * length, y2 - Math.sin(angle - .48) * length);
        context.lineTo(x2 - Math.cos(angle + .48) * length, y2 - Math.sin(angle + .48) * length);
        context.closePath();
        context.fillStyle = "rgba(224,175,104,.9)";
        context.fill();
      }
    }

    for (const node of visibleNodes) {
      const point = positions.get(node.id);
      if (!point) continue;
      const radius = nodeRadius(node, degree.get(node.id) || 0);
      const colour = nodeColour(node, colours);
      const isHovered = hoverId === node.id;
      const x = point.x, y = point.y;
      const glowRadius = radius * (isHovered ? 3.15 : 2.35);
      const glow = context.createRadialGradient(x, y, radius * .35, x, y, glowRadius);
      glow.addColorStop(0, rgba(colour, isHovered ? .42 : .17));
      glow.addColorStop(1, rgba(colour, 0));
      context.fillStyle = glow;
      context.beginPath();
      context.arc(x, y, glowRadius, 0, Math.PI * 2);
      context.fill();

      context.beginPath();
      if (node.type === "tag") {
        context.moveTo(x, y - radius);
        context.lineTo(x + radius, y);
        context.lineTo(x, y + radius);
        context.lineTo(x - radius, y);
        context.closePath();
      } else if (node.type === "text") {
        const side = radius * 1.55;
        context.rect(x - side / 2, y - side / 2, side, side);
      } else {
        context.arc(x, y, radius, 0, Math.PI * 2);
      }
      context.fillStyle = colour;
      context.fill();
      context.lineWidth = (isHovered ? 2.7 : 1.35) / camera.k;
      context.strokeStyle = isHovered ? "#ffffff" : "rgba(12,16,26,.92)";
      context.stroke();

      if (node.type === "pdf" || node.type === "note") {
        context.beginPath();
        context.arc(x, y, radius * .43, 0, Math.PI * 2);
        context.strokeStyle = "rgba(16,20,32,.78)";
        context.lineWidth = 1.4 / camera.k;
        context.stroke();
      }
      if (labelAlpha > .015 || isHovered) {
        context.globalAlpha = isHovered ? 1 : labelAlpha;
        context.font = (isHovered ? "600 " : "500 ") + (11 / camera.k) + "px Inter, system-ui, sans-serif";
        context.textAlign = "center";
        context.textBaseline = "top";
        context.fillStyle = isHovered ? "#ffffff" : "#d8e1f5";
        context.fillText(shortLabel(node.label, 32), x, y + radius + 7 / camera.k, 176 / camera.k);
        context.globalAlpha = 1;
      }
    }
    context.restore();
  }, [data, visibleNodes, visibleEdges, degree, colours, hovered]);

  drawRef.current = draw;
  useEffect(() => { draw(); }, [draw, positionsVersion]);

  const fitGraph = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (width <= 0 || height <= 0) return;
    const bounds = graphBounds(positionsRef.current);
    const graphWidth = Math.max(120, bounds.maxX - bounds.minX);
    const graphHeight = Math.max(120, bounds.maxY - bounds.minY);
    const k = clamp(Math.min((width - 112) / graphWidth, (height - 112) / graphHeight), .12, 2.6);
    fitScaleRef.current = k;
    const next = { x: width / 2 - bounds.centerX * k, y: height / 2 - bounds.centerY * k, k };
    cameraRef.current = next;
    setZoomPercent(Math.round(k * 100));
    persistCamera(next);
    drawRef.current();
    cameraInitializedRef.current = true;
  }, []);
  fitRef.current = fitGraph;

  const applyCamera = (next: Camera, persist = false) => {
    cameraRef.current = next;
    setZoomPercent(Math.round(next.k * 100));
    if (persist) persistCamera(next);
    drawRef.current();
  };
  const zoomAt = (screenX: number, screenY: number, multiplier: number) => {
    const current = cameraRef.current;
    const k = clamp(current.k * multiplier, .12, 5);
    const worldX = (screenX - current.x) / current.k;
    const worldY = (screenY - current.y) / current.k;
    applyCamera({ x: screenX - worldX * k, y: screenY - worldY * k, k }, true);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * dpr), pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      if (!cameraInitializedRef.current) {
        const saved = savedCameraRef.current;
        if (saved) {
          cameraRef.current = saved;
          const bounds = graphBounds(positionsRef.current);
          const fitWidth = Math.max(120, bounds.maxX - bounds.minX);
          const fitHeight = Math.max(120, bounds.maxY - bounds.minY);
          fitScaleRef.current = clamp(Math.min((width - 112) / fitWidth, (height - 112) / fitHeight), .12, 2.6);
          setZoomPercent(Math.round(saved.k * 100));
          cameraInitializedRef.current = true;
        } else fitRef.current();
      }
      drawRef.current();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    return () => observer.disconnect();
  }, []);

  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const multiplier = Math.exp(-event.deltaY * (event.deltaMode === 1 ? .04 : .0014));
    zoomAt(event.clientX - rect.left, event.clientY - rect.top, multiplier);
  };
  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const node = pickNodeAt(point.x, point.y);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (node) {
      const origin = positionsRef.current.get(node.id);
      if (!origin) return;
      interactionRef.current = {
        kind: "node", pointerId: event.pointerId, nodeId: node.id,
        start: point, origin: { ...origin }, moved: false
      };
      event.currentTarget.style.cursor = "grabbing";
      event.preventDefault();
      return;
    }
    interactionRef.current = {
      kind: "pan", pointerId: event.pointerId, start: point,
      camera: { ...cameraRef.current }, moved: false
    };
    event.currentTarget.style.cursor = "grabbing";
    setHovered(null);
  };
  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const interaction = interactionRef.current;
    if (interaction && interaction.pointerId === event.pointerId) {
      if (Math.hypot(point.x - interaction.start.x, point.y - interaction.start.y) > CLICK_SLOP) interaction.moved = true;
      if (interaction.kind === "pan") {
        applyCamera({
          ...interaction.camera,
          x: interaction.camera.x + point.x - interaction.start.x,
          y: interaction.camera.y + point.y - interaction.start.y
        });
      } else if (interaction.moved) {
        const camera = cameraRef.current;
        positionsRef.current.set(interaction.nodeId, {
          x: (point.x - camera.x) / camera.k,
          y: (point.y - camera.y) / camera.k
        });
        drawRef.current();
      }
      return;
    }
    const node = pickNodeAt(point.x, point.y);
    event.currentTarget.style.cursor = node ? "pointer" : "grab";
    setHovered(current => current?.node.id === node?.id
      ? current
      : node ? { node, x: point.x, y: point.y } : null);
  };
  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const interaction = interactionRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) return;
    interactionRef.current = null;
    event.currentTarget.style.cursor = "grab";
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* capture may already be gone */ }
    if (interaction.kind === "pan") {
      if (interaction.moved) persistCamera(cameraRef.current);
      return;
    }
    if (!interaction.moved) {
      const node = data.nodes.find(item => item.id === interaction.nodeId);
      if (node) onOpenNode(node);
      return;
    }
    positionsRef.current = relaxKnowledgeGraph(data, positionsRef.current, new Set([interaction.nodeId]), 22);
    persistPositions(positionsRef.current);
    setPositionsVersion(value => value + 1);
    drawRef.current();
  };
  const handlePointerCancel = (event: React.PointerEvent<HTMLCanvasElement>) => {
    interactionRef.current = null;
    event.currentTarget.style.cursor = "grab";
    drawRef.current();
  };
  const handlePointerLeave = () => {
    if (!interactionRef.current) setHovered(null);
  };
  const handleZoomIn = () => {
    const canvas = canvasRef.current;
    if (canvas) zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1.22);
  };
  const handleZoomOut = () => {
    const canvas = canvasRef.current;
    if (canvas) zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1 / 1.22);
  };
  const handleResetLayout = () => {
    try { localStorage.removeItem(POSITIONS_KEY); } catch { /* best effort */ }
    positionsRef.current = layoutKnowledgeGraph(data, new Map());
    persistPositions(positionsRef.current);
    setPositionsVersion(value => value + 1);
    fitRef.current();
  };

  if (!data.nodes.length) {
    return <div className="knowledge-graph-empty">Add numbered notes, PDF text snippets, standalone notes or tags to build your knowledge graph.</div>;
  }

  return (
    <section className="knowledge-graph-panel">
      <div className="knowledge-graph-toolbar">
        <label className="knowledge-graph-search">
          <Search size={15}/>
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search this graph…"/>
          {query && <button type="button" onClick={() => setQuery("")} title="Clear graph search" aria-label="Clear graph search"><X size={13}/></button>}
        </label>
        <div className="knowledge-graph-zoom">
          <button type="button" title="Zoom out" aria-label="Zoom out" onClick={handleZoomOut}><Minus size={15}/></button>
          <span>{zoomPercent}%</span>
          <button type="button" title="Zoom in" aria-label="Zoom in" onClick={handleZoomIn}><Plus size={15}/></button>
          <button type="button" title="Fit graph to view" aria-label="Fit graph to view" onClick={() => fitRef.current()}><Maximize2 size={14}/></button>
          <button type="button" title="Reset node layout" aria-label="Reset node layout" onClick={handleResetLayout}><RotateCcw size={14}/></button>
        </div>
      </div>
      <div className="knowledge-graph-layout">
        <div className="knowledge-graph-canvas">
          <canvas
            ref={canvasRef}
            className="knowledge-graph-surface"
            role="img"
            aria-label="Interactive knowledge graph. Drag the background to pan, scroll to zoom, drag a node to reposition it, and click a node to open it."
            tabIndex={0}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onPointerLeave={handlePointerLeave}
          />
          {hovered && (
            <div className="knowledge-graph-tooltip" style={{
              left: clamp(hovered.x + 15, 8, Math.max(8, (canvasRef.current?.clientWidth || 400) - 270)),
              top: clamp(hovered.y + 15, 8, Math.max(8, (canvasRef.current?.clientHeight || 400) - 92))
            }}>
              <span className="knowledge-graph-tooltip-type">{NODE_LABELS[hovered.node.type]}</span>
              <strong>{hovered.node.label}</strong>
              {hovered.node.subtitle && <small>{hovered.node.subtitle}</small>}
            </div>
          )}
          <div className="knowledge-graph-hint">Scroll to zoom · Drag background to pan · Drag nodes to arrange · Click to open</div>
        </div>
        <aside className="knowledge-graph-settings">
          <div className="knowledge-graph-settings-heading">
            <strong>Graph filters</strong>
            <span>{visibleNodes.length} / {data.nodes.length} nodes</span>
          </div>
          {NODE_ORDER.map(type => (
            <label key={type} className="graph-toggle-row">
              <input type="checkbox" checked={visible[type]} onChange={event => setVisible(current => ({ ...current, [type]: event.target.checked }))}/>
              <span className="graph-colour-dot" style={{ background: colours[type] || DEFAULT_COLOURS[type] }}/>
              {NODE_LABELS[type]}
              <small>{data.nodes.filter(node => node.type === type).length}</small>
            </label>
          ))}
          <div className="graph-settings-divider"/>
          <strong>Group colours</strong>
          {NODE_ORDER.map(type => (
            <label key={type} className="graph-colour-row">
              <span>{NODE_LABELS[type]}</span>
              <input type="color" value={colours[type] || DEFAULT_COLOURS[type]}
                onChange={event => onColoursChange({ ...colours, [type]: event.target.value })}/>
            </label>
          ))}
          <details className="graph-tag-colour-settings">
            <summary>Individual tag colours</summary>
            <div className="graph-tag-colour-list">
              {data.nodes.filter(node => node.type === "tag" && node.tag).map(node => (
                <label key={node.id} className="graph-colour-row">
                  <span>{node.label}</span>
                  <input type="color" value={colours.tagOverrides?.[node.tag!] || colours.tag || DEFAULT_COLOURS.tag}
                    onChange={event => onColoursChange({
                      ...colours, tagOverrides: { ...colours.tagOverrides, [node.tag!]: event.target.value }
                    })}/>
                </label>
              ))}
              {!data.nodes.some(node => node.type === "tag") && <small className="graph-no-tags">No tags to customise yet.</small>}
            </div>
          </details>
          <button type="button" className="graph-reset-colours" onClick={() => onColoursChange(DEFAULT_COLOURS)}>Reset colours</button>
          <div className="knowledge-graph-legend">
            <span><i className="contains"/>Belongs to PDF</span>
            <span><i className="tag"/>Uses tag</span>
            <span><i className="reference"/>Links to note or pin</span>
          </div>
        </aside>
      </div>
    </section>
  );
}

export default KnowledgeGraph;
