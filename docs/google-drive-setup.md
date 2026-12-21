# Google Drive integration plan and owner setup

**Status: not implemented.** The current Windows build supports local libraries only. The first-run screen shows Google Drive as unavailable and does not upload files. Do not enable a Drive choice until the OAuth flow, sync engine, conflict recovery and physical acceptance tests are complete.

## Product contract

- Local mode remains account-free. It must never show a login wall.
- Google sign-in is requested only after a user explicitly chooses Google Drive.
- A Drive library belongs to the user's Google account. Shihab does not host PDFs, notes, extracted text, annotations or backups.
- A user can disconnect Drive. The app must explain that disconnecting removes the local authorization tokens, not the user's Drive library.
- No central Shihab user database, mandatory telemetry, or analytics transmission of library contents.

## OAuth design

Use a Google OAuth **Desktop application** client. Start authorization from the Windows app, open the system browser, and receive the response through a loopback redirect on 127.0.0.1. Generate a fresh PKCE verifier and S256 challenge for every authorization attempt; verify the returned state before exchanging the authorization code.

A desktop OAuth client is a public client. Its client ID is configuration, not a secret. Never package, request, log or depend on the client secret shown by Google Cloud for a desktop client. Do not use an embedded webview for the Google consent page.

Request only this Drive scope initially:

`https://www.googleapis.com/auth/drive.file`

The v1 app should create a visible folder named `Shihab Library` in the user's Drive and manage only the files it creates inside that folder. Do not ask for the broad `drive` scope. If the product later needs users to pick an existing Drive folder, use the Google Picker flow and review the scope and consent implications before implementing it.

Keep access tokens in memory where practical. Store refresh tokens in Windows-protected credential storage (DPAPI / Windows Credential Manager); never in plaintext application settings, the library folder, logs, crash reports or exported backups. Reconnect after revocation or an invalid refresh token. Disconnect must clear the locally stored credentials and revoke the grant where the API supports it.

## Drive library layout

Use a user-visible Drive folder, not Google's hidden `appDataFolder`, because the user is expected to inspect, own, and manage the synced library in Drive.

Suggested structure:

```text
Shihab Library/
  library.json
  documents/
    <document-id>/
      document.json
      original.pdf
      reading.pdf
      study/
        <revision-id>.json
  notes/
    <note-id>/
      <revision-id>.json
  folders/
    <revision-id>.json
  events/
    <device-id>/
      <event-id>.json
```

Treat the local Windows library format as the canonical offline cache. Never make the PDF reader depend on a live Drive connection. Download missing remote objects into a staging file, validate length and checksum, then atomically replace the cache copy. Upload with resumable transfers for large PDFs and retry transient failures with bounded exponential backoff.

## Multi-device consistency and conflict handling

Do not use silent last-write-wins for user notes, annotations, folder state or PDFs.

- Give each library entity a stable UUID. Give every content update a new immutable revision UUID and record its parent revision, device UUID and creation time.
- Upload immutable revision objects and immutable change-event records rather than overwriting a shared mutable file on each save. This avoids concurrent devices destroying each other's just-created content.
- Each device tracks the revision it last observed. When two new revisions descend from the same parent, preserve both. Surface a conflict in the UI and create recoverable conflict copies; never silently discard either side.
- Represent deletes as tombstone events. Do not permanently delete an entity while another device may still be offline or hold an unsynced revision.
- Make uploads idempotent using stable event/revision IDs. Re-scan remote changes after reconnect and after an interrupted upload.
- Display sync state per library: synced, pending, offline, conflict, or action required. Provide retry and export/recovery actions.
- Do not claim a sync has completed until every queued object and event has been confirmed remotely.

The event-journal approach still needs implementation and tests for concurrent edits, offline edits on two PCs, token expiry, revoked permissions, network interruption during large-file upload, duplicate events, deletes during offline periods and recovery after an app crash.

## Google Cloud project setup (owner-side)

These steps are required before a real Drive sign-in can be tested:

1. Create or select a Google Cloud project owned by the Shihab publisher.
2. Enable the Google Drive API for that project.
3. Configure the OAuth consent screen and app branding. For public distribution, configure the audience and verification requirements for an external app.
4. Declare the `drive.file` scope only for the first release.
5. Create an OAuth client with application type **Desktop app**.
6. Keep the generated desktop client ID available for the build configuration. The client ID is not a password. Do not send or commit the generated client secret.
7. Complete Google's applicable OAuth verification before public release, and ensure the privacy policy and public product website accurately describe the Drive access and storage behavior.

The integration is not wired to a client ID yet. Do not add a fake ID or enable the Drive option in production until the OAuth implementation and project configuration are ready.

## Official Google references

- [OAuth 2.0 for Desktop Apps](https://developers.google.com/identity/protocols/oauth2/native-app) — installed-app flow, system browser, loopback redirect and PKCE.
- [Choose Google Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) — scope sensitivity and the narrow `drive.file` permission.
- [Create and manage files](https://developers.google.com/workspace/drive/api/guides/create-file) — Drive file and upload operations.
- [Search for files and folders](https://developers.google.com/workspace/drive/api/guides/search-files) — querying the user's visible library folder.
