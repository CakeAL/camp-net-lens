//! Microsoft OneDrive AppFolder OAuth2 PKCE cloud sync for `AppSettings`.

use base64::Engine as _;
use base64::engine::general_purpose::{STANDARD as BASE64_STD, URL_SAFE, URL_SAFE_NO_PAD};
use camp_net_core::{AppSettings, CampNetError};
use rand::RngExt;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// Registered public OAuth2 client ID for OneDrive desktop/mobile sync.
pub const DEFAULT_ONEDRIVE_CLIENT_ID: &str = "6c2e411f-bea9-4598-8cb9-bebadac59bdc";
/// Native client redirect URI used in PKCE code flow.
pub const DEFAULT_REDIRECT_URI: &str =
    "https://login.microsoftonline.com/common/oauth2/nativeclient";
/// Required Microsoft Graph AppFolder scope.
pub const ONEDRIVE_SCOPE: &str = "Files.ReadWrite offline_access";

/// Pending OAuth2 PKCE handshake returned to the UI before browser login.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct PkceAuthChallenge {
    /// Browser authorization URL to open via `openUrl`.
    pub authorize_url: String,
    /// Ephemeral PKCE code verifier held for token exchange.
    pub code_verifier: String,
    /// Ephemeral OAuth state token.
    pub state: String,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: Option<String>,
    error_description: Option<String>,
    error: Option<String>,
}

/// Async client performing OneDrive PKCE authorization and settings upload/download.
#[derive(Debug, Clone)]
pub struct OneDriveClient {
    http: Client,
    client_id: String,
    redirect_uri: String,
    auth_base_url: String,
    graph_base_url: String,
}

impl Default for OneDriveClient {
    fn default() -> Self {
        Self::new()
    }
}

impl OneDriveClient {
    /// Creates a client configured for Microsoft Online & Graph public endpoints.
    #[must_use]
    pub fn new() -> Self {
        Self {
            http: Client::builder()
                .timeout(std::time::Duration::from_secs(20))
                .build()
                .expect("OneDrive HTTP client should build"),
            client_id: DEFAULT_ONEDRIVE_CLIENT_ID.to_owned(),
            redirect_uri: DEFAULT_REDIRECT_URI.to_owned(),
            auth_base_url: "https://login.microsoftonline.com".to_owned(),
            graph_base_url: "https://graph.microsoft.com".to_owned(),
        }
    }

    /// Overrides auth and Graph base URLs (for deterministic offline tests).
    #[must_use]
    pub fn with_endpoints(
        mut self,
        auth_base_url: impl Into<String>,
        graph_base_url: impl Into<String>,
    ) -> Self {
        self.auth_base_url = auth_base_url.into().trim_end_matches('/').to_owned();
        self.graph_base_url = graph_base_url.into().trim_end_matches('/').to_owned();
        self
    }

    /// Generates an OAuth2 PKCE challenge URL, verifier, and state.
    #[must_use]
    pub fn begin_auth(&self) -> PkceAuthChallenge {
        let code_verifier = random_urlsafe(64);
        let state = random_urlsafe(24);
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(code_verifier.as_bytes()));
        let qs = url::form_urlencoded::Serializer::new(String::new())
            .append_pair("client_id", &self.client_id)
            .append_pair("scope", ONEDRIVE_SCOPE)
            .append_pair("response_type", "code")
            .append_pair("code_challenge", &challenge)
            .append_pair("code_challenge_method", "S256")
            .append_pair("redirect_uri", &self.redirect_uri)
            .finish();
        PkceAuthChallenge {
            authorize_url: format!("{}/common/oauth2/v2.0/authorize?{qs}", self.auth_base_url),
            code_verifier,
            state,
        }
    }

    /// Exchanges either a raw authorization code or pasted callback URL (`?code=...`) for an access token.
    pub async fn exchange_code(
        &self,
        code_or_redirect_url: &str,
        code_verifier: &str,
    ) -> Result<String, CampNetError> {
        let code = extract_auth_code(code_or_redirect_url)?;
        let token_url = format!("{}/common/oauth2/v2.0/token", self.auth_base_url);
        let resp = self
            .http
            .post(&token_url)
            .form(&[
                ("client_id", self.client_id.as_str()),
                ("redirect_uri", self.redirect_uri.as_str()),
                ("code", code.as_str()),
                ("grant_type", "authorization_code"),
                ("code_verifier", code_verifier),
            ])
            .send()
            .await
            .map_err(|err| CampNetError::Sync(format!("OneDrive token exchange failed: {err}")))?;

        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        let parsed: TokenResponse = serde_json::from_str(&body).map_err(|err| {
            CampNetError::Sync(format!("invalid OneDrive token response ({status}): {err}"))
        })?;
        if let Some(token) = parsed.access_token
            && !token.is_empty()
        {
            return Ok(token);
        }
        Err(CampNetError::Sync(
            parsed
                .error_description
                .or(parsed.error)
                .unwrap_or_else(|| format!("OneDrive token request rejected ({status})")),
        ))
    }

    /// Uploads `settings` (base64url-encoded JSON) to `approot:/setting.txt:/content`.
    pub async fn upload_settings(
        &self,
        access_token: &str,
        settings: &AppSettings,
    ) -> Result<(), CampNetError> {
        let json = serde_json::to_string(settings)
            .map_err(|err| CampNetError::Sync(format!("failed serializing settings: {err}")))?;
        let encoded = URL_SAFE.encode(json.as_bytes());
        let url = format!(
            "{}/v1.0/drive/special/approot:/setting.txt:/content",
            self.graph_base_url
        );
        let resp = self
            .http
            .put(&url)
            .bearer_auth(access_token)
            .header("Content-Type", "text/plain")
            .body(encoded)
            .send()
            .await
            .map_err(|err| CampNetError::Sync(format!("OneDrive upload failed: {err}")))?;
        if !resp.status().is_success() {
            let status = resp.status();
            let err_body = resp.text().await.unwrap_or_default();
            return Err(CampNetError::Sync(format!(
                "OneDrive upload failed ({status}): {err_body}"
            )));
        }
        Ok(())
    }

    /// Downloads and decodes `AppSettings` from `approot:/setting.txt:/content`.
    pub async fn download_settings(&self, access_token: &str) -> Result<AppSettings, CampNetError> {
        let url = format!(
            "{}/v1.0/drive/special/approot:/setting.txt:/content",
            self.graph_base_url
        );
        let resp = self
            .http
            .get(&url)
            .bearer_auth(access_token)
            .send()
            .await
            .map_err(|err| CampNetError::Sync(format!("OneDrive download failed: {err}")))?;
        if !resp.status().is_success() {
            let status = resp.status();
            let err_body = resp.text().await.unwrap_or_default();
            return Err(CampNetError::Sync(format!(
                "OneDrive download failed ({status}): {err_body}"
            )));
        }
        let raw_text = resp.text().await.map_err(|err| {
            CampNetError::Sync(format!("failed reading OneDrive response body: {err}"))
        })?;
        decode_cloud_settings(&raw_text)
    }
}

fn extract_auth_code(raw: &str) -> Result<String, CampNetError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(CampNetError::Sync(
            "authorization code cannot be empty".to_owned(),
        ));
    }
    if (trimmed.starts_with("http://") || trimmed.starts_with("https://"))
        && let Ok(parsed) = url::Url::parse(trimmed)
    {
        for (k, v) in parsed.query_pairs() {
            if k == "code" && !v.is_empty() {
                return Ok(v.into_owned());
            }
        }
        return Err(CampNetError::Sync(
            "callback URL does not contain `code` parameter".to_owned(),
        ));
    }
    Ok(trimmed.to_owned())
}

fn decode_cloud_settings(raw_text: &str) -> Result<AppSettings, CampNetError> {
    let trimmed = raw_text.trim();
    let json_text = if trimmed.starts_with('{') {
        trimmed.to_owned()
    } else {
        let decoded_bytes = URL_SAFE
            .decode(trimmed)
            .or_else(|_| URL_SAFE_NO_PAD.decode(trimmed))
            .or_else(|_| BASE64_STD.decode(trimmed))
            .map_err(|err| CampNetError::Sync(format!("invalid base64 cloud payload: {err}")))?;
        String::from_utf8(decoded_bytes)
            .map_err(|err| CampNetError::Sync(format!("cloud payload is not valid UTF-8: {err}")))?
    };

    let raw_val: serde_json::Value = serde_json::from_str(&json_text).map_err(|err| {
        CampNetError::Sync(format!("failed parsing decoded cloud JSON settings: {err}"))
    })?;
    if let Some(obj) = raw_val.as_object()
        && obj.contains_key("account")
        && !obj.contains_key("accounts")
    {
        return crate::SettingsStore::parse_legacy_json(&json_text, None, "ustb");
    }
    serde_json::from_value::<AppSettings>(raw_val)
        .map_err(|err| CampNetError::Sync(format!("failed parsing decoded cloud settings: {err}")))
}

fn random_urlsafe(len: usize) -> String {
    const CHARSET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
    let mut rng = rand::rng();
    (0..len)
        .map(|_| {
            let idx = rng.random_range(0..CHARSET.len());
            CHARSET[idx] as char
        })
        .collect()
}
