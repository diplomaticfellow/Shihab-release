import React, { useMemo, useRef, useState } from "react";
import { Minus, Plus, RotateCcw, ZoomIn } from "lucide-react";
import type { KnowledgeEdge, KnowledgeGraphData, KnowledgeNode, KnowledgeNodeType } from "../utils/knowledge";

export type GraphColours = Record<KnowledgeNodeType, string> & { tagOverrides?: Record<string, string> };
interface Props {
  data: KnowledgeGraphData;
  colours: GraphColours;
  onColoursChange: (colours: GraphColours) => void;
  onOpenNode: (node: KnowledgeNode) => void;
}

interface Point { x: number; y: number; }
const NODE_ORDER: KnowledgeNodeType[] = ["pdf", "pin", "text", "note", "tag"];
const NODE_LABELS: Record<KnowledgeNodeType, string> = {
  pdf: "PDFs", pin: "Numbered pins", text: "Text snippets", note: "Standalone notes", tag: "Tags"
};
const DEFAULT_COLOURS: GraphColours = {
  pdf: "#7294e8", pin: "#e0af68", text: "#9ece6a", note: "#f7768e", tag: "#bb9af7"
};

function hashAngle(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return (hash % 360) * Math.PI / 180;
}
function shortLabel(value: string, limit = 23): string {
  return value.length > limit ? value.slice(0, limit - 1) + "…" : value;
}

function layoutGraph(data: KnowledgeGraphData): Map<string, Point> {
  const positions = new Map<string, Point>();
  const tags = data.nodes.filter(node => node.type === "tag");
  const pdfs = data.nodes.filter(node => node.type === "pdf");
  const notes = data.nodes.filter(node => node.type === "pin" || node.type === "text" || node.type === "note");
  const center = { x: 500, y: 340 };

  tags.forEach((node, index) => {
    const angle = (Math.PI * 2 * index / Math.max(tags.length, 1)) - Math.PI / 2;
    const radius = 68 + Math.min(tags.length, 12) * 3;
    positions.set(node.id, { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
  });

  pdfs.forEach((node, index) => {
    const angle = (Math.PI * 2 * index / Math.max(pdfs.length, 1)) - Math.PI / 2;
    const radius = Math.min(292, 195 + Math.max(0, pdfs.length - 5) * 7);
    positions.set(node.id, { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
  });

  notes.forEach(node => {
    const documentId = data.edges.find(edge => edge.source === "pdf:" + node.fileId && edge.target === node.id)?.source;
    const pdfPoint = documentId ? positions.get(documentId) : undefined;
    const relatedTagPoints = data.edges
      .filter(edge => edge.source === node.id && edge.type === "tag")
      .map(edge => positions.get(edge.target))
      .filter((point): point is Point => Boolean(point));
    const seed = hashAngle(node.id);
    let anchor = pdfPoint || center;
    if (relatedTagPoints.length) {
      const tagCenter = relatedTagPoints.reduce((sum, point) => ({ x: sum.x + point.x / relatedTagPoints.length, y: sum.y + point.y / relatedTagPoints.length }), { x: 0, y: 0 });
      anchor = { x: anchor.x * .58 + tagCenter.x * .42, y: anchor.y * .58 + tagCenter.y * .42 };
    }
    const sameFile = notes.filter(item => item.fileId === node.fileId);
    const localIndex = Math.max(0, sameFile.findIndex(item => item.id === node.id));
    const offsetAngle = seed + localIndex * 2.399963;
    const radius = 25 + Math.sqrt(localIndex + 1) * 19;
    positions.set(node.id, {
      x: Math.max(28, Math.min(972, anchor.x + Math.cos(offsetAngle) * radius)),
      y: Math.max(28, Math.min(652, anchor.y + Math.sin(offsetAngle) * radius))
    });
  });
  return positions;
}

export function KnowledgeGraph({ data, colours, onColoursChange, onOpenNode }: Props) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [visible, setVisible] = useState<Record<KnowledgeNodeType, boolean>>({ pdf: true, pin: true, text: true, note: true, tag: true });
  const [query, setQuery] = useState("");
  const panStart = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null);

  const positions = useMemo(() => layoutGraph(data), [data]);
  const visibleNodes = useMemo(() => data.nodes.filter(node => {
    if (!visible[node.type]) return false;
    return !query || (node.label + " " + (node.subtitle || "")).toLocaleLowerCase().includes(query.toLocaleLowerCase());
  }), [data.nodes, visible, query]);
  const visibleIds = useMemo(() => new Set(visibleNodes.map(node => node.id)), [visibleNodes]);
  const edges = useMemo(() => data.edges.filter(edge => visibleIds.has(edge.source) && visibleIds.has(edge.target)), [data.edges, visibleIds]);
  const degree = useMemo(() => {
    const counts = new Map<string, number>();
    for (const edge of edges) {
      counts.set(edge.source, (counts.get(edge.source) || 0) + 1);
      counts.set(edge.target, (counts.get(edge.target) || 0) + 1);
    }
    return counts;
  }, [edges]);

  const handleWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    setZoom(value => Math.max(.45, Math.min(2.5, value * (event.deltaY < 0 ? 1.08 : .92))));
  };
  const startPan = (event: React.PointerEvent<SVGSVGElement>) => {
    if ((event.target as HTMLElement).closest("[data-graph-node]")) return;
    panStart.current = { x: event.clientX, y: event.clientY, originX: pan.x, originY: pan.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const movePan = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!panStart.current) return;
    const start = panStart.current;
    setPan({ x: start.originX + event.clientX - start.x, y: start.originY + event.clientY - start.y });
  };
  const stopPan = () => { panStart.current = null; };

  if (!data.nodes.length) return <div className="knowledge-graph-empty">Add some numbered notes, text snippets and tags to begin building your knowledge graph.</div>;

  return (
    <section className="knowledge-graph-panel">
      <div className="knowledge-graph-toolbar">
        <label className="knowledge-graph-search">
          <ZoomIn size={15}/>
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Filter graph nodes…"/>
        </label>
        <div className="knowledge-graph-zoom">
          <button type="button" title="Zoom out" onClick={() => setZoom(value => Math.max(.45, value / 1.15))}><Minus size={15}/></button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" title="Zoom in" onClick={() => setZoom(value => Math.min(2.5, value * 1.15))}><Plus size={15}/></button>
          <button type="button" title="Reset graph view" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}><RotateCcw size={14}/></button>
        </div>
      </div>
      <div className="knowledge-graph-layout">
        <div className="knowledge-graph-canvas">
          <svg viewBox="0 0 1000 700" role="img" aria-label="Interactive graph of PDFs, numbered pins, text snippets, standalone notes and tags"
            onWheel={handleWheel} onPointerDown={startPan} onPointerMove={movePan} onPointerUp={stopPan} onPointerCancel={stopPan}>
            <g transform={"translate(" + (pan.x + 500 * (1 - zoom)) + " " + (pan.y + 350 * (1 - zoom)) + ") scale(" + zoom + ")"}>
              {edges.map(edge => {
                const source = positions.get(edge.source), target = positions.get(edge.target);
                if (!source || !target) return null;
                return <line key={edge.id} x1={source.x} y1={source.y} x2={target.x} y2={target.y}
                  className={"knowledge-graph-edge edge-" + edge.type}/>;
              })}
              {visibleNodes.map(node => {
                const point = positions.get(node.id);
                if (!point) return null;
                const selectedColour = (node.type === "tag" && node.tag ? colours.tagOverrides?.[node.tag] : undefined) || colours[node.type] || DEFAULT_COLOURS[node.type];
                const radius = node.type === "tag" ? 11 + Math.min(8, (degree.get(node.id) || 0) * 1.2)
                  : node.type === "pdf" ? 10 : node.type === "note" ? 9 : 7.5;
                const highlighted = query && (node.label + " " + (node.subtitle || "")).toLocaleLowerCase().includes(query.toLocaleLowerCase());
                return <g key={node.id} data-graph-node role="button" tabIndex={0}
                  className="knowledge-graph-node" transform={"translate(" + point.x + " " + point.y + ")"}
                  onClick={() => onOpenNode(node)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpenNode(node); } }}>
                  <circle r={radius + 8} fill={selectedColour} opacity=".10"/>
                  <circle r={radius} fill={selectedColour} stroke={highlighted ? "#ffffff" : "#101522"} strokeWidth={highlighted ? 3 : 1.5}/>
                  <text y={radius + 16} textAnchor="middle" className="knowledge-graph-node-label">{shortLabel(node.label)}</text>
                  <title>{node.label + (node.subtitle ? " · " + node.subtitle : "")}</title>
                </g>;
              })}
            </g>
          </svg>
          <div className="knowledge-graph-hint">Scroll to zoom · Drag the background to pan · Select a node to open it</div>
        </div>
        <aside className="knowledge-graph-settings">
          <strong>Visible nodes</strong>
          {NODE_ORDER.map(type => <label key={type} className="graph-toggle-row">
            <input type="checkbox" checked={visible[type]} onChange={event => setVisible(current => ({ ...current, [type]: event.target.checked }))}/>
            <span className="graph-colour-dot" style={{ background: colours[type] }}/>{NODE_LABELS[type]}
            <small>{data.nodes.filter(node => node.type === type).length}</small>
          </label>)}
          <div className="graph-settings-divider"/>
          <strong>Group colours</strong>
          {NODE_ORDER.map(type => <label key={type} className="graph-colour-row">
            <span>{NODE_LABELS[type]}</span>
            <input type="color" value={colours[type] || DEFAULT_COLOURS[type]}
              onChange={event => onColoursChange({ ...colours, [type]: event.target.value })}/>
          </label>)}
          <details className="graph-tag-colour-settings">
            <summary>Individual tag colours</summary>
            {data.nodes.filter(node => node.type === "tag" && node.tag).map(node => (
              <label key={node.id} className="graph-colour-row">
                <span>{node.label}</span>
                <input type="color" value={colours.tagOverrides?.[node.tag!] || colours.tag}
                  onChange={event => onColoursChange({ ...colours, tagOverrides: { ...colours.tagOverrides, [node.tag!]: event.target.value } })}/>
              </label>
            ))}
          </details>
          <button type="button" className="graph-reset-colours" onClick={() => onColoursChange(DEFAULT_COLOURS)}>Reset colours</button>
        </aside>
      </div>
    </section>
  );
}
