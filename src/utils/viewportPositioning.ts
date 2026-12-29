export interface ViewportAnchorRect {
  top: number;
  right: number;
  bottom: number;
}

export interface PopupSize {
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface ViewportPopupPosition {
  top: number;
  left: number;
  maxWidth: number;
  maxHeight: number;
  height: number;
  placement: "top" | "bottom";
}

/**
 * Place a popup next to its trigger without allowing it to escape the visible
 * WebView. Prefer below the trigger, flip above when that gives more room, and
 * clamp both axes for small windows and high display scaling.
 */
export function positionPopupWithinViewport(
  anchor: ViewportAnchorRect,
  popup: PopupSize,
  viewport: ViewportSize,
  gap = 8,
  margin = 8
): ViewportPopupPosition {
  const availableWidth = Math.max(0, viewport.width - margin * 2);
  const availableHeight = Math.max(0, viewport.height - margin * 2);
  const width = Math.min(Math.max(0, popup.width), availableWidth);
  const height = Math.min(Math.max(0, popup.height), availableHeight);
  const below = Math.max(0, viewport.height - anchor.bottom - gap - margin);
  const above = Math.max(0, anchor.top - gap - margin);
  const placement = below >= height || below >= above ? "bottom" : "top";
  const maxLeft = Math.max(margin, viewport.width - width - margin);
  const maxTop = Math.max(margin, viewport.height - height - margin);
  const left = Math.min(maxLeft, Math.max(margin, anchor.right - width));
  const preferredTop = placement === "bottom"
    ? anchor.bottom + gap
    : anchor.top - height - gap;
  const top = Math.min(maxTop, Math.max(margin, preferredTop));

  return {
    top,
    left,
    maxWidth: availableWidth,
    maxHeight: availableHeight,
    height,
    placement
  };
}
