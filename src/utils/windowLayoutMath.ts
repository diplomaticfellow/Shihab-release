export interface LogicalWindowSize {
  width: number;
  height: number;
}

export interface LogicalWorkArea extends LogicalWindowSize {
  x: number;
  y: number;
}

export interface StartupWindowFit {
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  shouldResize: boolean;
}

/**
 * Calculate an initial window size in logical pixels. The work area excludes
 * the taskbar/docks; chromeHeight accounts for the title bar and window frame.
 * A large display never causes the startup window to grow beyond its current
 * size. A small/high-DPI display can reduce the window and its minimum size.
 */
export function calculateStartupWindowFit(
  current: LogicalWindowSize,
  workArea: LogicalWorkArea,
  chromeHeight: number,
  margin = 16
): StartupWindowFit {
  const safeChrome = Math.max(0, Number.isFinite(chromeHeight) ? chromeHeight : 0);
  const availableWidth = Math.max(320, workArea.width - margin * 2);
  const availableHeight = Math.max(240, workArea.height - margin * 2 - safeChrome);
  const width = Math.max(320, Math.min(current.width, availableWidth));
  const height = Math.max(240, Math.min(current.height, availableHeight));

  return {
    width,
    height,
    minWidth: Math.min(480, width),
    minHeight: Math.min(280, height),
    shouldResize: width < current.width - 1 || height < current.height - 1
  };
}

