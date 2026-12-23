export interface PinchPoint {
  x: number;
  y: number;
}

export const MIN_READER_ZOOM = 0.5;
export const MAX_READER_ZOOM = 4;

export function getPinchDistance(first: PinchPoint, second: PinchPoint): number {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

export function getPinchMidpoint(first: PinchPoint, second: PinchPoint): PinchPoint {
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2
  };
}

export function getPinchZoom(startZoom: number, startDistance: number, currentDistance: number): number {
  const safeStartZoom = Number.isFinite(startZoom)
    ? Math.min(MAX_READER_ZOOM, Math.max(MIN_READER_ZOOM, startZoom))
    : 1;
  if (!Number.isFinite(startDistance) || !Number.isFinite(currentDistance) || startDistance <= 0 || currentDistance <= 0) {
    return safeStartZoom;
  }
  return Math.min(
    MAX_READER_ZOOM,
    Math.max(MIN_READER_ZOOM, safeStartZoom * currentDistance / startDistance)
  );
}
