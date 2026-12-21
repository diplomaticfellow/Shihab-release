# Google Drive integration and owner setup

**Implementation status:** the Windows desktop branch contains the native Google OAuth flow and the two-way synchronization engine. Google Drive remains unavailable in an installer until the publisher configures the public Google Desktop OAuth client ID in `src-tauri/google-oauth-client-id.txt`. The file is intentionally blank in the repository; no credentials or client secrets belong in source control.

## Product and privacy contract

- Local mode remains account-free and works without Google sign-in.
- Google sign-in is requested only when a user explicitly chooses Google Drive.
- PDFs, notes, annotations, folder state, and backups are stored in the user's own visible Google Drive folder and in the local cache. Shihab does not host library content.
- The app requests only the `drive.file` scope and manages files it creates for Shihab.
- Refresh tokens are stored with the Windows credential manager through the OS credential backend. Access tokens remain in memory.
- Disconnect clears local credentials and attempts to revoke the OAuth grant. It switches the app back to local mode; it does not delete the user's Drive library.
- No central Shihab account database, mandatory telemetry, or library-content analytics are involved.

## Implemented native flow

The Windows app uses an installed-app OAuth flow:
1. It creates a loopback listener on `127.0.0.1` using an available local port.
2. It generates a fresh PKCE verifier/challenge and random state for each connection.
3. It opens the system browser for Google consent, validates the callback state, and exchanges the authorization code with PKCE.
4. It creates or finds the visible `Shihab Library` folder in the user's Drive.
5. The refresh token is placed in Windows-protected credential storage; it is not written to the settings JSON or library folder.

The public desktop client ID is configuration, not a secret. Never package, request, log, or depend on the client secret shown for a desktop OAuth client.

## Drive layout and synchronization

Shihab stores immutable content objects and immutable revision-event records under the visible Drive library folder:

```text
Shihab Library/
  _events/
    event-<revision-id>.json
  _objects/
    object-<sha256>
```

The local library format remains the offline cache and the reader never depends on a live connection. The sync engine:

- Scans the local library while excluding internal sync state and partial upload files.
- Uses SHA-256 content hashes and cached file fingerprints to avoid re-hashing unchanged files.
- Uploads immutable content objects with resumable 8 MiB chunks and reconciles interrupted transfers against Google's acknowledged upload range.
- Publishes immutable revision events with parent links, per-device identifiers, tombstones for deletions, and merge parents for explicit conflict resolution.
- Downloads through staging files, verifies SHA-256, and atomically installs only when the expected local version has not changed.
- Preserves divergent remote versions under the local `Conflicts` folder rather than silently overwriting user data.
- Re-checks remote history before publishing explicit local conflict resolutions.
- Keeps the full history so offline devices can reconcile after reconnecting.

Background sync runs periodically while Drive mode is enabled and is paused while the app is not ready, the user is reading/editing, a library operation is active, or settings are open. Manual sync remains available from Settings.

## Configure the Google OAuth client

These are the only remaining publisher-side configuration steps before real Drive sign-in can be tested:

1. Create or select a Google Cloud project owned by the Shihab publisher.
2. Enable the Google Drive API.
3. Configure the OAuth consent screen and application branding.
4. Add only the `https://www.googleapis.com/auth/drive.file` scope.
5. Create an OAuth client whose application type is **Desktop app**.
6. Copy the client ID (not the client secret) into `src-tauri/google-oauth-client-id.txt`.
7. Rebuild and distribute the Windows installer. The app detects an empty client ID and disables the Drive connection controls rather than presenting a nonfunctional option.
8. Complete Google's applicable OAuth verification before public distribution.

Do not commit a client secret. A desktop application's client ID is public by design; it is not an authentication credential.

## Required acceptance tests

CI verifies frontend build/tests, Rust unit tests, and Windows NSIS/MSI packaging. Before calling Drive production-ready, test with two Windows installations using the same Google account:

- First connection and first upload of a library containing PDFs, reading copies, notes, annotations and folder metadata.
- Second-device first sync and offline reading from the local cache.
- Local edit, remote edit, simultaneous edit and explicit conflict resolution.
- Local deletion, remote deletion, and deletion while another device is offline.
- Interrupted resumable upload of a large PDF, app restart, token expiry and revoked Google permission.
- Disconnect/reconnect, switch back to local storage, and confirm the Drive library is not deleted.
- Verify that no tokens are written to the selected library folder, settings JSON, backups, or logs.

Do not claim these live-account scenarios are verified solely because CI passes.

## Official Google references

- [OAuth 2.0 for Desktop Apps](https://developers.google.com/identity/protocols/oauth2/native-app)
- [Choose Google Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
- [Create and manage files](https://developers.google.com/workspace/drive/api/guides/create-file)
- [Search for files and folders](https://developers.google.com/workspace/drive/api/guides/search-files)
