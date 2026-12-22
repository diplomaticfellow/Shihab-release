const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type"
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

async function dailyHash(day, installId) {
  const bytes = new TextEncoder().encode(day + ":" + installId);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: JSON_HEADERS });
    if (request.method !== "POST" || url.pathname !== "/heartbeat") return json({ error: "not_found" }, 404);

    const declaredLength = Number(request.headers.get("content-length") || 0);
    if (declaredLength > 2048) return json({ error: "payload_too_large" }, 413);

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const keys = body && typeof body === "object" ? Object.keys(body).sort() : [];
    const expected = ["arch", "appVersion", "installId", "os"];
    if (JSON.stringify(keys) !== JSON.stringify(expected)) return json({ error: "invalid_fields" }, 400);
    if (typeof body.installId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.installId)) {
      return json({ error: "invalid_install_id" }, 400);
    }
    for (const field of ["appVersion", "os", "arch"]) {
      if (typeof body[field] !== "string" || body[field].length < 1 || body[field].length > 40 || !/^[A-Za-z0-9._-]+$/.test(body[field])) {
        return json({ error: "invalid_" + field }, 400);
      }
    }
    if (!env.DB) return json({ error: "analytics_database_unavailable" }, 503);

    const utcDay = new Date().toISOString().slice(0, 10);
    const dailyInstallHash = await dailyHash(utcDay, body.installId);
    await env.DB.prepare(
      "INSERT INTO daily_heartbeats (utc_day, daily_install_hash, app_version, os, arch) VALUES (?, ?, ?, ?, ?) ON CONFLICT(utc_day, daily_install_hash) DO UPDATE SET app_version = excluded.app_version, os = excluded.os, arch = excluded.arch"
    ).bind(utcDay, dailyInstallHash, body.appVersion, body.os, body.arch).run();

    return json({ accepted: true });
  }
};
