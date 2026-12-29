import { LogicalPosition, LogicalSize } from "@tauri-apps/api/dpi";
import { currentMonitor, getCurrentWindow, primaryMonitor } from "@tauri-apps/api/window";
import { calculateStartupWindowFit } from "./windowLayoutMath";

/**
 * Fit and centre the first native window to the monitor's usable logical area.
 * This is deliberately shrink-only: it does not override a user's preference
 * for a smaller startup window and does not prevent later manual resizing.
 */
export async function fitNativeWindowToWorkArea(): Promise<void> {
  const margin = 16;
  try {
    const appWindow = getCurrentWindow();
    if (await appWindow.isMaximized() || await appWindow.isFullscreen()) return;

    const monitor = await currentMonitor() ?? await primaryMonitor();
    if (!monitor || !Number.isFinite(monitor.scaleFactor) || monitor.scaleFactor <= 0) return;

    const scaleFactor = monitor.scaleFactor;
    const workAreaSize = monitor.workArea.size.toLogical(scaleFactor);
    const workAreaPosition = monitor.workArea.position.toLogical(scaleFactor);
    const innerSize = (await appWindow.innerSize()).toLogical(scaleFactor);
    const outerSize = (await appWindow.outerSize()).toLogical(scaleFactor);
    const chromeHeight = Math.max(0, outerSize.height - innerSize.height);

    const fit = calculateStartupWindowFit(
      { width: innerSize.width, height: innerSize.height },
      {
        x: workAreaPosition.x,
        y: workAreaPosition.y,
        width: workAreaSize.width,
        height: workAreaSize.height
      },
      chromeHeight,
      margin
    );

    // Update minimum constraints first. The configured minimum can be larger
    // than the usable area of a scaled laptop display.
    await appWindow.setSizeConstraints({
      minWidth: fit.minWidth,
      minHeight: fit.minHeight
    });

    if (!fit.shouldResize) return;

    await appWindow.setSize(new LogicalSize(fit.width, fit.height));

    // Position against the outer frame after resizing, not the inner WebView.
    const fittedOuterSize = (await appWindow.outerSize()).toLogical(scaleFactor);
    const x = workAreaPosition.x + Math.max(margin, (workAreaSize.width - fittedOuterSize.width) / 2);
    const y = workAreaPosition.y + Math.max(margin, (workAreaSize.height - fittedOuterSize.height) / 2);
    await appWindow.setPosition(new LogicalPosition(x, y));
  } catch (error) {
    // A monitor query must never prevent Shihab from starting. Keep the
    // configured window if the platform refuses a startup sizing operation.
    console.warn("Could not automatically fit the Shihab window to this monitor.", error);
  }
}
