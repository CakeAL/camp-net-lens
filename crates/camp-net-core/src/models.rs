//! Normalized cross-platform domain models shared across engine, sync, native bridge, and UI.

use serde::{Deserialize, Serialize};

use crate::error::ErrorPayload;

/// Capability flags exposed by a campus network provider configuration.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct ProviderCapabilities {
    /// Supports one-click campus Portal/Wi-Fi authentication.
    pub portal_login: bool,
    /// Supports self-service account authentication and dashboard queries.
    pub self_service: bool,
    /// Supports WebVPN tunnel authentication and URL rewriting.
    pub webvpn: bool,
    /// Supports listing currently active online devices.
    pub online_devices: bool,
    /// Supports kicking an active session offline.
    pub kick_offline: bool,
    /// Supports listing bound/registered MAC addresses.
    pub mac_management: bool,
    /// Supports renaming bound MAC aliases.
    pub mac_rename: bool,
    /// Supports yearly/monthly billing summaries.
    pub yearly_bill: bool,
    /// Supports detailed connection session logs and heatmap aggregation.
    pub online_logs: bool,
    /// Supports dormitory electricity / ammeter balance queries.
    pub ammeter: bool,
    /// Supports configured speed-test targets.
    pub speed_test: bool,
    /// Supports bidirectional WebVPN URL conversion tool.
    pub webvpn_translator: bool,
    /// Supports IP geolocation lookup utility.
    pub ip_geo: bool,
}

/// Speed-test endpoint entry configured by a provider.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct SpeedtestSite {
    /// Stable identifier within the provider.
    pub id: String,
    /// Display name shown in the UI selector.
    pub name: String,
    /// Target speed-test page URL.
    pub url: String,
    /// Network classification (e.g., `intranet` or `ipv6`).
    pub network_type: String,
}

/// Normalized summary of an available campus provider shown in settings and selectors.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct ProviderSummary {
    /// Unique provider slug (e.g., `ustb`).
    pub id: String,
    /// Full institution name.
    pub name: String,
    /// Short abbreviation/acronym.
    pub short_name: String,
    /// Primary campus domain name.
    pub campus_domain: String,
    /// Configuration schema version.
    pub schema_version: u32,
    /// Whether this provider ships built-in with the application.
    pub builtin: bool,
    /// Enabled feature capabilities for UI gating.
    pub capabilities: ProviderCapabilities,
    /// Configured speed-test endpoints.
    pub speedtest_sites: Vec<SpeedtestSite>,
    /// Quick-access campus resource URLs (key -> URL).
    pub links: Vec<NamedLink>,
    /// Optional billing/troubleshooting guide notes.
    pub billing_tip: String,
}

/// Key-value named external link defined by a provider.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct NamedLink {
    /// Semantic link key (e.g., `change_password`).
    pub key: String,
    /// Target HTTP/HTTPS URL.
    pub url: String,
}

/// Stored campus account credential entry.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct AccountCredential {
    /// Campus student/staff account ID.
    pub username: String,
    /// Account password.
    pub password: String,
    /// Optional display label for multi-account switching.
    pub label: String,
}

/// Active online session attached to the current campus account.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct OnlineDevice {
    /// Stable list item ID (matches `session_id` or fallback composite).
    pub id: String,
    /// Server-side session identifier used to kick the device offline.
    pub session_id: String,
    /// Assigned IPv4/IPv6 address.
    pub ip: String,
    /// Device MAC address (if reported).
    pub mac: String,
    /// Formatted login timestamp.
    pub login_time: String,
    /// Terminal/device category or host name.
    pub device_type: String,
    /// Host name reported by the access controller.
    pub host_name: String,
    /// Session duration in seconds.
    pub use_time_sec: u64,
    /// Downlink traffic in KB.
    pub down_flow_kb: f64,
    /// Uplink traffic in KB.
    pub up_flow_kb: f64,
}

/// Recent login history item displayed on the overview page.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct SessionRecord {
    /// Stable row identifier.
    pub id: String,
    /// Session start epoch milliseconds (or 0 if unavailable).
    pub login_time_ms: i64,
    /// Session end epoch milliseconds.
    pub logout_time_ms: i64,
    /// Client IP address.
    pub ip: String,
    /// Client MAC address.
    pub mac: String,
    /// Consumed flow in MB.
    pub used_flow_mb: f64,
    /// Session duration in minutes.
    pub duration_min: f64,
    /// Billed cost for the session.
    pub cost_money: f64,
    /// Terminal category or device name.
    pub device_type: String,
}

/// Normalized dashboard metrics and active sessions for the signed-in account.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct DashboardSummary {
    /// Student/staff account identifier.
    pub account: String,
    /// Account holder's display name.
    pub user_name: String,
    /// Subscribed network plan/package name.
    pub package_name: String,
    /// Remaining included traffic in MB.
    pub left_flow_mb: f64,
    /// Package baseline traffic allowance in MB (`flowStart`).
    pub total_flow_mb: f64,
    /// Calculated consumed traffic in MB.
    pub used_flow_mb: f64,
    /// Remaining account currency balance.
    pub left_money: f64,
    /// Package expiration epoch milliseconds (or formatted date text).
    pub invalid_date_ms: i64,
    /// Formatted expiration date string (e.g., `2026-12-31`).
    pub invalid_date_label: String,
    /// Campus/IPv4 downlink traffic in MB.
    pub internet_down_mb: f64,
    /// Campus/IPv4 uplink traffic in MB.
    pub internet_up_mb: f64,
    /// External/IPv6 downlink traffic in MB.
    pub chinanet_down_mb: f64,
    /// External/IPv6 uplink traffic in MB.
    pub chinanet_up_mb: f64,
    /// Bandwidth limit or rate-policy label.
    pub flow_rate_label: String,
    /// Whether the session is currently tunneled over WebVPN.
    pub via_webvpn: bool,
    /// Currently online devices.
    pub online_devices: Vec<OnlineDevice>,
    /// Recent login history records.
    pub recent_history: Vec<SessionRecord>,
}

/// Single monthly billing statement row.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct MonthlyBill {
    /// Stable row identifier.
    pub id: String,
    /// Month index (1..=12) or sequential period index.
    pub month: u32,
    /// Period start epoch milliseconds.
    pub start_time_ms: i64,
    /// Period end epoch milliseconds.
    pub end_time_ms: i64,
    /// Subscription/user group type label.
    pub user_type: String,
    /// Base monthly fee.
    pub base_money: f64,
    /// Usage/overage currency charged.
    pub used_money: f64,
    /// Total online minutes during the period.
    pub used_time_min: f64,
    /// Total consumed flow in MB.
    pub used_flow_mb: f64,
}

/// Annual billing summary with monthly breakdown.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct YearlyBill {
    /// Four-digit query year.
    pub year: i32,
    /// Monthly statement rows.
    pub months: Vec<MonthlyBill>,
    /// Total billed currency for the year.
    pub total_money: f64,
    /// Total consumed traffic in MB.
    pub total_flow_mb: f64,
    /// Total online duration in minutes.
    pub total_time_min: f64,
}

/// Individual session log entry returned from online log queries.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct OnlineLogEntry {
    /// Stable row identifier.
    pub id: String,
    /// Login epoch milliseconds.
    pub login_time_ms: i64,
    /// Logout epoch milliseconds.
    pub logout_time_ms: i64,
    /// Session duration in minutes.
    pub duration_min: f64,
    /// Total traffic in MB.
    pub total_flow_mb: f64,
    /// Billed currency for this session.
    pub cost_money: f64,
    /// IPv4 upload traffic in MB.
    pub ipv4_up_mb: f64,
    /// IPv4 download traffic in MB.
    pub ipv4_down_mb: f64,
    /// IPv6 upload traffic in MB.
    pub ipv6_up_mb: f64,
    /// IPv6 download traffic in MB.
    pub ipv6_down_mb: f64,
    /// Assigned IPv4 address.
    pub ipv4_addr: String,
    /// Assigned IPv6 address.
    pub ipv6_addr: String,
}

/// Online connection log query result across a date range.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct OnlineLogPage {
    /// Inclusive query start date (`YYYY-MM-DD`).
    pub start_date: String,
    /// Inclusive query end date (`YYYY-MM-DD`).
    pub end_date: String,
    /// Total matched sessions reported by the server.
    pub total_count: u64,
    /// Total cost across the queried range.
    pub total_cost_money: f64,
    /// Total online minutes across the queried range.
    pub total_time_min: f64,
    /// Total flow in MB across the queried range.
    pub total_flow_mb: f64,
    /// Total IPv4 download flow in MB across the queried range.
    pub ipv4_down_mb: f64,
    /// Total IPv4 upload flow in MB across the queried range.
    pub ipv4_up_mb: f64,
    /// Total IPv6 download flow in MB across the queried range.
    pub ipv6_down_mb: f64,
    /// Total IPv6 upload flow in MB across the queried range.
    pub ipv6_up_mb: f64,
    /// Normalized log entries.
    pub entries: Vec<OnlineLogEntry>,
}

/// MAC address bound to the user's self-service account.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct BoundMac {
    /// Stable row identifier (normalized MAC string).
    pub id: String,
    /// Device MAC address.
    pub mac: String,
    /// User-assigned terminal alias.
    pub alias: String,
    /// Terminal device type reported by server.
    pub device_type: String,
    /// Whether this device currently has an active online session.
    pub online: bool,
    /// Whether device is registered as dumb terminal (`isDumb`).
    pub is_dumb: bool,
    /// Last login timestamp text.
    pub last_login: String,
    /// Last assigned IP address.
    pub last_ip: String,
}

/// Local network adapter descriptor discovered on desktop platforms.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct LocalInterfaceMac {
    /// Interface name (e.g., `en0`, `Wi-Fi`).
    pub name: String,
    /// Hardware MAC address (`XX:XX:XX:XX:XX:XX`), if available.
    pub mac: String,
    /// Bound IPv4/IPv6 addresses on this adapter.
    pub ips: Vec<String>,
}

/// Result of probing local network interface MAC addresses.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct LocalMacProbeResult {
    /// `true` on desktop OSes where adapter MAC enumeration is allowed.
    pub supported: bool,
    /// Explanation when `supported == false` (e.g., iOS/Android privacy restrictions).
    pub reason: String,
    /// Discovered interfaces and their MAC/IP addresses.
    pub interfaces: Vec<LocalInterfaceMac>,
}

/// Probed public IPv4 and IPv6 addresses.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct PublicIpStatus {
    /// Public IPv4 address or empty string if unavailable.
    pub ipv4: String,
    /// Public IPv6 address or empty string if unavailable.
    pub ipv6: String,
}

/// IP geolocation lookup result.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct IpLocationInfo {
    /// Queried IP address.
    pub ip: String,
    /// Country or region.
    pub country: String,
    /// Province/state.
    pub province: String,
    /// City name.
    pub city: String,
    /// ISP/operator label.
    pub isp: String,
    /// Normalized display summary.
    pub summary: String,
}

/// Single daily electricity balance snapshot.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct ElectricReading {
    /// Stable ID (date string `YYYY-MM-DD`).
    pub id: String,
    /// Reading date (`YYYY-MM-DD`).
    pub date: String,
    /// Remaining electricity in kWh.
    pub remain_kwh: f64,
    /// Estimated daily average consumption delta since previous reading.
    pub daily_average_kwh: f64,
}

/// Dormitory ammeter balance history ledger.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct ElectricLedger {
    /// Bound ammeter identifier.
    pub ammeter_number: String,
    /// Most recent remaining electricity reading in kWh.
    pub latest_remain_kwh: Option<f64>,
    /// Daily average consumption delta from the most recent reading pair.
    pub latest_average_kwh: Option<f64>,
    /// Chronological readings persisted locally.
    pub readings: Vec<ElectricReading>,
}

/// Result of a one-click campus Portal Wi-Fi login attempt.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct PortalLoginResult {
    /// Whether authentication succeeded.
    pub success: bool,
    /// Whether IPv6 redirect path was used during login.
    pub via_ipv6: bool,
    /// Number of attempts executed.
    pub attempts: u32,
    /// Status message suitable for toast feedback.
    pub message: String,
}

/// Adaptive theme accent mode built on top of Proposal A Neutral surfaces.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AccentMode {
    /// NSH Official Neutral monochrome accent (`#18181B` / `#FAFAFA`).
    Neutral,
    /// Reads the host OS accent color (macOS/Windows) with graceful neutral fallback.
    System,
    /// Cool slate preset.
    Slate,
    /// Classic cobalt blue preset.
    Blue,
    /// Emerald green preset.
    #[default]
    Emerald,
    /// Warm amber preset.
    Amber,
    /// Soft rose preset.
    Rose,
}

/// Application light/dark color scheme preference.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AppearanceMode {
    /// Follow OS light/dark appearance automatically.
    #[default]
    System,
    /// Force light appearance.
    Light,
    /// Force dark appearance.
    Dark,
}

/// Result of probing the operating system's accent color.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct SystemAccentInfo {
    /// Whether OS accent color reading succeeded.
    pub supported: bool,
    /// Hex color string (e.g., `#007AFF`) if supported.
    pub hex: String,
    /// Diagnostic source string (e.g., `macos-ns-color`, `windows-dwm`, `fallback`).
    pub source: String,
}

/// Persisted application configuration owned by Rust (`camp-net-sync`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
#[non_exhaustive]
pub struct AppSettings {
    /// Selected campus provider ID.
    pub active_provider_id: String,
    /// Saved campus accounts.
    pub accounts: Vec<AccountCredential>,
    /// Index of the active account in `accounts`.
    pub active_account_index: usize,
    /// Saved dormitory ammeter number.
    pub ammeter_number: String,
    /// Preferred light/dark mode.
    pub appearance: AppearanceMode,
    /// Preferred accent adaptation mode.
    pub accent_mode: AccentMode,
    /// Optional custom background image path.
    pub background_image_path: String,
    /// Custom background opacity (`0.0..=1.0`).
    pub background_opacity: f64,
    /// Custom background blur radius in logical px.
    pub background_blur: f64,
    /// Keep the desktop application in the notification area.
    pub tray_enabled: bool,
    /// Widget refresh interval in hours (1–12).
    pub widget_hours: u32,
    /// Stable names of cards visible in the tray popup.
    pub tray_cards: Vec<String>,
    /// Show the Portal Wi-Fi login button in the tray popup.
    pub tray_portal_login: bool,
    /// Whether the desktop sidebar is collapsed.
    pub sidebar_collapsed: bool,
    /// Auto-trigger Portal Wi-Fi auth on startup when enabled.
    pub auto_login_portal: bool,
    /// Auto-sign in to self-service backend on startup when enabled.
    pub auto_login_self_service: bool,
    /// Allow fallback to WebVPN when direct self-service cannot reach campus.
    pub use_webvpn_fallback: bool,
    /// Enable native desktop translucent vibrancy/Mica backdrop on macOS and Windows.
    pub window_vibrancy: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            active_provider_id: String::new(),
            accounts: Vec::new(),
            active_account_index: 0,
            ammeter_number: String::new(),
            appearance: AppearanceMode::System,
            accent_mode: AccentMode::default(),
            background_image_path: String::new(),
            background_opacity: 0.25,
            background_blur: 0.0,
            tray_enabled: false,
            widget_hours: 2,
            tray_cards: ["remaining", "today", "ipv4", "ipv6", "balance", "electric"]
                .map(String::from)
                .into(),
            tray_portal_login: true,
            sidebar_collapsed: false,
            auto_login_portal: false,
            auto_login_self_service: false,
            use_webvpn_fallback: true,
            window_vibrancy: true,
        }
    }
}

/// Reactive session snapshot mirrored to TSX stores via `onStateChange`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct SessionSnapshot {
    /// Whether the self-service session is currently authenticated.
    pub authenticated: bool,
    /// Whether an auth or refresh request is currently in progress.
    pub loading: bool,
    /// Whether the active self-service session runs through WebVPN.
    pub via_webvpn: bool,
    /// Active provider identifier.
    pub provider_id: String,
    /// Username currently signed in (or selected).
    pub active_username: String,
    /// Latest error payload, cleared on successful operation.
    pub last_error: Option<ErrorPayload>,
    /// Latest normalized dashboard summary when authenticated.
    pub dashboard: Option<DashboardSummary>,
}
