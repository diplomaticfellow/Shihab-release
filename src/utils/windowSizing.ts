export interface LogicalWindowSize { width: number; height: number; }
export interface PhysicalScreenSize { width: number; height: number; }

/** Fit a preferred logical window size to the active physical monitor. */
export function fitLogicalWindowSize(
  preferred: LogicalWindowSize,
  monitor: PhysicalScreenSize,
  scaleFactor: number,
  minimum: LogicalWindowSize = { width: 520, height: 320 }
): LogicalWindowSize {
  const scale = Number.isFinite(scaleFactor) && scaleFactor > 0 ? scaleFactor : 1;
  const screenWidth = Math.max(1, monitor.width / scale);
  const screenHeight = Math.max(1, monitor.height / scale);
  const maximumWidth = Math.max(minimum.width, Math.floor(screenWidth * 0.94));
  const maximumHeight = Math.max(minimum.height, Math.floor(screenHeight * 0.84));
  const width = Number.isFinite(preferred.width) ? preferred.width : 1280;
  const height = Number.isFinite(preferred.height) ? preferred.height : 820;
  return {
    width: Math.max(minimum.width, Math.min(Math.round(width), maximumWidth)),
    height: Math.max(minimum.height, Math.min(Math.round(height), maximumHeight))
  };
}
