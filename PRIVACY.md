# Shihab Privacy

Shihab is a local-first desktop application. A Shihab account is not required.

## Local library

In local mode, PDFs, reading copies, annotations, numbered pins, notes, folder organisation and study metadata are stored in the library folder selected by the user. Shihab does not upload local library content to a Shihab-operated server.

## Optional Google Drive

Google Drive is optional. When the user connects their own Google account and enables sync, Shihab stores the library's revisioned sync data and human-readable copies in that user's Google Drive. Google account credentials are stored locally through the operating system credential store. Google account details are used only for Drive connection metadata and are not sent to Shihab analytics.

## Optional anonymous usage heartbeat

The opt-in is off by default and can be disabled in Settings at any time. When enabled, Shihab attempts at most one heartbeat per 24 hours on application launch. The application request body contains exactly:

- `installId`: a random UUID generated on the device.
- `appVersion`: the Shihab application version.
- `os`: operating-system identifier.
- `arch`: processor architecture identifier.

The application does **not** send names, email addresses, Google account information, filenames, PDF contents or titles, annotations, notes, search terms, library paths, or document identifiers. Telemetry failures do not block startup. If no Cloudflare Worker endpoint is configured at build time, no heartbeat is sent.

The reference Worker in `analytics/cloudflare-worker` derives a date-scoped SHA-256 value from the random install ID and the UTC date, then stores only that daily value, the date, app version, OS and architecture in D1 for daily distinct-install counts. It does not persist the raw install ID, request body beyond those fields, or source IP address, and contains no request logging. Cloudflare necessarily processes network connection metadata to deliver requests; the Worker code does not read or store the connecting IP. Operators should review Cloudflare's own platform-level retention and privacy terms before deployment.

## Release and website metrics

The scheduled GitHub workflow snapshots aggregate download counts reported by the GitHub Releases API per release asset. These are cumulative download counters, not verified unique users. Cloudflare Web Analytics may be enabled separately on the Shihab landing site (including a Cloudflare Pages deployment). Website analytics are not embedded in the desktop application.

## User control

The user can use Shihab entirely offline in local mode, without sign-in, and with telemetry disabled. The app contains no mandatory telemetry, central Shihab account database, or automatic paid service.
