use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use keyring::{Entry, Error as KeyringError};
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    thread,
    time::{Duration, Instant},
};
use url::Url;
use uuid::Uuid;

const KEYRING_SERVICE: &str = "com.shihab.desktop";
const KEYRING_USER: &str = "google-drive-refresh-token";
const OAUTH_ENDPOINT: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT: &str = "https://oauth2.googleapis.com/token";
const REVOKE_ENDPOINT: &str = "https://oauth2.googleapis.com/revoke";
const DRIVE_API: &str = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_API: &str = "https://www.googleapis.com/upload/drive/v3";
const DRIVE_SCOPE: &str = "https://www.googleapis.com/auth/drive.file";
const ROOT_FOLDER_NAME: &str = "Shihab Library";
const ROOT_FOLDER_MIME: &str = "application/vnd.google-apps.folder";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveConnection {
    pub folder_id: String,
}

#[derive(Debug, Deserialize)]
struct OAuthTokenResponse {
    access_token: String,
    expires_in: Option<u64>,
    refresh_token: Option<String>,
    token_type: Option<String>,
    scope: Option<String>,
    error: Option<String>,
    error_description: Option<String>,
}

#[derive(Debug, Deserialize)]
struct DriveFileList {
    files: Vec<DriveFile>,
    next_page_token: Option<String>,
}

#[derive(Debug, Deserialize)]
struct DriveFile {
    id: String,
    name: String,
    mime_type: Option<String>,
    app_properties: Option<Value>,
}

fn token_entry() -> Result<Entry, String> {
    Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|error| {
        format!("Windows Credential Manager is unavailable: {error}")
    })
}

fn load_refresh_token() -> Result<Option<String>, String> {
    let entry = token_entry()?;
    match entry.get_password() {
        Ok(token) if !token.trim().is_empty() => Ok(Some(token)),
        Ok(_) => Ok(None),
        Err(KeyringError::NoEntry) => Ok(None),
        Err(error) => Err(format!("Could not read the Google Drive credential: {error}")),
    }
}

fn store_refresh_token(token: &str) -> Result<(), String> {
    token_entry()?
        .set_password(token)
        .map_err(|error| format!("Could not store the Google Drive credential securely: {error}"))
}

fn clear_refresh_token() -> Result<(), String> {
    match token_entry()?.delete_credential() {
        Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
        Err(error) => Err(format!("Could not clear the Google Drive credential: {error}")),
    }
}

pub fn has_refresh_token() -> bool {
    load_refresh_token().ok().flatten().is_some()
}

fn http_client() -> Result<Client, String> {
    Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|error| format!("Could not initialise secure Google API access: {error}"))
}

fn pkce_pair() -> (String, String) {
    // Two UUIDv4 values produce a high-entropy 64-character verifier accepted by PKCE.
    let verifier = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let digest = Sha256::digest(verifier.as_bytes());
    let challenge = URL_SAFE_NO_PAD.encode(digest);
    (verifier, challenge)
}

fn make_authorization_url(
    client_id: &str,
    redirect_uri: &str,
    state: &str,
    challenge: &str,
) -> Result<String, String> {
    let mut url = Url::parse(OAUTH_ENDPOINT)
        .map_err(|error| format!("Invalid Google OAuth endpoint: {error}"))?;
    url.query_pairs_mut()
        .append_pair("client_id", client_id)
        .append_pair("redirect_uri", redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", DRIVE_SCOPE)
        .append_pair("state", state)
        .append_pair("code_challenge", challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent");
    Ok(url.into())
}

fn write_browser_response(stream: &mut TcpStream, success: bool) {
    let (status, title, message) = if success {
        ("200 OK", "Shihab is connected", "You can close this tab and return to Shihab.")
    } else {
        ("400 Bad Request", "Connection not completed", "Return to Shihab and try again.")
    };
    let body = format!(
        "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>{title}</title><body style=\"font-family:system-ui;max-width:38rem;margin:12vh auto;padding:2rem;line-height:1.6\"><h1>{title}</h1><p>{message}</p></body></html>"
    );
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n{}",
        body.len(),
        body
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

fn receive_authorization_code(
    listener: TcpListener,
    redirect_uri: &str,
    expected_state: &str,
) -> Result<String, String> {
    listener.set_nonblocking(true).map_err(|error| error.to_string())?;
    let deadline = Instant::now() + Duration::from_secs(300);

    loop {
        if Instant::now() >= deadline {
            return Err("Google sign-in timed out. Start the connection again from Shihab.".into());
        }

        match listener.accept() {
            Ok((mut stream, _address)) => {
                stream.set_read_timeout(Some(Duration::from_secs(10))).ok();
                let mut request = [0_u8; 8192];
                let read = stream.read(&mut request).map_err(|error| {
                    format!("Could not read the Google sign-in response: {error}")
                })?;
                if read == 0 {
                    write_browser_response(&mut stream, false);
                    return Err("Google returned an empty sign-in response.".into());
                }

                let request_text = String::from_utf8_lossy(&request[..read]);
                let request_line = request_text.lines().next().unwrap_or_default();
                let callback_path = request_line.split_whitespace().nth(1).unwrap_or_default();
                let callback_url = Url::parse(&format!("{}{}", redirect_uri, callback_path.strip_prefix("/oauth2callback").unwrap_or("")))
                    .or_else(|_| {
                        let base = Url::parse(redirect_uri).map_err(|error| url::ParseError::from(error))?;
                        let mut callback = base;
                        callback.set_query(callback_path.split_once('?').map(|(_, query)| query));
                        Ok::<Url, url::ParseError>(callback)
                    })
                    .map_err(|error| format!("Invalid Google sign-in callback: {error}"))?;

                let params: std::collections::HashMap<String, String> =
                    callback_url.query_pairs().map(|(key, value)| (key.into_owned(), value.into_owned())).collect();

                let state = params.get("state").map(String::as_str).unwrap_or_default();
                if state != expected_state {
                    write_browser_response(&mut stream, false);
                    return Err("Google sign-in state validation failed. No account was connected.".into());
                }
                if let Some(error) = params.get("error") {
                    write_browser_response(&mut stream, false);
                    return Err(if error == "access_denied" {
                        "Google sign-in was cancelled.".into()
                    } else {
                        "Google sign-in could not be completed.".into()
                    });
                }
                let code = params.get("code").filter(|code| !code.is_empty()).cloned();
                match code {
                    Some(code) => {
                        write_browser_response(&mut stream, true);
                        return Ok(code);
                    }
                    None => {
                        write_browser_response(&mut stream, false);
                        return Err("Google did not return an authorization code.".into());
                    }
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(100));
            }
            Err(error) => return Err(format!("The local Google sign-in listener failed: {error}")),
        }
    }
}

fn google_error(response: reqwest::blocking::Response, context: &str) -> String {
    let status = response.status();
    let body = response.text().unwrap_or_default();
    let parsed: Value = serde_json::from_str(&body).unwrap_or(Value::Null);
    let description = parsed
        .get("error_description")
        .or_else(|| parsed.get("error").and_then(|error| error.get("message")))
        .and_then(Value::as_str)
        .unwrap_or("Google returned an unexpected response.");
    format!("{context} ({status}): {description}")
}

fn exchange_authorization_code(
    client: &Client,
    client_id: &str,
    code: &str,
    verifier: &str,
    redirect_uri: &str,
) -> Result<OAuthTokenResponse, String> {
    let response = client.post(TOKEN_ENDPOINT)
        .form(&[
            ("client_id", client_id),
            ("code", code),
            ("code_verifier", verifier),
            ("grant_type", "authorization_code"),
            ("redirect_uri", redirect_uri),
        ])
        .send()
        .map_err(|error| format!("Could not exchange the Google authorization code: {error}"))?;
    if !response.status().is_success() {
        return Err(google_error(response, "Google rejected the authorization code"));
    }
    response.json::<OAuthTokenResponse>()
        .map_err(|error| format!("Google returned an invalid token response: {error}"))
}

fn refresh_access_token(client: &Client) -> Result<String, String> {
    let refresh_token = load_refresh_token()?
        .ok_or_else(|| "Google Drive is not connected. Connect your Google account again.".to_string())?;
    let client_id = include_str!("../google-oauth-client-id.txt").trim();
    if client_id.is_empty() {
        return Err("The public Google Desktop OAuth Client ID has not been configured in this Shihab build.".into());
    }

    let response = client.post(TOKEN_ENDPOINT)
        .form(&[
            ("client_id", client_id),
            ("refresh_token", refresh_token.as_str()),
            ("grant_type", "refresh_token"),
        ])
        .send()
        .map_err(|error| format!("Could not refresh Google Drive authorization: {error}"))?;
    if !response.status().is_success() {
        let message = google_error(response, "Google Drive authorization needs attention");
        if message.contains("invalid_grant") {
            let _ = clear_refresh_token();
        }
        return Err(message);
    }
    let token = response.json::<OAuthTokenResponse>()
        .map_err(|error| format!("Google returned an invalid refresh response: {error}"))?;
    Ok(token.access_token)
}

fn find_or_create_library_folder(client: &Client, access_token: &str) -> Result<String, String> {
    let query = "name = 'Shihab Library' and mimeType = 'application/vnd.google-apps.folder' and 'root' in parents and trashed = false and appProperties has { key='shihabApp' and value='shihab' }";
    let response = client.get(format!("{DRIVE_API}/files"))
        .bearer_auth(access_token)
        .query(&[
            ("q", query),
            ("pageSize", "100"),
            ("fields", "files(id,name,mimeType,appProperties),nextPageToken"),
        ])
        .send()
        .map_err(|error| format!("Could not find the Shihab Drive folder: {error}"))?;
    if !response.status().is_success() {
        return Err(google_error(response, "Could not search Google Drive"));
    }
    let listing: DriveFileList = response.json()
        .map_err(|error| format!("Google Drive returned an invalid folder listing: {error}"))?;

    let matching: Vec<_> = listing.files.into_iter()
        .filter(|file| file.name == ROOT_FOLDER_NAME && file.mime_type.as_deref() == Some(ROOT_FOLDER_MIME))
        .collect();
    if matching.len() > 1 {
        return Err("More than one Shihab Library folder is registered for this app. Resolve the duplicate folders in Google Drive before connecting.".into());
    }
    if let Some(folder) = matching.first() {
        return Ok(folder.id.clone());
    }

    let response = client.post(format!("{DRIVE_API}/files"))
        .bearer_auth(access_token)
        .query(&[("fields", "id,name,mimeType,appProperties")])
        .json(&json!({
            "name": ROOT_FOLDER_NAME,
            "mimeType": ROOT_FOLDER_MIME,
            "appProperties": {
                "shihabApp": "shihab",
                "shihabRole": "library-root",
                "shihabSchema": "1"
            }
        }))
        .send()
        .map_err(|error| format!("Could not create the Shihab Drive folder: {error}"))?;
    if !response.status().is_success() {
        return Err(google_error(response, "Could not create the Shihab Drive folder"));
    }
    let folder: DriveFile = response.json()
        .map_err(|error| format!("Google Drive returned invalid folder metadata: {error}"))?;
    Ok(folder.id)
}

pub fn connect(client_id: &str) -> Result<DriveConnection, String> {
    if client_id.trim().is_empty() {
        return Err("The public Google Desktop OAuth Client ID is missing.".into());
    }
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|error| format!("Could not start the local Google sign-in listener: {error}"))?;
    let port = listener.local_addr().map_err(|error| error.to_string())?.port();
    let redirect_uri = format!("http://127.0.0.1:{port}/oauth2callback");
    let state = Uuid::new_v4().simple().to_string();
    let (verifier, challenge) = pkce_pair();
    let auth_url = make_authorization_url(client_id, &redirect_uri, &state, &challenge)?;
    open::that(&auth_url).map_err(|error| format!("Could not open your default browser for Google sign-in: {error}"))?;

    let code = receive_authorization_code(listener, &redirect_uri, &state)?;
    let client = http_client()?;
    let tokens = exchange_authorization_code(&client, client_id, &code, &verifier, &redirect_uri)?;

    let refresh_token = match tokens.refresh_token {
        Some(token) if !token.trim().is_empty() => token,
        _ => load_refresh_token()?.ok_or_else(|| {
            "Google did not issue a refresh token. Remove Shihab's existing Google permission in your Google Account and connect again.".to_string()
        })?,
    };
    store_refresh_token(&refresh_token)?;

    let folder_id = find_or_create_library_folder(&client, &tokens.access_token)?;
    Ok(DriveConnection { folder_id })
}

pub fn disconnect() -> Result<(), String> {
    let token = load_refresh_token()?;
    clear_refresh_token()?;
    if let Some(refresh_token) = token {
        let client = http_client()?;
        // Local credentials are cleared even when the network is unavailable.
        let _ = client.post(REVOKE_ENDPOINT)
            .form(&[("token", refresh_token.as_str())])
            .send();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_challenge_is_sha256_base64url_without_padding() {
        let (verifier, challenge) = pkce_pair();
        assert_eq!(verifier.len(), 64);
        assert!(verifier.chars().all(|c| c.is_ascii_hexdigit()));
        assert_eq!(challenge.len(), 43);
        assert!(!challenge.contains('='));
        assert!(challenge.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'));
    }

    #[test]
    fn authorization_url_requests_only_the_drive_file_scope() {
        let url = make_authorization_url(
            "public-client-id",
            "http://127.0.0.1:54321/oauth2callback",
            "state-value",
            "challenge-value",
        ).unwrap();
        let parsed = Url::parse(&url).unwrap();
        let params: std::collections::HashMap<String, String> = parsed.query_pairs()
            .map(|(key, value)| (key.into_owned(), value.into_owned()))
            .collect();
        assert_eq!(params.get("scope").map(String::as_str), Some(DRIVE_SCOPE));
        assert_eq!(params.get("code_challenge_method").map(String::as_str), Some("S256"));
        assert_eq!(params.get("state").map(String::as_str), Some("state-value"));
        assert_eq!(params.get("redirect_uri").map(String::as_str), Some("http://127.0.0.1:54321/oauth2callback"));
        assert!(params.get("client_secret").is_none());
    }
}
