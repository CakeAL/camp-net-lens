//! Core error types, normalized domain DTOs, and declarative provider schema for `camp-net-lens`.
//!
//! This crate has zero UI or framework coupling and compiles offline across all four targets
//! (macOS, Windows, iOS, and Android).

pub mod error;
pub mod models;
pub mod provider;

pub use error::{CampNetError, ErrorCode, ErrorPayload};
pub use models::{
    AccentMode, AccountCredential, AppSettings, AppearanceMode, BoundMac, DashboardSummary,
    ElectricLedger, ElectricReading, IpLocationInfo, LocalInterfaceMac, LocalMacProbeResult,
    MonthlyBill, NamedLink, OnlineDevice, OnlineLogEntry, OnlineLogPage, PortalLoginResult,
    ProviderCapabilities, ProviderSummary, PublicIpStatus, SessionRecord, SessionSnapshot,
    SpeedtestSite, SystemAccentInfo, YearlyBill,
};
pub use provider::{
    AmmeterConfig, AssertRule, EndpointConfig, ExtractRule, ExtractSource, FlowConfig,
    GuidesConfig, HttpMethod, IpLocationConfig, IpProbeConfig, OutputMapConfig, ProviderConfig,
    ProviderMeta, RequestStep, RetryPolicy, RowFormat, SUPPORTED_SCHEMA_VERSION, ServiceConfig,
    SpeedtestSiteConfig, TimeoutErrorSpec, TransportConfig, TransportMode, UtilitiesConfig,
    WebVpnConfig, WebVpnEngine,
};

#[cfg(test)]
mod tests {
    use super::*;

    fn minimal_valid_toml() -> &'static str {
        r#"
[meta]
id = "example-uni"
name = "Example University"
short_name = "EXU"
campus_domain = "example.edu"
schema_version = 1
maintainers = ["Maintainer"]
tags = ["drcom"]

[capabilities]
portal_login = true
self_service = true
webvpn = true
ammeter = true
mac_management = true

[transport.webvpn]
engine = "wrdvpn_aes_128_cfb"
host = "https://webvpn.example.edu"
key = "examplekey123456"
iv = "exampleiv1234567"
zero_pad = true

[[transport.webvpn.login_steps]]
id = "vpn_login"
method = "POST"
url = "https://webvpn.example.edu/do-login"

[service]
base_url = "https://self.example.edu"

[[flows.self_service_login.steps]]
id = "login_verify"
method = "POST"
url = "{{service.base_url}}/Self/login/verify"

[[flows.portal_login.steps]]
id = "probe_portal"
method = "GET"
race_urls = ["http://login.example.edu", "http://192.0.2.10"]
no_redirect = true

[[flows.fetch_macs.steps]]
id = "mac_list"
method = "GET"
url = "{{service.base_url}}/Self/service/getMacList"

[endpoints.dashboard]
method = "GET"
url = "{{service.base_url}}/Self/dashboard"

[endpoints.dashboard.output_map]
user_name = "$.userName"
left_flow_mb = "$.leftFlow"

[utilities.ammeter]
method = "POST"
url = "https://power.example.edu/query"

[utilities.ip_location]
provider_name = "example-ip"
url = "https://ip.example.edu/lookup"

[[utilities.speed_test]]
id = "intranet"
name = "Campus Intranet"
url = "https://speed.example.edu/"
network_type = "intranet"
"#
    }

    #[test]
    fn parses_valid_provider_toml_and_projects_summary() {
        let parsed = ProviderConfig::from_toml_str(minimal_valid_toml())
            .expect("valid example provider TOML should parse");
        let summary = parsed.summary(true);
        assert_eq!(summary.id, "example-uni");
        assert_eq!(summary.short_name, "EXU");
        assert!(summary.builtin);
        assert!(summary.capabilities.portal_login);
        assert!(summary.capabilities.ip_geo);
        assert!(summary.capabilities.speed_test);
        assert_eq!(summary.speedtest_sites.len(), 1);
        assert_eq!(
            parsed
                .endpoints
                .get("dashboard")
                .and_then(|e| e.output_map.as_ref())
                .and_then(|m| m.flat_fields.get("left_flow_mb"))
                .map(String::as_str),
            Some("$.leftFlow")
        );
    }

    #[test]
    fn rejects_empty_meta_id_and_invalid_slug() {
        let empty_id = minimal_valid_toml().replace(r#"id = "example-uni""#, r#"id = """#);
        let err = ProviderConfig::from_toml_str(&empty_id).unwrap_err();
        assert_eq!(err.code(), ErrorCode::InvalidConfig);

        let bad_slug = minimal_valid_toml().replace(r#"id = "example-uni""#, r#"id = "Bad Slug!""#);
        let err = ProviderConfig::from_toml_str(&bad_slug).unwrap_err();
        assert_eq!(err.code(), ErrorCode::InvalidConfig);
    }

    #[test]
    fn rejects_unsupported_schema_version() {
        let bad_schema = minimal_valid_toml().replace("schema_version = 1", "schema_version = 99");
        let err = ProviderConfig::from_toml_str(&bad_schema).unwrap_err();
        assert_eq!(err.code(), ErrorCode::InvalidConfig);
    }

    #[test]
    fn rejects_enabled_capability_without_matching_section() {
        let no_webvpn = minimal_valid_toml().replace("[transport.webvpn]", "[transport.disabled]");
        let mut config: ProviderConfig = toml::from_str(&no_webvpn).unwrap();
        config.transport.webvpn = None;
        let err = config.validate().unwrap_err();
        assert_eq!(err.code(), ErrorCode::InvalidConfig);

        let no_portal =
            minimal_valid_toml().replace("[[flows.portal_login.steps]]", "[[flows.other.steps]]");
        let err = ProviderConfig::from_toml_str(&no_portal).unwrap_err();
        assert_eq!(err.code(), ErrorCode::InvalidConfig);
    }

    #[test]
    fn round_trips_app_settings_and_error_payload() {
        let settings = AppSettings {
            active_provider_id: "example-uni".to_owned(),
            accent_mode: AccentMode::System,
            appearance: AppearanceMode::Dark,
            ..AppSettings::default()
        };
        let encoded = serde_json::to_string(&settings).unwrap();
        let decoded: AppSettings = serde_json::from_str(&encoded).unwrap();
        assert_eq!(decoded, settings);

        let payload =
            CampNetError::from_code(ErrorCode::AlreadyOnline, "already signed in").to_payload();
        assert_eq!(payload.code, ErrorCode::AlreadyOnline);
        assert_eq!(payload.message, "already signed in");
    }
}
