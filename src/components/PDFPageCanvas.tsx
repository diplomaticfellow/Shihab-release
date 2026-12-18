import React, { useEffect, useRef, useState } from "react";
import { Check, Clock, Pencil, Trash2, X } from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist/types/src/display/api";
import type { NewPDFAnnotationInput, PDFAnnotation, PDFTextAnnotation } from "./pdfTypes";
import { formatTimestamp } from "./pdfTypes";

export type PDFToolMode = "select" | "highlight" | "underline" | "text";

interface PDFPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  containerWidth: number;
  zoom: number;
  defaultAspectRatio: number;
  activeTool: PDFToolMode;
  activeColor: string;
  annotations: PDFAnnotation[];
  currentLessonNumber: number;
  currentLessonTitle: string;
  liveSeconds: number;
  playerReady: boolean;
  onAddAnnotation: (input: NewPDFAnnotationInput) => void;
  onUpdateText: (
    id: string,
    updates: Partial<Pick<PDFTextAnnotation, "text" | "x" | "y" | "w" | "h" | "fontSize">>,
  ) => void;
  onDeleteAnnotation: (id: string) => void;
  onJumpToLectureTimestamp: (lessonNumber: number | undefined, seconds: number) => void;
  registerPageElement: (pageNumber: number, el: HTMLDivElement | null) => void;
}

type Point = { x: number; y: number };
type TextBoxRect = Point & { w: number; h: number };
type ResizeStart = {
  id: string;
  clientX: number;
  clientY: number;
  width: number;
  height: number;
  maxWidth: number;
  maxHeight: number;
};

export function PDFPageCanvas({
  pdfDoc,
  pageNumber,
  containerWidth,
  zoom,
  defaultAspectRatio,
  activeTool,
  activeColor,
  annotations,
  currentLessonNumber,
  currentLessonTitle,
  liveSeconds,
  playerReady,
  onAddAnnotation,
  onUpdateText,
  onDeleteAnnotation,
  onJumpToLectureTimestamp,
  registerPageElement,
}: PDFPageCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const [isNearViewport, setIsNearViewport] = useState(pageNumber <= 3);
  const [baseSize, setBaseSize] = useState<{ width: number; height: number } | null>(null);
  const [dragOrigin, setDragOrigin] = useState<Point | null>(null);
  const [dragCurrent, setDragCurrent] = useState<Point | null>(null);
  const [draftTextBox, setDraftTextBox] = useState<TextBoxRect | null>(null);
  const [draftText, setDraftText] = useState("");
  const [linkLectureTime, setLinkLectureTime] = useState(false);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [resizeStart, setResizeStart] = useState<ResizeStart | null>(null);
  const [resizePreview, setResizePreview] = useState<{ id: string; w: number; h: number } | null>(null);
  const [moveStart, setMoveStart] = useState<{ id: string; clientX: number; clientY: number; x: number; y: number; w: number; h: number } | null>(null);
  const [movePreview, setMovePreview] = useState<{ id: string; x: number; y: number } | null>(null);

  const targetCssWidth = Math.max(220, (containerWidth > 0 ? containerWidth - 24 : 360) * zoom);
  const cssWidth = targetCssWidth;
  const cssHeight = baseSize
    ? (baseSize.height / baseSize.width) * cssWidth
    : cssWidth * defaultAspectRatio;

  const textBoxes = annotations.filter((item): item is PDFTextAnnotation => item.type === "text");

  useEffect(() => {
    const selected = textBoxes.find((item) => item.id === selectedTextId);
    if (!selected) {
      setEditingTextId(null);
      return;
    }
    setEditText(selected.text);
  }, [selectedTextId, annotations]);

  useEffect(() => {
    const element = wrapperRef.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setIsNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setIsNearViewport(true);
      },
      { rootMargin: "700px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isNearViewport) return;
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    pdfDoc
      .getPage(pageNumber)
      .then((page) => {
        if (cancelled) return;
        const unscaled = page.getViewport({ scale: 1 });
        setBaseSize((previous) =>
          previous && previous.width === unscaled.width && previous.height === unscaled.height
            ? previous
            : { width: unscaled.width, height: unscaled.height },
        );

        const canvas = canvasRef.current;
        if (!canvas) return;
        const displayScale = targetCssWidth / unscaled.width;
        const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        const renderViewport = page.getViewport({ scale: displayScale * dpr });
        canvas.width = Math.max(1, Math.floor(renderViewport.width));
        canvas.height = Math.max(1, Math.floor(renderViewport.height));
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) return;
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvas,
          viewport: renderViewport,
          background: "#ffffff",
        });
        return renderTask.promise;
      })
      .catch((error: unknown) => {
        if (
          error &&
          typeof error === "object" &&
          "name" in error &&
          error.name === "RenderingCancelledException"
        ) return;
        if (!cancelled) console.error(`Failed to render PDF page ${pageNumber}:`, error);
      });

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // Ignore cancellation errors from rapidly changing pages or zoom.
      }
    };
  }, [pdfDoc, pageNumber, isNearViewport, targetCssWidth]);

  const getRelativeCoords = (clientX: number, clientY: number): Point => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0.5, y: 0.5 };
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (activeTool === "select") return;
    if ((event.target as HTMLElement).closest("[data-annot-ui]")) return;

    const point = getRelativeCoords(event.clientX, event.clientY);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is unavailable in jsdom and some touch browsers.
    }
    setDragOrigin(point);
    setDragCurrent(point);
    if (activeTool === "text") {
      setSelectedTextId(null);
      setDraftTextBox(null);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (moveStart) {
      const rect = overlayRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      setMovePreview({
        id: moveStart.id,
        x: Math.max(0, Math.min(1 - moveStart.w, moveStart.x + (event.clientX - moveStart.clientX) / rect.width)),
        y: Math.max(0, Math.min(1 - moveStart.h, moveStart.y + (event.clientY - moveStart.clientY) / rect.height)),
      });
      return;
    }
    if (resizeStart) {
      const rect = overlayRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const w = Math.max(0.12, Math.min(resizeStart.maxWidth, resizeStart.width + (event.clientX - resizeStart.clientX) / rect.width));
      const h = Math.max(0.06, Math.min(resizeStart.maxHeight, resizeStart.height + (event.clientY - resizeStart.clientY) / rect.height));
      setResizePreview({ id: resizeStart.id, w, h });
      return;
    }
    if (!dragOrigin || (activeTool !== "highlight" && activeTool !== "underline" && activeTool !== "text")) return;
    setDragCurrent(getRelativeCoords(event.clientX, event.clientY));
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (moveStart) {
      const rect = overlayRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        const x = Math.max(0, Math.min(0.92, moveStart.x + (event.clientX - moveStart.clientX) / rect.width));
        const y = Math.max(0, Math.min(0.95, moveStart.y + (event.clientY - moveStart.clientY) / rect.height));
        onUpdateText(moveStart.id, { x, y });
      }
      setMoveStart(null);
      setMovePreview(null);
      return;
    }
    if (resizeStart) {
      const rect = overlayRef.current?.getBoundingClientRect();
      let w = resizeStart.width;
      let h = resizeStart.height;
      if (rect && rect.width > 0 && rect.height > 0) {
        w = Math.max(
          0.12,
          Math.min(resizeStart.maxWidth, resizeStart.width + (event.clientX - resizeStart.clientX) / rect.width),
        );
        h = Math.max(
          0.06,
          Math.min(resizeStart.maxHeight, resizeStart.height + (event.clientY - resizeStart.clientY) / rect.height),
        );
      }
      onUpdateText(resizeStart.id, { w, h });
      setResizeStart(null);
      setResizePreview(null);
      return;
    }

    if (!dragOrigin) {
      setDragCurrent(null);
      return;
    }

    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore uncaptured pointer release.
    }

    const point = getRelativeCoords(event.clientX, event.clientY);
    if (activeTool === "highlight") {
      const x = Math.min(dragOrigin.x, point.x);
      const y = Math.min(dragOrigin.y, point.y);
      const w = Math.max(0.05, Math.abs(point.x - dragOrigin.x));
      const h = Math.max(0.024, Math.abs(point.y - dragOrigin.y));
      onAddAnnotation({
        type: "highlight",
        page: pageNumber,
        color: activeColor,
        x,
        y,
        w: Math.min(1 - x, w),
        h: Math.min(1 - y, h),
      });
    } else if (activeTool === "underline") {
      const x1 = Math.min(dragOrigin.x, point.x);
      const x2 = Math.max(x1 + 0.05, Math.max(dragOrigin.x, point.x));
      onAddAnnotation({
        type: "underline",
        page: pageNumber,
        color: activeColor,
        x1,
        y1: dragOrigin.y,
        x2: Math.min(1, x2),
        y2: dragOrigin.y,
      });
    } else if (activeTool === "text") {
      const rawW = Math.abs(point.x - dragOrigin.x);
      const rawH = Math.abs(point.y - dragOrigin.y);
      const w = Math.min(1, Math.max(0.28, rawW));
      const h = Math.min(1, Math.max(0.14, rawH));
      const x = Math.min(Math.min(dragOrigin.x, point.x), 1 - w);
      const y = Math.min(Math.min(dragOrigin.y, point.y), 1 - h);
      setDraftText("");
      setLinkLectureTime(false);
      setDraftTextBox({ x, y, w, h });
    }
    setDragOrigin(null);
    setDragCurrent(null);
  };

  const handleSaveTextBox = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draftTextBox || !draftText.trim()) return;
    onAddAnnotation({
      type: "text",
      page: pageNumber,
      color: activeColor,
      ...draftTextBox,
      fontSize: 11,
      text: draftText.trim(),
      lessonNumber: linkLectureTime ? currentLessonNumber : undefined,
      lessonTitle: linkLectureTime ? currentLessonTitle : undefined,
      lectureSeconds: linkLectureTime && playerReady ? liveSeconds : undefined,
      lectureTimestampFormatted:
        linkLectureTime && playerReady ? formatTimestamp(liveSeconds) : undefined,
    });
    setDraftTextBox(null);
    setDraftText("");
    setSelectedTextId(null);
  };

  const previewHighlight =
    dragOrigin && dragCurrent && activeTool === "highlight"
      ? {
          x: Math.min(dragOrigin.x, dragCurrent.x),
          y: Math.min(dragOrigin.y, dragCurrent.y),
          w: Math.max(0.03, Math.abs(dragCurrent.x - dragOrigin.x)),
          h: Math.max(0.02, Math.abs(dragCurrent.y - dragOrigin.y)),
        }
      : null;
  const previewUnderline =
    dragOrigin && dragCurrent && activeTool === "underline"
      ? {
          x1: Math.min(dragOrigin.x, dragCurrent.x),
          x2: Math.max(
            Math.min(dragOrigin.x, dragCurrent.x) + 0.03,
            Math.max(dragOrigin.x, dragCurrent.x),
          ),
          y: dragOrigin.y,
        }
      : null;
  const previewTextBox =
    dragOrigin && dragCurrent && activeTool === "text"
      ? {
          x: Math.min(dragOrigin.x, dragCurrent.x),
          y: Math.min(dragOrigin.y, dragCurrent.y),
          w: Math.abs(dragCurrent.x - dragOrigin.x),
          h: Math.abs(dragCurrent.y - dragOrigin.y),
        }
      : null;

  const highlights = annotations.filter((item) => item.type === "highlight");
  const underlines = annotations.filter((item) => item.type === "underline");

  const startMove = (event: React.PointerEvent<HTMLDivElement>, item: PDFTextAnnotation) => {
    if (activeTool !== "select" || editingTextId === item.id || (event.target as HTMLElement).closest("[data-annot-control]")) return;
    event.preventDefault();
    event.stopPropagation();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer capture fallback */ }
    setSelectedTextId(item.id);
    setMoveStart({ id: item.id, clientX: event.clientX, clientY: event.clientY, x: item.x, y: item.y, w: item.w, h: item.h });
    setMovePreview({ id: item.id, x: item.x, y: item.y });
  };

  const startResize = (event: React.PointerEvent<HTMLButtonElement>, item: PDFTextAnnotation) => {
    event.preventDefault();
    event.stopPropagation();
    const page = overlayRef.current?.getBoundingClientRect();
    if (!page || page.width <= 0 || page.height <= 0) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is not required for the mouse fallback.
    }
    setSelectedTextId(item.id);
    setResizeStart({
      id: item.id,
      clientX: event.clientX,
      clientY: event.clientY,
      width: item.w,
      height: item.h,
      maxWidth: Math.max(0.12, 1 - item.x),
      maxHeight: Math.max(0.06, 1 - item.y),
    });
    setResizePreview({ id: item.id, w: item.w, h: item.h });
  };

  return (
    <div
      data-page={pageNumber}
      data-darkreader-ignore
      ref={(element) => {
        wrapperRef.current = element;
        registerPageElement(pageNumber, element);
      }}
      style={{ width: `${cssWidth}px`, height: `${cssHeight}px` }}
      className="pdf-page-shell relative mx-auto bg-white shadow-lg flex-shrink-0 select-none"
    >
      <canvas
        ref={canvasRef}
        style={{
          width: `${cssWidth}px`,
          height: `${cssHeight}px`,
          display: "block",
          backgroundColor: "#ffffff",
          colorScheme: "light",
          filter: "none",
          mixBlendMode: "normal",
          forcedColorAdjust: "none",
        }}
        data-darkreader-inline-bgcolor="#ffffff"
        data-darkreader-ignore
      />

      <div
        ref={overlayRef}
        data-testid={`pdf-page-overlay-${pageNumber}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          setDragOrigin(null);
          setDragCurrent(null);
          setResizeStart(null);
          setResizePreview(null);
          setMoveStart(null);
          setMovePreview(null);
        }}
        style={{ touchAction: activeTool === "select" ? "auto" : "none" }}
        className={`absolute inset-0 ${
          "pointer-events-auto"
        } ${activeTool === "select" ? "cursor-default" : "cursor-crosshair"}`}
      >
        {highlights.map((item) => (
          <div
            key={item.id}
            style={{
              left: `${item.x * 100}%`,
              top: `${item.y * 100}%`,
              width: `${item.w * 100}%`,
              height: `${item.h * 100}%`,
              backgroundColor: item.color,
              opacity: 0.42,
              mixBlendMode: "multiply",
            }}
            className="absolute pointer-events-none"
          />
        ))}

        {(underlines.length > 0 || previewUnderline) && (
          <svg className="absolute inset-0 w-full h-full pointer-events-none">
            {underlines.map((line) => (
              <line
                key={line.id}
                x1={`${line.x1 * 100}%`}
                y1={`${line.y1 * 100}%`}
                x2={`${line.x2 * 100}%`}
                y2={`${line.y2 * 100}%`}
                stroke={line.color}
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            ))}
            {previewUnderline && (
              <line
                x1={`${previewUnderline.x1 * 100}%`}
                y1={`${previewUnderline.y * 100}%`}
                x2={`${previewUnderline.x2 * 100}%`}
                y2={`${previewUnderline.y * 100}%`}
                stroke={activeColor}
                strokeWidth={2.5}
                strokeDasharray="4 2"
              />
            )}
          </svg>
        )}

        {previewHighlight && (
          <div
            style={{
              left: `${previewHighlight.x * 100}%`,
              top: `${previewHighlight.y * 100}%`,
              width: `${previewHighlight.w * 100}%`,
              height: `${previewHighlight.h * 100}%`,
              backgroundColor: activeColor,
              opacity: 0.42,
            }}
            className="absolute pointer-events-none border border-[#0D0D0D]/40"
          />
        )}

        {previewTextBox && (
          <div
            style={{
              left: `${previewTextBox.x * 100}%`,
              top: `${previewTextBox.y * 100}%`,
              width: `${previewTextBox.w * 100}%`,
              height: `${previewTextBox.h * 100}%`,
              border: `1px dashed ${activeColor}`,
              background: "rgba(239,229,210,0.45)",
            }}
            className="absolute pointer-events-none"
          />
        )}

        {textBoxes.map((item) => {
          const selected = selectedTextId === item.id;
          const editing = editingTextId === item.id;
          const preview = resizePreview?.id === item.id ? resizePreview : null;
          const moved = movePreview?.id === item.id ? movePreview : null;
          return (
            <div
              key={item.id}
              data-annot-ui
              onPointerDown={(event) => startMove(event, item)}
              onClick={() => setSelectedTextId(item.id)}
              style={{
                left: `${(moved?.x ?? item.x) * 100}%`,
                top: `${(moved?.y ?? item.y) * 100}%`,
                width: `${(preview?.w ?? item.w) * 100}%`,
                height: `${(preview?.h ?? item.h) * 100}%`,
                border: `1.5px solid ${selected ? "#710912" : item.color}`,
                background: "rgba(239,229,210,0.96)",
                color: "#19130F",
                fontSize: `${(item.fontSize ?? 11) * zoom}px`,
              }}
              className={`absolute z-10 flex flex-col overflow-hidden shadow-sm pointer-events-auto ${activeTool === "select" ? "cursor-move" : ""} ${
                selected ? "ring-1 ring-[#C28D39]" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-1 px-1.5 py-0.5 border-b border-[#362822]/35 flex-shrink-0">
                <span className="text-[8px] font-body text-[#710912] uppercase tracking-[0.08em] truncate">
                  {item.lectureSeconds !== undefined
                    ? `L${item.lessonNumber ?? currentLessonNumber} · ${item.lectureTimestampFormatted ?? formatTimestamp(item.lectureSeconds)}`
                    : "Study note"}
                </span>
                <div className="flex items-center gap-1" data-annot-ui data-annot-control>
                  {item.lectureSeconds !== undefined && (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onJumpToLectureTimestamp(item.lessonNumber, item.lectureSeconds!);
                      }}
                      className="text-[#710912] text-[9px] font-body cursor-pointer"
                      title="Jump to linked lecture timestamp"
                    >
                      <Clock size={10} />
                    </button>
                  )}
                  {selected && (
                    <>
                      <div className="inline-flex items-center gap-0.5" data-annot-ui data-annot-control>
                        <button type="button" onClick={(event) => { event.stopPropagation(); onUpdateText(item.id, { fontSize: Math.max(7, (item.fontSize ?? 11) - 1) }); }} className="px-1 text-[10px] text-[#362822] hover:text-[#710912] cursor-pointer" aria-label="Decrease text size" title="Decrease text size">A−</button>
                        <span className="text-[8px] text-[#362822] tabular-nums">{item.fontSize ?? 11}px</span>
                        <button type="button" onClick={(event) => { event.stopPropagation(); onUpdateText(item.id, { fontSize: Math.min(36, (item.fontSize ?? 11) + 1) }); }} className="px-1 text-[10px] text-[#362822] hover:text-[#710912] cursor-pointer" aria-label="Increase text size" title="Increase text size">A+</button>
                      </div>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setEditingTextId(editing ? null : item.id);
                          setEditText(item.text);
                        }}
                        className="text-[#362822] hover:text-[#710912] cursor-pointer"
                        aria-label="Edit text box"
                        title="Edit text"
                      >
                        <Pencil size={10} />
                      </button>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onDeleteAnnotation(item.id);
                          setSelectedTextId(null);
                        }}
                        className="text-[#362822] hover:text-[#710912] cursor-pointer"
                        aria-label="Delete text box"
                        title="Delete text"
                      >
                        <Trash2 size={10} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {editing ? (
                <div className="flex-1 min-h-0 flex flex-col p-1">
                  <textarea
                    data-annot-ui
                    data-annot-control
                    value={editText}
                    onChange={(event) => setEditText(event.target.value)}
                    style={{ fontSize: `${(item.fontSize ?? 11) * zoom}px` }}
                    className={`w-full flex-1 min-h-0 resize-none bg-transparent text-[#19130F] text-[11px] leading-snug outline-none ${/[\u0600-\u06FF]/.test(editText) ? "font-arabic" : "font-body"}`}
                    aria-label="Edit text box content"
                  />
                  <div className="flex justify-end gap-1 pt-1">
                    <button type="button" onClick={() => setEditingTextId(null)} className="px-1.5 py-0.5 text-[9px] text-[#362822] cursor-pointer">Cancel</button>
                    <button
                      type="button"
                      onClick={() => {
                        if (editText.trim()) onUpdateText(item.id, { text: editText.trim() });
                        setEditingTextId(null);
                      }}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#710912] text-[#EFE5D2] text-[9px] cursor-pointer"
                    >
                      <Check size={9} /> Save
                    </button>
                  </div>
                </div>
              ) : (
                <p
                  className={`flex-1 min-h-0 px-1.5 py-1 text-[inherit] leading-snug whitespace-pre-wrap break-words overflow-hidden ${/[\u0600-\u06FF]/.test(item.text) ? "font-arabic" : "font-body"}`}
                  dir={/[\u0600-\u06FF]/.test(item.text) ? "rtl" : "auto"}
                >
                  {item.text}
                </p>
              )}

              {selected && (
                <button
                  type="button"
                  data-annot-ui
                  data-annot-control
                  onPointerDown={(event) => startResize(event, item)}
                  className="absolute right-0 bottom-0 w-3.5 h-3.5 border-l border-t border-[#710912] bg-[#C28D39] cursor-nwse-resize"
                  aria-label="Resize text box"
                  title="Drag to resize"
                />
              )}
            </div>
          );
        })}

        {draftTextBox && (
          <form
            data-annot-ui
            onSubmit={handleSaveTextBox}
            style={{
              left: `${draftTextBox.x * 100}%`,
              top: `${draftTextBox.y * 100}%`,
              width: `${Math.max(132, draftTextBox.w * cssWidth)}px`,
              height: `${Math.max(112, draftTextBox.h * cssHeight)}px`,
              maxWidth: `${Math.max(140, (1 - draftTextBox.x) * cssWidth)}px`,
            }}
            className="absolute z-20 flex flex-col bg-[#EFE5D2] border-2 border-[#C28D39] p-1.5 shadow-xl text-xs pointer-events-auto"
          >
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#362822]/35 flex-shrink-0">
              <span className="font-body text-[9px] uppercase tracking-[0.1em] text-[#710912]">Text box · p. {pageNumber}</span>
              <button type="button" onClick={() => setDraftTextBox(null)} className="text-[#362822] cursor-pointer" aria-label="Cancel text box">
                <X size={11} />
              </button>
            </div>
            <textarea
              autoFocus
              value={draftText}
              onChange={(event) => setDraftText(event.target.value)}
              placeholder="Write on the page..."
              dir={/[\u0600-\u06FF]/.test(draftText) ? "rtl" : "auto"}
              style={{ fontSize: `${11 * zoom}px` }}
              className={`w-full flex-1 min-h-0 resize-none bg-transparent text-[#19130F] placeholder-[#362822]/60 text-[11px] leading-snug outline-none py-1 ${/[\u0600-\u06FF]/.test(draftText) ? "font-arabic" : "font-body"}`}
            />
            {playerReady && (
              <label className="inline-flex items-center gap-1.5 text-[9px] font-body text-[#362822] cursor-pointer flex-shrink-0">
                <input type="checkbox" checked={linkLectureTime} onChange={(event) => setLinkLectureTime(event.target.checked)} className="accent-[#710912]" />
                <Clock size={10} className="text-[#710912]" />
                <span>Link L{currentLessonNumber} · {formatTimestamp(liveSeconds)}</span>
              </label>
            )}
            <div className="flex justify-end gap-1 pt-1 flex-shrink-0">
              <button type="button" onClick={() => setDraftTextBox(null)} className="px-1.5 py-0.5 border border-[#362822]/45 text-[9px] text-[#362822] cursor-pointer">Cancel</button>
              <button type="submit" disabled={!draftText.trim()} className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#710912] border border-[#710912] text-[#EFE5D2] text-[9px] disabled:opacity-40 cursor-pointer">
                <Check size={9} /> Save text
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
