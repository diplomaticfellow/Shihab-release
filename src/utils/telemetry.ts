import { isNativeDesktop, getNativeTelemetryEnvironment } from "./nativeLibrary";
import { loadStartupConfig, updateStartupConfig } from "./startupConfig";
import packageJson from "../../package.json";

const HEARTBEAT_INTERVAL_MS = 24 * 60 * 60 * 1000;
const APP_VERSION = packageJson.version;

function telemetryEndpoint(): string {
  return (import.meta.env.VITE_SHIHAB_TELEMETRY_ENDPOINT || "").trim();
}

/**
 * Optional, anonymous daily heartbeat. The request body is intentionally
 * restricted to four fields. No library content or account metadata is read.
 */
export async function sendDailyAnonymousHeartbeat(): Promise<void> {
  const config = loadStartupConfig();
  if (!isNativeDesktop() || !config.telemetryOptIn || !config.installId) return;
  const endpoint = telemetryEndpoint();
  if (!endpoint || !/^https:\/\//i.test(endpoint)) return;

  const now = Date.now();
  if (config.lastHeartbeatAt && now - config.lastHeartbeatAt < HEARTBEAT_INTERVAL_MS) return;

  // Record the attempt before networking so a failing endpoint cannot cause a
  // request storm on every launch. A later launch retries after the interval.
  updateStartupConfig({ lastHeartbeatAt: now });
  try {
    const environment = await getNativeTelemetryEnvironment();
    const payload = {
      installId: config.installId,
      appVersion: APP_VERSION,
      os: environment.os,
      arch: environment.arch
    };
    await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
      referrerPolicy: "no-referrer"
    });
  } catch {
    // Telemetry must never block startup or surface an error to the user.
  }
}
