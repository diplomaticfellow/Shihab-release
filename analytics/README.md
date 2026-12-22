# Shihab analytics deployment notes

## Desktop anonymous heartbeat (optional)

The desktop app sends no telemetry unless the user explicitly enables **Share anonymous usage counts**. To enable the endpoint in a release build:

1. Create a Cloudflare D1 database.
2. Apply `schema.sql` to that database.
3. Replace the placeholder database ID in `wrangler.toml`.
4. Deploy the Worker from `analytics/cloudflare-worker` with Wrangler.
5. Set the build-time variable `VITE_SHIHAB_TELEMETRY_ENDPOINT` to the deployed Worker URL ending in `/heartbeat`.

Without that variable the desktop heartbeat is a no-op, even when the user has opted in. The Worker validates that requests contain exactly `installId`, `appVersion`, `os`, and `arch`. It stores a day-scoped hash of the random ID and the three platform/version fields in D1, not the raw ID. Review Cloudflare's platform privacy and retention terms before deploying.

The app version currently comes from the application version constant in `src/utils/telemetry.ts`; keep it aligned with `package.json` and `src-tauri/Cargo.toml` when releasing.

## GitHub Releases download snapshots

The workflow `.github/workflows/release-download-snapshots.yml` runs daily and can also be triggered manually. It replaces the rows for the current UTC date in `release-downloads.csv`, recording the cumulative `download_count` for every published release asset.

These counts are GitHub's cumulative asset download counters. They are not unique users, active installations, or verified people.

## Landing-site analytics

Cloudflare Web Analytics can be enabled separately for the Shihab landing site, including a Cloudflare Pages-hosted site. It does not require adding tracking to the desktop app. Disclose website analytics on the site itself and keep the desktop telemetry choice independent.
