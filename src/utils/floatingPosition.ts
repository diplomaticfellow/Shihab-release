export interface FloatingAnchorRect { top: number; right: number; bottom: number; left: number; }
export interface FloatingPanelRect { width: number; height: number; }
export interface FloatingViewport { width: number; height: number; }
export interface FloatingPosition { top: number; left: number; width: number; }

/** Prefer below/right-aligned placement, flip above, then clamp to the viewport. */
export function computePopoverPosition(
  anchor: FloatingAnchorRect,
  panel: FloatingPanelRect,
  viewport: FloatingViewport,
  margin = 12,
  gap = 8
): FloatingPosition {
  const safeMargin = Math.max(0, margin);
  const safeGap = Math.max(0, gap);
  const availableWidth = Math.max(1, viewport.width - safeMargin * 2);
  const width = Math.min(Math.max(1, panel.width), availableWidth);
  const height = Math.min(Math.max(1, panel.height), Math.max(1, viewport.height - safeMargin * 2));
  const minimumLeft = safeMargin;
  const maximumLeft = Math.max(minimumLeft, viewport.width - width - safeMargin);
  const left = Math.min(maximumLeft, Math.max(minimumLeft, anchor.right - width));
  const belowTop = anchor.bottom + safeGap;
  const aboveTop = anchor.top - height - safeGap;
  const roomBelow = viewport.height - anchor.bottom - safeGap - safeMargin;
  const roomAbove = anchor.top - safeGap - safeMargin;
  const preferredTop = height <= roomBelow || roomBelow >= roomAbove ? belowTop : aboveTop;
  const maximumTop = Math.max(safeMargin, viewport.height - height - safeMargin);
  const top = Math.min(maximumTop, Math.max(safeMargin, preferredTop));
  return { top, left, width };
}
