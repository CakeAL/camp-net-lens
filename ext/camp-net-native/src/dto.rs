//! `JsObject` and `PropEnum` data transfer types exposed to TSX.

use std::path::PathBuf;

use camp_net_core as core;
use nsh_core::prelude::*;

/// Resolves the default local application data directory, honoring explicit overrides for tests.
pub(crate) fn resolve_data_dir(override_dir: Option<String>) -> PathBuf {
    if let Some(dir) = override_dir
        && !dir.trim().is_empty()
    {
        return PathBuf::from(dir.trim());
    }
    if let Some(dir) = std::env::var_os("CAMP_NET_LENS_DATA_DIR").filter(|dir| !dir.is_empty()) {
        return PathBuf::from(dir);
    }
    #[cfg(target_os = "macos")]
    if let Some(home) = std::env::var_os("HOME") {
        return PathBuf::from(home)
            .join("Library")
            .join("Application Support")
            .join("camp-net-lens");
    }
    #[cfg(target_os = "windows")]
    if let Some(appdata) = std::env::var_os("APPDATA") {
        return PathBuf::from(appdata).join("camp-net-lens");
    }
    if let Some(home) = std::env::var_os("HOME") {
        return PathBuf::from(home).join(".camp-net-lens");
    }
    std::env::temp_dir().join("camp-net-lens")
}

/// Structured native error payload returned on `SessionSnapshot` or diagnostic checks.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsErrorPayload {
    /// Machine-readable error code (e.g., `INVALID_CREDENTIALS`, `NOT_ON_CAMPUS`).
    pub code: String,
    /// Human-readable error message.
    pub message: String,
}

impl From<&core::ErrorPayload> for JsErrorPayload {
    fn from(value: &core::ErrorPayload) -> Self {
        Self {
            code: value.code.as_str().to_owned(),
            message: value.message.clone(),
        }
    }
}

/// Adaptive theme accent mode matching `AccentMode` in `camp-net-core`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, PropEnum)]
pub enum JsAccentMode {
    /// NSH Official Neutral monochrome accent.
    Neutral,
    /// Dynamically sample the host OS accent color with neutral fallback.
    System,
    /// Cool slate preset.
    Slate,
    /// Cobalt blue preset.
    Blue,
    /// Emerald green preset.
    #[default]
    Emerald,
    /// Warm amber preset.
    Amber,
    /// Soft rose preset.
    Rose,
}

impl From<core::AccentMode> for JsAccentMode {
    fn from(v: core::AccentMode) -> Self {
        match v {
            core::AccentMode::Neutral => Self::Neutral,
            core::AccentMode::System => Self::System,
            core::AccentMode::Slate => Self::Slate,
            core::AccentMode::Blue => Self::Blue,
            core::AccentMode::Emerald => Self::Emerald,
            core::AccentMode::Amber => Self::Amber,
            core::AccentMode::Rose => Self::Rose,
        }
    }
}

impl From<JsAccentMode> for core::AccentMode {
    fn from(v: JsAccentMode) -> Self {
        match v {
            JsAccentMode::Neutral => Self::Neutral,
            JsAccentMode::System => Self::System,
            JsAccentMode::Slate => Self::Slate,
            JsAccentMode::Blue => Self::Blue,
            JsAccentMode::Emerald => Self::Emerald,
            JsAccentMode::Amber => Self::Amber,
            JsAccentMode::Rose => Self::Rose,
        }
    }
}

/// Light/dark color scheme preference.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, PropEnum)]
pub enum JsAppearanceMode {
    /// Follow the operating system appearance.
    #[default]
    System,
    /// Always use light appearance.
    Light,
    /// Always use dark appearance.
    Dark,
}

impl From<core::AppearanceMode> for JsAppearanceMode {
    fn from(v: core::AppearanceMode) -> Self {
        match v {
            core::AppearanceMode::System => Self::System,
            core::AppearanceMode::Light => Self::Light,
            core::AppearanceMode::Dark => Self::Dark,
        }
    }
}

impl From<JsAppearanceMode> for core::AppearanceMode {
    fn from(v: JsAppearanceMode) -> Self {
        match v {
            JsAppearanceMode::System => Self::System,
            JsAppearanceMode::Light => Self::Light,
            JsAppearanceMode::Dark => Self::Dark,
        }
    }
}

/// Feature capability flags declared by the active campus provider.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsProviderCapabilities {
    /// One-click campus Portal/Wi-Fi authentication support.
    pub portal_login: bool,
    /// Self-service dashboard and authentication support.
    pub self_service: bool,
    /// WebVPN tunnel authentication and URL encryption support.
    pub webvpn: bool,
    /// Active online devices listing support.
    pub online_devices: bool,
    /// Remote session kick-offline support.
    pub kick_offline: bool,
    /// Bound MAC management support.
    pub mac_management: bool,
    /// Bound MAC alias renaming support.
    pub mac_rename: bool,
    /// Yearly billing statement query support.
    pub yearly_bill: bool,
    /// Connection log history and heatmap query support.
    pub online_logs: bool,
    /// Dormitory electricity/ammeter query support.
    pub ammeter: bool,
    /// Built-in speed-test targets support.
    pub speed_test: bool,
    /// Bidirectional WebVPN URL converter tool support.
    pub webvpn_translator: bool,
    /// Public IP geolocation lookup support.
    pub ip_geo: bool,
}

impl From<&core::ProviderCapabilities> for JsProviderCapabilities {
    fn from(c: &core::ProviderCapabilities) -> Self {
        Self {
            portal_login: c.portal_login,
            self_service: c.self_service,
            webvpn: c.webvpn,
            online_devices: c.online_devices,
            kick_offline: c.kick_offline,
            mac_management: c.mac_management,
            mac_rename: c.mac_rename,
            yearly_bill: c.yearly_bill,
            online_logs: c.online_logs,
            ammeter: c.ammeter,
            speed_test: c.speed_test,
            webvpn_translator: c.webvpn_translator,
            ip_geo: c.ip_geo,
        }
    }
}

/// Speed-test site target declared by a campus provider.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsSpeedtestSite {
    /// Stable site identifier.
    pub id: String,
    /// Human-readable site title.
    pub name: String,
    /// Speed-test web page URL.
    pub url: String,
    /// Network classification (`intranet`, `ipv6`, or `internet`).
    pub network_type: String,
}

/// Named campus quick link exported from `[links]`.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsNamedLink {
    /// Link semantic identifier.
    pub key: String,
    /// Target URL.
    pub url: String,
}

/// Lightweight campus provider metadata exposed to TSX selectors and capability guards.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsProviderSummary {
    /// Unique lowercase provider slug.
    pub id: String,
    /// Full institution display name.
    pub name: String,
    /// Short acronym.
    pub short_name: String,
    /// Primary campus domain name.
    pub campus_domain: String,
    /// Declarative configuration schema version.
    pub schema_version: u32,
    /// `true` when bundled into the app binary.
    pub builtin: bool,
    /// Capability matrix enabling or hiding UI sections.
    pub capabilities: JsProviderCapabilities,
    /// Configured speed-test sites.
    pub speedtest_sites: Vec<JsSpeedtestSite>,
    /// Quick external links for the active provider.
    pub links: Vec<JsNamedLink>,
    /// Campus billing guidance text.
    pub billing_tip: String,
}

impl From<&core::ProviderSummary> for JsProviderSummary {
    fn from(s: &core::ProviderSummary) -> Self {
        Self {
            id: s.id.clone(),
            name: s.name.clone(),
            short_name: s.short_name.clone(),
            campus_domain: s.campus_domain.clone(),
            schema_version: s.schema_version,
            builtin: s.builtin,
            capabilities: JsProviderCapabilities::from(&s.capabilities),
            speedtest_sites: s
                .speedtest_sites
                .iter()
                .map(|site| JsSpeedtestSite {
                    id: site.id.clone(),
                    name: site.name.clone(),
                    url: site.url.clone(),
                    network_type: site.network_type.clone(),
                })
                .collect(),
            links: s
                .links
                .iter()
                .map(|l| JsNamedLink {
                    key: l.key.clone(),
                    url: l.url.clone(),
                })
                .collect(),
            billing_tip: s.billing_tip.clone(),
        }
    }
}

/// Saved account credential entry.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsAccountCredential {
    /// Student or staff login ID.
    pub username: String,
    /// Account password.
    pub password: String,
    /// Optional custom label.
    pub label: String,
}

impl From<&core::AccountCredential> for JsAccountCredential {
    fn from(a: &core::AccountCredential) -> Self {
        Self {
            username: a.username.clone(),
            password: a.password.clone(),
            label: a.label.clone(),
        }
    }
}

impl From<&JsAccountCredential> for core::AccountCredential {
    fn from(a: &JsAccountCredential) -> Self {
        let mut out = Self::default();
        out.username = a.username.clone();
        out.password = a.password.clone();
        out.label = a.label.clone();
        out
    }
}

/// Active online device session entry.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsOnlineDevice {
    /// Stable virtualized list key.
    pub id: String,
    /// Server-side session ID for kicking offline.
    pub session_id: String,
    /// Device IP address.
    pub ip: String,
    /// Device MAC address.
    pub mac: String,
    /// Login timestamp display string.
    pub login_time: String,
    /// Device type or OS classification.
    pub device_type: String,
    /// Device host name.
    pub host_name: String,
    /// Session duration in seconds.
    pub use_time_sec: u32,
    /// Downlink traffic in KB.
    pub down_flow_kb: f64,
    /// Uplink traffic in KB.
    pub up_flow_kb: f64,
}

impl From<&core::OnlineDevice> for JsOnlineDevice {
    fn from(d: &core::OnlineDevice) -> Self {
        Self {
            id: d.id.clone(),
            session_id: d.session_id.clone(),
            ip: d.ip.clone(),
            mac: d.mac.clone(),
            login_time: d.login_time.clone(),
            device_type: d.device_type.clone(),
            host_name: d.host_name.clone(),
            use_time_sec: d.use_time_sec.min(u32::MAX as u64) as u32,
            down_flow_kb: d.down_flow_kb,
            up_flow_kb: d.up_flow_kb,
        }
    }
}

/// Historical session summary record displayed on the overview page.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsSessionRecord {
    /// Stable virtualized list key.
    pub id: String,
    /// Session login epoch milliseconds.
    pub login_time_ms: f64,
    /// Session logout epoch milliseconds.
    pub logout_time_ms: f64,
    /// Assigned IP address.
    pub ip: String,
    /// Client MAC address.
    pub mac: String,
    /// Consumed traffic in MB.
    pub used_flow_mb: f64,
    /// Session duration in minutes.
    pub duration_min: f64,
    /// Billed cost currency.
    pub cost_money: f64,
    /// Device category label.
    pub device_type: String,
}

impl From<&core::SessionRecord> for JsSessionRecord {
    fn from(r: &core::SessionRecord) -> Self {
        Self {
            id: r.id.clone(),
            login_time_ms: r.login_time_ms as f64,
            logout_time_ms: r.logout_time_ms as f64,
            ip: r.ip.clone(),
            mac: r.mac.clone(),
            used_flow_mb: r.used_flow_mb,
            duration_min: r.duration_min,
            cost_money: r.cost_money,
            device_type: r.device_type.clone(),
        }
    }
}

/// Normalized account dashboard summary.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsDashboardSummary {
    /// Student or staff account identifier.
    pub account: String,
    /// Real user display name.
    pub user_name: String,
    /// Active billing plan name.
    pub package_name: String,
    /// Remaining included traffic in MB.
    pub left_flow_mb: f64,
    /// Monthly included allowance in MB.
    pub total_flow_mb: f64,
    /// Calculated consumed traffic in MB.
    pub used_flow_mb: f64,
    /// Remaining account currency balance.
    pub left_money: f64,
    /// Formatted package expiration label (`YYYY-MM-DD`).
    pub invalid_date_label: String,
    /// Campus/IPv4 downlink traffic in MB.
    pub internet_down_mb: f64,
    /// Campus/IPv4 uplink traffic in MB.
    pub internet_up_mb: f64,
    /// External/IPv6 downlink traffic in MB.
    pub chinanet_down_mb: f64,
    /// External/IPv6 uplink traffic in MB.
    pub chinanet_up_mb: f64,
    /// Rate-limit description label.
    pub flow_rate_label: String,
    /// Whether this dashboard was loaded via WebVPN.
    pub via_webvpn: bool,
    /// Active online devices.
    pub online_devices: Vec<JsOnlineDevice>,
    /// Recent login history rows.
    pub recent_history: Vec<JsSessionRecord>,
}

impl From<&core::DashboardSummary> for JsDashboardSummary {
    fn from(d: &core::DashboardSummary) -> Self {
        Self {
            account: d.account.clone(),
            user_name: d.user_name.clone(),
            package_name: d.package_name.clone(),
            left_flow_mb: d.left_flow_mb,
            total_flow_mb: d.total_flow_mb,
            used_flow_mb: d.used_flow_mb,
            left_money: d.left_money,
            invalid_date_label: d.invalid_date_label.clone(),
            internet_down_mb: d.internet_down_mb,
            internet_up_mb: d.internet_up_mb,
            chinanet_down_mb: d.chinanet_down_mb,
            chinanet_up_mb: d.chinanet_up_mb,
            flow_rate_label: d.flow_rate_label.clone(),
            via_webvpn: d.via_webvpn,
            online_devices: d.online_devices.iter().map(JsOnlineDevice::from).collect(),
            recent_history: d.recent_history.iter().map(JsSessionRecord::from).collect(),
        }
    }
}

/// Reactive session snapshot emitted to TSX stores.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsSessionSnapshot {
    /// Whether an authenticated self-service session is active.
    pub authenticated: bool,
    /// Whether an auth/refresh request is in progress.
    pub loading: bool,
    /// Whether current self-service calls run through WebVPN.
    pub via_webvpn: bool,
    /// Active campus provider ID.
    pub provider_id: String,
    /// Active student/staff account ID.
    pub active_username: String,
    /// Latest structured error payload when the last call failed.
    pub last_error: Option<JsErrorPayload>,
    /// Latest normalized dashboard summary when authenticated.
    pub dashboard: Option<JsDashboardSummary>,
}

impl From<&core::SessionSnapshot> for JsSessionSnapshot {
    fn from(s: &core::SessionSnapshot) -> Self {
        Self {
            authenticated: s.authenticated,
            loading: s.loading,
            via_webvpn: s.via_webvpn,
            provider_id: s.provider_id.clone(),
            active_username: s.active_username.clone(),
            last_error: s.last_error.as_ref().map(JsErrorPayload::from),
            dashboard: s.dashboard.as_ref().map(JsDashboardSummary::from),
        }
    }
}

/// Monthly billing statement row.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsMonthlyBill {
    /// Stable virtualized list key.
    pub id: String,
    /// Month number (`1..=12`).
    pub month: u32,
    /// Period start epoch milliseconds.
    pub start_time_ms: f64,
    /// Period end epoch milliseconds.
    pub end_time_ms: f64,
    /// User plan group label.
    pub user_type: String,
    /// Base monthly fee.
    pub base_money: f64,
    /// Billed usage amount.
    pub used_money: f64,
    /// Total online duration in minutes.
    pub used_time_min: f64,
    /// Total consumed flow in MB.
    pub used_flow_mb: f64,
}

/// Annual billing summary response.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsYearlyBill {
    /// Four-digit query year.
    pub year: i32,
    /// Monthly breakdown rows.
    pub months: Vec<JsMonthlyBill>,
    /// Total billed currency across the year.
    pub total_money: f64,
    /// Total consumed traffic in MB across the year.
    pub total_flow_mb: f64,
    /// Total online minutes across the year.
    pub total_time_min: f64,
}

impl From<&core::YearlyBill> for JsYearlyBill {
    fn from(y: &core::YearlyBill) -> Self {
        Self {
            year: y.year,
            months: y
                .months
                .iter()
                .map(|m| JsMonthlyBill {
                    id: m.id.clone(),
                    month: m.month,
                    start_time_ms: m.start_time_ms as f64,
                    end_time_ms: m.end_time_ms as f64,
                    user_type: m.user_type.clone(),
                    base_money: m.base_money,
                    used_money: m.used_money,
                    used_time_min: m.used_time_min,
                    used_flow_mb: m.used_flow_mb,
                })
                .collect(),
            total_money: y.total_money,
            total_flow_mb: y.total_flow_mb,
            total_time_min: y.total_time_min,
        }
    }
}

/// Individual connection log entry.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsOnlineLogEntry {
    /// Stable virtualized list key.
    pub id: String,
    /// Login epoch milliseconds.
    pub login_time_ms: f64,
    /// Logout epoch milliseconds.
    pub logout_time_ms: f64,
    /// Session duration in minutes.
    pub duration_min: f64,
    /// Total consumed traffic in MB.
    pub total_flow_mb: f64,
    /// Session cost currency.
    pub cost_money: f64,
    /// IPv4 uplink in MB.
    pub ipv4_up_mb: f64,
    /// IPv4 downlink in MB.
    pub ipv4_down_mb: f64,
    /// IPv6 uplink in MB.
    pub ipv6_up_mb: f64,
    /// IPv6 downlink in MB.
    pub ipv6_down_mb: f64,
    /// Assigned IPv4 address.
    pub ipv4_addr: String,
    /// Assigned IPv6 address.
    pub ipv6_addr: String,
}

/// Connection log query page for analytics and heatmap views.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsOnlineLogPage {
    /// Query start date (`YYYY-MM-DD`).
    pub start_date: String,
    /// Query end date (`YYYY-MM-DD`).
    pub end_date: String,
    /// Total matched sessions.
    pub total_count: u32,
    /// Aggregate cost currency.
    pub total_cost_money: f64,
    /// Aggregate duration in minutes.
    pub total_time_min: f64,
    /// Aggregate flow in MB.
    pub total_flow_mb: f64,
    /// Aggregate IPv4 download traffic in MB.
    pub ipv4_down_mb: f64,
    /// Aggregate IPv4 upload traffic in MB.
    pub ipv4_up_mb: f64,
    /// Aggregate IPv6 download traffic in MB.
    pub ipv6_down_mb: f64,
    /// Aggregate IPv6 upload traffic in MB.
    pub ipv6_up_mb: f64,
    /// Individual session log rows.
    pub entries: Vec<JsOnlineLogEntry>,
}

impl From<&core::OnlineLogPage> for JsOnlineLogPage {
    fn from(p: &core::OnlineLogPage) -> Self {
        Self {
            start_date: p.start_date.clone(),
            end_date: p.end_date.clone(),
            total_count: p.total_count.min(u32::MAX as u64) as u32,
            total_cost_money: p.total_cost_money,
            total_time_min: p.total_time_min,
            total_flow_mb: p.total_flow_mb,
            ipv4_down_mb: p.ipv4_down_mb,
            ipv4_up_mb: p.ipv4_up_mb,
            ipv6_down_mb: p.ipv6_down_mb,
            ipv6_up_mb: p.ipv6_up_mb,
            entries: p
                .entries
                .iter()
                .map(|e| JsOnlineLogEntry {
                    id: e.id.clone(),
                    login_time_ms: e.login_time_ms as f64,
                    logout_time_ms: e.logout_time_ms as f64,
                    duration_min: e.duration_min,
                    total_flow_mb: e.total_flow_mb,
                    cost_money: e.cost_money,
                    ipv4_up_mb: e.ipv4_up_mb,
                    ipv4_down_mb: e.ipv4_down_mb,
                    ipv6_up_mb: e.ipv6_up_mb,
                    ipv6_down_mb: e.ipv6_down_mb,
                    ipv4_addr: e.ipv4_addr.clone(),
                    ipv6_addr: e.ipv6_addr.clone(),
                })
                .collect(),
        }
    }
}

/// Registered MAC address bound to the self-service account.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsBoundMac {
    /// Stable virtualized list key.
    pub id: String,
    /// Hardware MAC address.
    pub mac: String,
    /// Custom terminal alias.
    pub alias: String,
    /// Terminal category label.
    pub device_type: String,
    /// Whether currently online.
    pub online: bool,
    /// Whether flagged as a dumb terminal (`isDumb`).
    pub is_dumb: bool,
    /// Last seen login timestamp string.
    pub last_login: String,
    /// Last assigned IP address.
    pub last_ip: String,
}

impl From<&core::BoundMac> for JsBoundMac {
    fn from(b: &core::BoundMac) -> Self {
        Self {
            id: b.id.clone(),
            mac: b.mac.clone(),
            alias: b.alias.clone(),
            device_type: b.device_type.clone(),
            online: b.online,
            is_dumb: b.is_dumb,
            last_login: b.last_login.clone(),
            last_ip: b.last_ip.clone(),
        }
    }
}

/// Portal Wi-Fi one-click login outcome.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsPortalLoginResult {
    /// Whether authentication succeeded.
    pub success: bool,
    /// Whether IPv6 redirect resolution ran.
    pub via_ipv6: bool,
    /// Attempt count used before succeeding.
    pub attempts: u32,
    /// User-facing status message.
    pub message: String,
}

/// Local network adapter MAC info discovered on desktop OSes.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsLocalInterfaceMac {
    /// Network interface name.
    pub name: String,
    /// Hardware MAC address string.
    pub mac: String,
    /// Assigned IPv4/IPv6 addresses.
    pub ips: Vec<String>,
}

/// Result of probing local network interface MAC addresses.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsLocalMacProbeResult {
    /// System computer name for local alias suggestions, empty when unavailable.
    pub computer_name: String,
    /// `true` on desktop OSes, `false` on mobile where hardware MAC reads are restricted.
    pub supported: bool,
    /// User-facing explanation when `supported` is `false`.
    pub reason: String,
    /// Discovered interfaces and MACs.
    pub interfaces: Vec<JsLocalInterfaceMac>,
}

/// Dual-stack public IP probe result.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsPublicIpStatus {
    /// Public IPv4 address (empty if unavailable).
    pub ipv4: String,
    /// Public IPv6 address (empty if unavailable).
    pub ipv6: String,
}

/// IP geolocation lookup result.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsIpLocationInfo {
    /// Queried IP address.
    pub ip: String,
    /// Country name.
    pub country: String,
    /// Province/state name.
    pub province: String,
    /// City name.
    pub city: String,
    /// ISP/carrier name.
    pub isp: String,
    /// Pre-formatted human-readable summary.
    pub summary: String,
}

/// Host operating system accent color probe result.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsSystemAccentInfo {
    /// Whether the current OS exposes a readable accent color.
    pub supported: bool,
    /// Hex color string (`#RRGGBB`) when supported.
    pub hex: String,
    /// Diagnostic probe source (`macos-defaults`, `windows-dwm`, `platform-unsupported`).
    pub source: String,
}

/// Single dormitory electricity balance reading.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsElectricReading {
    /// Stable virtualized list key (`date`).
    pub id: String,
    /// Reading date (`YYYY-MM-DD`).
    pub date: String,
    /// Remaining electricity in kWh.
    pub remain_kwh: f64,
    /// Daily average consumption delta in kWh.
    pub daily_average_kwh: f64,
}

/// Dormitory ammeter balance history ledger.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsElectricLedger {
    /// Bound ammeter identifier.
    pub ammeter_number: String,
    /// Most recent remaining balance in kWh.
    pub latest_remain_kwh: Option<f64>,
    /// Daily average consumption in kWh.
    pub latest_average_kwh: Option<f64>,
    /// Chronological readings.
    pub readings: Vec<JsElectricReading>,
}

impl From<&core::ElectricLedger> for JsElectricLedger {
    fn from(l: &core::ElectricLedger) -> Self {
        Self {
            ammeter_number: l.ammeter_number.clone(),
            latest_remain_kwh: l.latest_remain_kwh,
            latest_average_kwh: l.latest_average_kwh,
            readings: l
                .readings
                .iter()
                .map(|r| JsElectricReading {
                    id: r.id.clone(),
                    date: r.date.clone(),
                    remain_kwh: r.remain_kwh,
                    daily_average_kwh: r.daily_average_kwh,
                })
                .collect(),
        }
    }
}

/// Persisted application settings DTO mirrored between Rust and TSX.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsAppSettings {
    /// Active campus provider slug.
    pub active_provider_id: String,
    /// Saved campus account credentials.
    pub accounts: Vec<JsAccountCredential>,
    /// Active account index into `accounts`.
    pub active_account_index: u32,
    /// Bound dormitory ammeter identifier.
    pub ammeter_number: String,
    /// Light/dark appearance mode.
    pub appearance: JsAppearanceMode,
    /// Adaptive accent color mode.
    pub accent_mode: JsAccentMode,
    /// Optional custom background image path.
    pub background_image_path: String,
    /// Custom background opacity (`0.0..=1.0`).
    pub background_opacity: f64,
    /// Custom background blur radius.
    pub background_blur: f64,
    /// Keep running in the desktop menu bar or notification area.
    pub tray_enabled: bool,
    /// Widget refresh interval in hours (1–12).
    pub widget_hours: u32,
    /// Visible menu bar card identifiers.
    pub tray_cards: Vec<String>,
    /// Show the Portal Wi-Fi login button in the menu bar panel.
    pub tray_portal_login: bool,
    /// Whether the desktop sidebar starts collapsed.
    pub sidebar_collapsed: bool,
    /// Automatically run Portal Wi-Fi auth on launch.
    pub auto_login_portal: bool,
    /// Automatically sign in to self-service backend on launch.
    pub auto_login_self_service: bool,
    /// Allow automatic WebVPN fallback when campus direct portal is unreachable.
    pub use_webvpn_fallback: bool,
    /// Enable native desktop translucent vibrancy/Mica backdrop on macOS and Windows.
    pub window_vibrancy: bool,
}

impl From<&core::AppSettings> for JsAppSettings {
    fn from(s: &core::AppSettings) -> Self {
        Self {
            active_provider_id: s.active_provider_id.clone(),
            accounts: s.accounts.iter().map(JsAccountCredential::from).collect(),
            active_account_index: s.active_account_index.min(u32::MAX as usize) as u32,
            ammeter_number: s.ammeter_number.clone(),
            appearance: JsAppearanceMode::from(s.appearance),
            accent_mode: JsAccentMode::from(s.accent_mode),
            background_image_path: s.background_image_path.clone(),
            background_opacity: s.background_opacity,
            background_blur: s.background_blur,
            tray_enabled: s.tray_enabled,
            widget_hours: s.widget_hours.clamp(1, 12),
            tray_cards: s.tray_cards.clone(),
            tray_portal_login: s.tray_portal_login,
            sidebar_collapsed: s.sidebar_collapsed,
            auto_login_portal: s.auto_login_portal,
            auto_login_self_service: s.auto_login_self_service,
            use_webvpn_fallback: s.use_webvpn_fallback,
            window_vibrancy: s.window_vibrancy,
        }
    }
}

impl From<&JsAppSettings> for core::AppSettings {
    fn from(s: &JsAppSettings) -> Self {
        let mut out = Self::default();
        out.active_provider_id = s.active_provider_id.clone();
        out.accounts = s
            .accounts
            .iter()
            .map(core::AccountCredential::from)
            .collect();
        out.active_account_index = s.active_account_index as usize;
        out.ammeter_number = s.ammeter_number.clone();
        out.appearance = core::AppearanceMode::from(s.appearance);
        out.accent_mode = core::AccentMode::from(s.accent_mode);
        out.background_image_path = s.background_image_path.clone();
        out.background_opacity = s.background_opacity;
        out.background_blur = s.background_blur;
        out.tray_enabled = s.tray_enabled;
        out.widget_hours = s.widget_hours.clamp(1, 12);
        out.tray_cards = s.tray_cards.clone();
        out.tray_portal_login = s.tray_portal_login;
        out.sidebar_collapsed = s.sidebar_collapsed;
        out.auto_login_portal = s.auto_login_portal;
        out.auto_login_self_service = s.auto_login_self_service;
        out.use_webvpn_fallback = s.use_webvpn_fallback;
        out.window_vibrancy = s.window_vibrancy;
        out
    }
}

/// Pending OneDrive OAuth2 PKCE challenge payload.
#[derive(Debug, Clone, Default, JsObject)]
#[non_exhaustive]
pub struct JsPkceAuthChallenge {
    /// Browser authorization URL to open with `openUrl`.
    pub authorize_url: String,
    /// Ephemeral PKCE code verifier held until code exchange.
    pub code_verifier: String,
    /// Ephemeral state string.
    pub state: String,
}
