//! Declarative campus provider TOML/JSON schema and strict validation.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use url::Url;

use crate::error::CampNetError;
use crate::models::{NamedLink, ProviderCapabilities, ProviderSummary, SpeedtestSite};

/// Current supported schema version for `providers/*.toml`.
pub const SUPPORTED_SCHEMA_VERSION: u32 = 1;

/// Complete declarative campus network provider specification.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct ProviderConfig {
    /// Provider metadata and versioning.
    pub meta: ProviderMeta,
    /// Feature capability matrix driving UI visibility and runtime checks.
    pub capabilities: ProviderCapabilities,
    /// Transport configuration (e.g., WebVPN).
    pub transport: TransportConfig,
    /// Self-service backend configuration.
    pub service: ServiceConfig,
    /// Multi-step stateful business flows (`self_service_login`, `portal_login`, `fetch_macs`).
    pub flows: BTreeMap<String, FlowConfig>,
    /// Single-step HTTP endpoints (`dashboard`, `online_list`, `kick_offline`, etc.).
    pub endpoints: BTreeMap<String, EndpointConfig>,
    /// Optional campus utilities (ammeter, IP probes, speed-test targets).
    pub utilities: UtilitiesConfig,
    /// Quick-access external links.
    pub links: BTreeMap<String, String>,
    /// Campus troubleshooting and billing text notes.
    pub guides: GuidesConfig,
}

impl ProviderConfig {
    /// Parses a provider configuration from TOML text and validates it.
    pub fn from_toml_str(raw: &str) -> Result<Self, CampNetError> {
        let config: Self = toml::from_str(raw)
            .map_err(|err| CampNetError::InvalidConfig(format!("TOML parse error: {err}")))?;
        config.validate()?;
        Ok(config)
    }

    /// Parses a provider configuration from JSON text and validates it.
    pub fn from_json_str(raw: &str) -> Result<Self, CampNetError> {
        let config: Self = serde_json::from_str(raw)
            .map_err(|err| CampNetError::InvalidConfig(format!("JSON parse error: {err}")))?;
        config.validate()?;
        Ok(config)
    }

    /// Serializes this configuration into formatted TOML.
    pub fn to_toml_string(&self) -> Result<String, CampNetError> {
        toml::to_string_pretty(self)
            .map_err(|err| CampNetError::InvalidConfig(format!("TOML serialize error: {err}")))
    }

    /// Validates structural invariants, template URLs, and capability-to-flow completeness.
    pub fn validate(&self) -> Result<(), CampNetError> {
        if self.meta.id.trim().is_empty() {
            return Err(CampNetError::InvalidConfig(
                "meta.id must not be empty".to_owned(),
            ));
        }
        if !self
            .meta
            .id
            .chars()
            .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '-' || ch == '_')
        {
            return Err(CampNetError::InvalidConfig(format!(
                "meta.id `{}` must contain only lowercase ASCII letters, digits, '-' or '_'",
                self.meta.id
            )));
        }
        if self.meta.name.trim().is_empty() {
            return Err(CampNetError::InvalidConfig(
                "meta.name must not be empty".to_owned(),
            ));
        }
        if self.meta.schema_version != SUPPORTED_SCHEMA_VERSION {
            return Err(CampNetError::InvalidConfig(format!(
                "unsupported schema_version {} (expected {})",
                self.meta.schema_version, SUPPORTED_SCHEMA_VERSION
            )));
        }

        if self.capabilities.self_service {
            validate_url_template("service.base_url", &self.service.base_url)?;
            require_flow(&self.flows, "self_service_login")?;
            require_endpoint(&self.endpoints, "dashboard")?;
        }
        if self.capabilities.portal_login {
            require_flow(&self.flows, "portal_login")?;
        }
        if self.capabilities.webvpn {
            let webvpn = self.transport.webvpn.as_ref().ok_or_else(|| {
                CampNetError::InvalidConfig(
                    "capabilities.webvpn = true requires [transport.webvpn]".to_owned(),
                )
            })?;
            validate_url_template("transport.webvpn.host", &webvpn.host)?;
            if webvpn.key.is_empty() || webvpn.iv.is_empty() {
                return Err(CampNetError::InvalidConfig(
                    "transport.webvpn.key and iv must not be empty".to_owned(),
                ));
            }
            if webvpn.login_steps.is_empty() {
                return Err(CampNetError::InvalidConfig(
                    "transport.webvpn.login_steps must not be empty when webvpn is enabled"
                        .to_owned(),
                ));
            }
            validate_steps("transport.webvpn.login_steps", &webvpn.login_steps)?;
        }
        if self.capabilities.mac_management && !self.flows.contains_key("fetch_macs") {
            return Err(CampNetError::InvalidConfig(
                "capabilities.mac_management = true requires [flows.fetch_macs]".to_owned(),
            ));
        }
        if self.capabilities.ammeter {
            let ammeter = self.utilities.ammeter.as_ref().ok_or_else(|| {
                CampNetError::InvalidConfig(
                    "capabilities.ammeter = true requires [utilities.ammeter]".to_owned(),
                )
            })?;
            validate_url_template("utilities.ammeter.url", &ammeter.url)?;
        }

        for (flow_name, flow) in &self.flows {
            validate_steps(&format!("flows.{flow_name}.steps"), &flow.steps)?;
        }
        for (endpoint_name, endpoint) in &self.endpoints {
            validate_url_template(&format!("endpoints.{endpoint_name}.url"), &endpoint.url)?;
        }
        for (idx, site) in self.utilities.speed_test.iter().enumerate() {
            validate_url_template(&format!("utilities.speed_test[{idx}].url"), &site.url)?;
        }

        Ok(())
    }

    /// Projects this full configuration into a lightweight [`ProviderSummary`] for the UI.
    #[must_use]
    pub fn summary(&self, builtin: bool) -> ProviderSummary {
        let mut caps = self.capabilities.clone();
        if self.utilities.ip_location.is_some() {
            caps.ip_geo = true;
        }
        if !self.utilities.speed_test.is_empty() {
            caps.speed_test = true;
        }
        ProviderSummary {
            id: self.meta.id.clone(),
            name: self.meta.name.clone(),
            short_name: if self.meta.short_name.is_empty() {
                self.meta.id.to_ascii_uppercase()
            } else {
                self.meta.short_name.clone()
            },
            campus_domain: self.meta.campus_domain.clone(),
            schema_version: self.meta.schema_version,
            builtin,
            capabilities: caps,
            speedtest_sites: self
                .utilities
                .speed_test
                .iter()
                .map(|site| SpeedtestSite {
                    id: site.id.clone(),
                    name: site.name.clone(),
                    url: site.url.clone(),
                    network_type: site.network_type.clone(),
                })
                .collect(),
            links: self
                .links
                .iter()
                .map(|(k, v)| NamedLink {
                    key: k.clone(),
                    url: v.clone(),
                })
                .collect(),
            billing_tip: self.guides.billing_tip.clone(),
        }
    }
}

fn require_flow(flows: &BTreeMap<String, FlowConfig>, name: &str) -> Result<(), CampNetError> {
    let flow = flows.get(name).ok_or_else(|| {
        CampNetError::InvalidConfig(format!("missing required [flows.{name}] section"))
    })?;
    if flow.steps.is_empty() {
        return Err(CampNetError::InvalidConfig(format!(
            "flows.{name}.steps must contain at least one step"
        )));
    }
    Ok(())
}

fn require_endpoint(
    endpoints: &BTreeMap<String, EndpointConfig>,
    name: &str,
) -> Result<(), CampNetError> {
    if !endpoints.contains_key(name) {
        return Err(CampNetError::InvalidConfig(format!(
            "missing required [endpoints.{name}] section"
        )));
    }
    Ok(())
}

fn validate_steps(scope: &str, steps: &[RequestStep]) -> Result<(), CampNetError> {
    for (idx, step) in steps.iter().enumerate() {
        if step.id.trim().is_empty() {
            return Err(CampNetError::InvalidConfig(format!(
                "{scope}[{idx}].id must not be empty"
            )));
        }
        if let Some(url) = &step.url {
            validate_url_template(&format!("{scope}[{idx}].url"), url)?;
        }
        for (race_idx, url) in step.race_urls.iter().enumerate() {
            validate_url_template(&format!("{scope}[{idx}].race_urls[{race_idx}]"), url)?;
        }
        if step.url.is_none() && step.race_urls.is_empty() && step.extract.is_empty() {
            return Err(CampNetError::InvalidConfig(format!(
                "{scope}[{idx}] (`{}`) must declare url, race_urls, or extract",
                step.id
            )));
        }
    }
    Ok(())
}

fn validate_url_template(field: &str, value: &str) -> Result<(), CampNetError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(CampNetError::InvalidConfig(format!(
            "{field} must not be empty"
        )));
    }
    if trimmed.starts_with("{{") {
        return Ok(());
    }
    let sanitized = trimmed.replace("{{", "tmpl_").replace("}}", "_tmpl");
    let parsed = Url::parse(&sanitized).map_err(|err| {
        CampNetError::InvalidConfig(format!("{field} is not a valid URL template: {err}"))
    })?;
    match parsed.scheme() {
        "http" | "https" => Ok(()),
        other => Err(CampNetError::InvalidConfig(format!(
            "{field} must use http or https scheme (found `{other}`)"
        ))),
    }
}

/// `[meta]` block identifying the institution and configuration version.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct ProviderMeta {
    /// Stable lowercase slug (e.g., `ustb`).
    pub id: String,
    /// Full institution display name.
    pub name: String,
    /// Short abbreviation.
    pub short_name: String,
    /// Campus base domain.
    pub campus_domain: String,
    /// Provider configuration schema version.
    pub schema_version: u32,
    /// Maintainer handles.
    pub maintainers: Vec<String>,
    /// Classification tags (`drcom`, `wrdvpn`, etc.).
    pub tags: Vec<String>,
}

/// `[transport]` section configuring indirect network transports such as WebVPN.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct TransportConfig {
    /// Optional WebVPN tunnel definition.
    pub webvpn: Option<WebVpnConfig>,
}

/// `[transport.webvpn]` cipher, host, and authentication steps.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct WebVpnConfig {
    /// WebVPN cipher engine identifier (e.g., `wrdvpn_aes_128_cfb`).
    pub engine: WebVpnEngine,
    /// WebVPN portal origin URL.
    pub host: String,
    /// UTF-8 symmetric key (or hex key material) padded to cipher block size.
    pub key: String,
    /// UTF-8 initial IV string padded to cipher block size.
    pub iv: String,
    /// Zero-pad key/iv to 16 bytes.
    pub zero_pad: bool,
    /// Optional template capturing the WebVPN session cookie after login.
    pub save_session_cookie: Option<String>,
    /// Ordered HTTP steps required to sign in to WebVPN.
    pub login_steps: Vec<RequestStep>,
}

/// Supported WebVPN encryption schemes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WebVpnEngine {
    /// WRDVPN AES-128-CFB scheme used across many Chinese universities.
    #[default]
    #[serde(rename = "wrdvpn_aes_128_cfb")]
    WrdvpnAes128Cfb,
}

/// `[service]` self-service portal base configuration.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct ServiceConfig {
    /// Base URL of the self-service web portal.
    pub base_url: String,
}

/// Transport routing policy for a single HTTP request step or endpoint.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TransportMode {
    /// Automatically rewrite through WebVPN when the session is in WebVPN mode.
    #[default]
    Auto,
    /// Always connect directly without WebVPN URL rewriting.
    Direct,
    /// Always tunnel through WebVPN.
    Webvpn,
}

/// HTTP request method supported by declarative steps and endpoints.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum HttpMethod {
    /// HTTP GET.
    #[default]
    Get,
    /// HTTP POST.
    Post,
    /// HTTP PUT.
    Put,
}

/// Retry policy for transient failures (such as Portal authentication propagation).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct RetryPolicy {
    /// Maximum execution attempts (>= 1).
    pub max_attempts: u32,
    /// Fixed backoff delay in milliseconds between attempts.
    pub backoff_ms: u64,
}

/// Timeout error override on a step.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct TimeoutErrorSpec {
    /// Error code string (`NOT_ON_CAMPUS`, `NETWORK_ERROR`, etc.).
    pub code: String,
    /// User-facing diagnostic message.
    pub message: String,
}

/// Multi-step stateful business workflow (`[flows.<name>]`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct FlowConfig {
    /// Optional retry configuration wrapping the full flow.
    pub retry: Option<RetryPolicy>,
    /// Automatically persist appropriate session cookie at flow completion.
    pub save_session_cookie_auto: bool,
    /// Ordered steps composing the flow.
    pub steps: Vec<RequestStep>,
    /// Optional output mapping applied to the final response body.
    pub output_map: Option<OutputMapConfig>,
}

/// Single HTTP step inside a declarative flow.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct RequestStep {
    /// Unique identifier within the flow.
    pub id: String,
    /// Optional condition expression (e.g., `is_ipv6(vars.first_param)`).
    pub when: Option<String>,
    /// HTTP method (`GET`, `POST`, `PUT`).
    pub method: HttpMethod,
    /// Target URL template (mutually optional with `race_urls`).
    pub url: Option<String>,
    /// Concurrent URLs to race; first non-error response wins.
    pub race_urls: Vec<String>,
    /// Transport selection (`auto`, `direct`, `webvpn`).
    pub transport: TransportMode,
    /// Disable automatic HTTP redirect following so `302 Location` can be inspected.
    pub no_redirect: bool,
    /// Per-request timeout override in milliseconds.
    pub timeout_ms: Option<u64>,
    /// Pre-request sleep duration in milliseconds.
    pub delay_before_ms: Option<u64>,
    /// Timeout error mapping override.
    pub on_timeout_error: Option<TimeoutErrorSpec>,
    /// Optional explicit session cookie override template captured by this step.
    pub save_session_cookie: Option<String>,
    /// Whether this final step saves either direct or WebVPN cookie automatically.
    pub save_session_cookie_auto: bool,
    /// HTTP request headers (templated).
    pub headers: BTreeMap<String, String>,
    /// Query parameters (templated).
    pub query: BTreeMap<String, String>,
    /// Form URL-encoded parameters (templated).
    pub form: BTreeMap<String, String>,
    /// Optional raw body template.
    pub body: Option<String>,
    /// Extraction rules populated into `vars.*`.
    pub extract: Vec<ExtractRule>,
    /// Response assertions evaluated before accepting the response.
    pub assert: Vec<AssertRule>,
}

/// Single-request endpoint definition (`[endpoints.<name>]`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct EndpointConfig {
    /// HTTP method.
    pub method: HttpMethod,
    /// Endpoint URL template.
    pub url: String,
    /// Transport routing mode.
    pub transport: TransportMode,
    /// Optional request timeout in milliseconds.
    pub timeout_ms: Option<u64>,
    /// Request headers.
    pub headers: BTreeMap<String, String>,
    /// Query parameters.
    pub query: BTreeMap<String, String>,
    /// URL-encoded form parameters.
    pub form: BTreeMap<String, String>,
    /// Optional raw request body.
    pub body: Option<String>,
    /// Extraction rules applied to the response.
    pub extract: Vec<ExtractRule>,
    /// Validation assertions on status or body.
    pub assert: Vec<AssertRule>,
    /// Output mapping rules converting raw JSON into normalized DTOs.
    pub output_map: Option<OutputMapConfig>,
}

/// Variable extraction rule executed on an HTTP response or existing variable.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct ExtractRule {
    /// Destination variable name inside `vars.*`.
    pub var: String,
    /// Extraction source (`cookie`, `header`, `html_attr`, `regex`, `json_path`, `url_query`, `literal`).
    pub from: ExtractSource,
    /// Literal or templated value when assigning without parsing (`value = "..."`).
    pub value: Option<String>,
    /// Header name or cookie name (`header`, `cookie`).
    pub name: Option<String>,
    /// When `from = "cookie"`, extract only the first `k=v` pair before `;`.
    pub first_pair: bool,
    /// CSS selector (`html_attr`).
    pub selector: Option<String>,
    /// HTML attribute name (`html_attr`).
    pub attr: Option<String>,
    /// Regex pattern (`regex`).
    pub pattern: Option<String>,
    /// Capture group index (`regex`).
    pub group: Option<usize>,
    /// Dot JSONPath (`json_path`).
    pub path: Option<String>,
    /// Parse hint (`i32`, `f64`, `string`).
    pub parse: Option<String>,
    /// Source URL template for `url_query`.
    pub source: Option<String>,
    /// 0-based query parameter value index when splitting `?` query values (`url_query`).
    pub nth_value: Option<usize>,
    /// Named query parameter (`url_query`).
    pub param: Option<String>,
    /// Fail the flow/endpoint when the extracted value is missing or empty.
    pub required: bool,
    /// Error code string emitted when `required == true` fails.
    pub error_code: Option<String>,
}

/// Supported response extraction backends.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExtractSource {
    /// Direct template evaluation without HTTP payload parsing.
    #[default]
    Literal,
    /// Extract `Set-Cookie` header value.
    Cookie,
    /// Extract arbitrary HTTP response header.
    Header,
    /// Extract an attribute from HTML via CSS selector.
    HtmlAttr,
    /// Extract text from regex capture group.
    Regex,
    /// Extract JSON field via dot path.
    JsonPath,
    /// Extract query parameter or positional value from URL.
    UrlQuery,
}

/// Declarative response assertion evaluated immediately after receiving an HTTP response.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct AssertRule {
    /// HTTP status code must be inside this list.
    pub status_in: Vec<u16>,
    /// Response body must contain substring.
    pub body_contains: Option<String>,
    /// Response body must NOT contain substring.
    pub body_not_contains: Option<String>,
    /// Trimmed response body must NOT equal literal string.
    pub body_not_equals: Option<String>,
    /// Error code emitted on assertion failure.
    pub error_code: String,
    /// User-facing failure message.
    pub message: String,
}

/// Normalization mapping rules converting arbitrary JSON structures into standard DTOs.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct OutputMapConfig {
    /// JSONPath root (`$` or `$.rows`) for list endpoints.
    pub root: Option<String>,
    /// JSONPath rows root (`$.rows`) for summary+rows endpoints.
    pub rows_root: Option<String>,
    /// Row representation (`object` or `tuple_array`).
    pub row_type: RowFormat,
    /// Top-level or item field selectors (`left_money = "$.leftMoney"`).
    pub fields: BTreeMap<String, String>,
    /// Summary-level field selectors (`used_money = "$.summary.USEDMONEY"`).
    pub summary: BTreeMap<String, String>,
    /// Row-level field selectors (`mac = "$[1]"` or `login_time_ms = "$.loginTime"`).
    pub row_fields: BTreeMap<String, String>,
    /// Catch-all direct dashboard keys when written directly under `[endpoints.dashboard.output_map]`.
    #[serde(flatten)]
    pub flat_fields: BTreeMap<String, String>,
}

/// Row format in tabular endpoints.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RowFormat {
    /// Each row is a JSON object.
    #[default]
    Object,
    /// Each row is a positional JSON array (`$[0]`, `$[1]`, ...).
    TupleArray,
}

/// `[utilities]` container for optional campus helper tools.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct UtilitiesConfig {
    /// Dormitory electricity query endpoint.
    pub ammeter: Option<AmmeterConfig>,
    /// Public IPv4/IPv6 echo endpoints.
    pub ip_probe: Option<IpProbeConfig>,
    /// IP geolocation lookup endpoint.
    pub ip_location: Option<IpLocationConfig>,
    /// Speed-test target sites.
    pub speed_test: Vec<SpeedtestSiteConfig>,
}

/// `[utilities.ammeter]` endpoint descriptor.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct AmmeterConfig {
    /// HTTP method.
    pub method: HttpMethod,
    /// Endpoint URL template.
    pub url: String,
    /// Transport mode.
    pub transport: TransportMode,
    /// Optional request headers.
    pub headers: BTreeMap<String, String>,
    /// Form body parameters (`DBNum = "{{input.ammeter_number}}"`).
    pub form: BTreeMap<String, String>,
    /// Query parameters.
    pub query: BTreeMap<String, String>,
    /// Extraction rules returning `remain_kwh`.
    pub extract: Vec<ExtractRule>,
}

/// `[utilities.ip_probe]` dual-stack public IP echo URLs.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct IpProbeConfig {
    /// Legacy single plain-text IPv4 echo endpoint.
    pub ipv4_url: String,
    /// Legacy single plain-text IPv6 echo endpoint.
    pub ipv6_url: String,
    /// Ordered candidate plain-text IPv4 echo endpoints.
    pub ipv4_urls: Vec<String>,
    /// Ordered candidate plain-text IPv6 echo endpoints.
    pub ipv6_urls: Vec<String>,
}

/// `[utilities.ip_location]` geolocation lookup configuration.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct IpLocationConfig {
    /// Service attribution label.
    pub provider_name: String,
    /// Service website URL.
    pub provider_site: String,
    /// API endpoint URL.
    pub url: String,
    /// Query parameters (`ip = "{{input.ip}}"`).
    pub query: BTreeMap<String, String>,
    /// Optional field mapping (`country`, `province`, `city`, `isp`).
    pub fields: BTreeMap<String, String>,
}

/// `[[utilities.speed_test]]` target configuration.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct SpeedtestSiteConfig {
    /// Stable identifier.
    pub id: String,
    /// Display title.
    pub name: String,
    /// Target speed-test URL.
    pub url: String,
    /// Network label (`intranet` / `ipv6` / `internet`).
    pub network_type: String,
}

/// `[guides]` campus tips & help references.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct GuidesConfig {
    /// Billing policy summary shown in UI.
    pub billing_tip: String,
    /// External video/guide URL about random MAC handling.
    pub mac_random_hint_video: String,
}
