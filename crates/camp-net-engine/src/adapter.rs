//! `ProviderAdapter` trait, `ConfigDrivenAdapter`, and `ProviderRegistry`.

use std::collections::BTreeMap;
use std::future::Future;
use std::path::{Path, PathBuf};
use std::pin::Pin;
use std::sync::Arc;

use camp_net_core::{
    BoundMac, CampNetError, DashboardSummary, ErrorCode, IpLocationInfo, OnlineLogPage,
    PortalLoginResult, ProviderConfig, ProviderSummary, PublicIpStatus, YearlyBill,
};
use serde_json::Value;
use tokio::sync::RwLock;

use crate::extractor::{
    map_bound_macs, map_dashboard, map_login_history, map_online_devices, map_online_logs,
    map_yearly_bill, select_json_path,
};
use crate::pipeline::HttpPipeline;
use crate::template::EvalContext;
use crate::webvpn;

/// Built-in USTB declarative configuration loaded at compile time from `providers/ustb.toml`.
pub const BUILTIN_USTB_TOML: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../providers/ustb.toml"
));

/// Boxed future helper returned by async [`ProviderAdapter`] methods.
pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// Extensible campus provider interface allowing config-driven adapters or custom Rust overrides.
pub trait ProviderAdapter: Send + Sync {
    /// Returns metadata and capabilities for this provider.
    fn summary(&self) -> ProviderSummary;

    /// Authenticates self-service portal directly (and via WebVPN if `via_webvpn == true`).
    fn login<'a>(
        &'a self,
        username: &'a str,
        password: &'a str,
        via_webvpn: bool,
    ) -> BoxFuture<'a, Result<DashboardSummary, CampNetError>>;

    /// Performs one-click campus Portal Wi-Fi login.
    fn portal_login<'a>(
        &'a self,
        username: &'a str,
        password: &'a str,
    ) -> BoxFuture<'a, Result<PortalLoginResult, CampNetError>>;

    /// Refreshes dashboard, active devices, and recent session history.
    fn fetch_dashboard<'a>(&'a self) -> BoxFuture<'a, Result<DashboardSummary, CampNetError>>;

    /// Kicks an online session offline by session identifier.
    fn kick_device<'a>(&'a self, session_id: &'a str) -> BoxFuture<'a, Result<(), CampNetError>>;

    /// Queries yearly/monthly billing breakdown.
    fn fetch_yearly_bill<'a>(
        &'a self,
        year: i32,
    ) -> BoxFuture<'a, Result<YearlyBill, CampNetError>>;

    /// Queries detailed connection logs across `[start_date, end_date]` (`YYYY-MM-DD`).
    fn fetch_online_logs<'a>(
        &'a self,
        start_date: &'a str,
        end_date: &'a str,
    ) -> BoxFuture<'a, Result<OnlineLogPage, CampNetError>>;

    /// Fetches bound MAC devices (fetching any required CSRF token automatically).
    fn fetch_bound_macs<'a>(&'a self) -> BoxFuture<'a, Result<Vec<BoundMac>, CampNetError>>;

    /// Renames a bound MAC terminal alias.
    fn rename_bound_mac<'a>(
        &'a self,
        mac: &'a str,
        alias: &'a str,
    ) -> BoxFuture<'a, Result<(), CampNetError>>;

    /// Unbinds a MAC address from the account.
    fn unbind_mac<'a>(&'a self, mac: &'a str) -> BoxFuture<'a, Result<(), CampNetError>>;

    /// Queries current dormitory ammeter balance in kWh.
    fn fetch_ammeter<'a>(
        &'a self,
        ammeter_number: &'a str,
    ) -> BoxFuture<'a, Result<f64, CampNetError>>;

    /// Probes whether campus self-service portal is directly reachable without WebVPN.
    fn check_campus_reachable<'a>(&'a self) -> BoxFuture<'a, Result<bool, CampNetError>>;

    /// Probes public IPv4 and IPv6 addresses.
    fn probe_public_ip<'a>(&'a self) -> BoxFuture<'a, Result<PublicIpStatus, CampNetError>>;

    /// Queries geographic location for `ip`.
    fn lookup_ip_location<'a>(
        &'a self,
        ip: &'a str,
    ) -> BoxFuture<'a, Result<IpLocationInfo, CampNetError>>;

    /// Encrypts an intranet URL through WebVPN.
    fn encrypt_webvpn_url(&self, raw_url: &str) -> Result<String, CampNetError>;

    /// Decrypts a WebVPN URL back to its original intranet URL.
    fn decrypt_webvpn_url(&self, vpn_url: &str) -> Result<String, CampNetError>;

    /// Clears stored authentication cookies.
    fn logout<'a>(&'a self) -> BoxFuture<'a, ()>;
}

#[derive(Debug, Default)]
struct AdapterSessionState {
    account: String,
    password: String,
    via_webvpn: bool,
    session_cookie: String,
    csrf_token: String,
}

/// Generic provider adapter driven solely by a validated [`ProviderConfig`].
#[derive(Debug, Clone)]
pub struct ConfigDrivenAdapter {
    config: ProviderConfig,
    builtin: bool,
    pipeline: HttpPipeline,
    state: Arc<RwLock<AdapterSessionState>>,
}

impl ConfigDrivenAdapter {
    /// Creates an adapter from a validated [`ProviderConfig`].
    #[must_use]
    pub fn new(config: ProviderConfig, builtin: bool) -> Self {
        Self {
            config,
            builtin,
            pipeline: HttpPipeline::new(),
            state: Arc::new(RwLock::new(AdapterSessionState::default())),
        }
    }

    /// Returns a reference to the underlying declarative configuration.
    #[must_use]
    pub fn config(&self) -> &ProviderConfig {
        &self.config
    }

    async fn base_ctx(&self) -> EvalContext {
        let guard = self.state.read().await;
        let mut session = BTreeMap::new();
        if !guard.session_cookie.is_empty() {
            session.insert("cookie".to_owned(), guard.session_cookie.clone());
        }
        let mut vars = BTreeMap::new();
        if !guard.csrf_token.is_empty() {
            vars.insert("csrf_token".to_owned(), guard.csrf_token.clone());
        }
        EvalContext {
            service_base_url: self.config.service.base_url.clone(),
            account: guard.account.clone(),
            password: guard.password.clone(),
            inputs: BTreeMap::new(),
            vars,
            session,
        }
    }

    async fn ensure_self_service(&self) -> Result<(bool, String), CampNetError> {
        if !self.config.capabilities.self_service {
            return Err(CampNetError::MissingCapability(
                "self_service is disabled by active provider".to_owned(),
            ));
        }
        let guard = self.state.read().await;
        if guard.session_cookie.is_empty() {
            return Err(CampNetError::AuthFailed {
                code: ErrorCode::SessionExpired,
                message: "not signed in to self-service portal".to_owned(),
            });
        }
        Ok((guard.via_webvpn, guard.account.clone()))
    }

    async fn fetch_dashboard_with_ctx(
        &self,
        mut ctx: EvalContext,
        via_webvpn: bool,
        account_fallback: &str,
        initial_json: Option<&str>,
    ) -> Result<DashboardSummary, CampNetError> {
        let dash_ep = self.config.endpoints.get("dashboard").ok_or_else(|| {
            CampNetError::MissingCapability("provider missing [endpoints.dashboard]".to_owned())
        })?;

        let raw_dash_json = if let Some(pre) = initial_json
            && !pre.trim().is_empty()
        {
            pre.to_owned()
        } else {
            let mut ep_ctx = ctx.clone();
            let resp = self
                .pipeline
                .execute_endpoint(&self.config, dash_ep, &mut ep_ctx, via_webvpn)
                .await?;
            ep_ctx
                .vars
                .get("raw_json")
                .cloned()
                .filter(|s| !s.is_empty())
                .unwrap_or(resp.body)
        };

        let dash_val: Value = serde_json::from_str(&raw_dash_json).map_err(|err| {
            CampNetError::Parse(format!("failed to parse dashboard JSON payload: {err}"))
        })?;
        let mut summary = map_dashboard(
            &dash_val,
            dash_ep.output_map.as_ref(),
            account_fallback,
            via_webvpn,
        );

        if self.config.capabilities.online_devices
            && let Some(online_ep) = self.config.endpoints.get("online_list")
            && let Ok(resp) = self
                .pipeline
                .execute_endpoint(&self.config, online_ep, &mut ctx, via_webvpn)
                .await
            && let Ok(val) = serde_json::from_str::<Value>(&resp.body)
            && let Ok(devices) = map_online_devices(&val, online_ep.output_map.as_ref())
        {
            summary.online_devices = devices;
        }

        if let Some(hist_ep) = self.config.endpoints.get("login_history")
            && let Ok(resp) = self
                .pipeline
                .execute_endpoint(&self.config, hist_ep, &mut ctx, via_webvpn)
                .await
            && let Ok(val) = serde_json::from_str::<Value>(&resp.body)
            && let Ok(history) = map_login_history(&val, hist_ep.output_map.as_ref())
        {
            summary.recent_history = history;
        }

        Ok(summary)
    }

    async fn ensure_csrf_token(&self) -> Result<(), CampNetError> {
        let need_csrf = self.state.read().await.csrf_token.is_empty();
        if need_csrf {
            let _ = self.fetch_bound_macs().await?;
        }
        Ok(())
    }
}

impl ProviderAdapter for ConfigDrivenAdapter {
    fn summary(&self) -> ProviderSummary {
        self.config.summary(self.builtin)
    }

    fn login<'a>(
        &'a self,
        username: &'a str,
        password: &'a str,
        via_webvpn: bool,
    ) -> BoxFuture<'a, Result<DashboardSummary, CampNetError>> {
        Box::pin(async move {
            if !self.config.capabilities.self_service {
                return Err(CampNetError::MissingCapability(
                    "self_service is disabled by active provider".to_owned(),
                ));
            }
            if via_webvpn && !self.config.capabilities.webvpn {
                return Err(CampNetError::MissingCapability(
                    "webvpn is disabled by active provider".to_owned(),
                ));
            }

            let mut ctx = EvalContext {
                service_base_url: self.config.service.base_url.clone(),
                account: username.to_owned(),
                password: password.to_owned(),
                ..EvalContext::default()
            };

            let mut outer_vpn_cookie = String::new();
            if via_webvpn {
                let vpn_cfg = self.config.transport.webvpn.as_ref().ok_or_else(|| {
                    CampNetError::MissingCapability(
                        "provider missing [transport.webvpn]".to_owned(),
                    )
                })?;
                self.pipeline
                    .execute_steps(&self.config, &vpn_cfg.login_steps, &mut ctx, false)
                    .await?;
                if let Some(tmpl) = &vpn_cfg.save_session_cookie {
                    let rendered = crate::template::render_template(tmpl, &ctx);
                    if !rendered.is_empty() {
                        ctx.session.insert("cookie".to_owned(), rendered.clone());
                        outer_vpn_cookie = rendered;
                    }
                } else if let Some(c) = ctx.session.get("cookie") {
                    outer_vpn_cookie = c.clone();
                }
            }

            let login_flow = self.config.flows.get("self_service_login").ok_or_else(|| {
                CampNetError::MissingCapability(
                    "provider missing [flows.self_service_login]".to_owned(),
                )
            })?;

            self.pipeline
                .execute_flow(&self.config, login_flow, &mut ctx, via_webvpn)
                .await?;

            let active_cookie = if via_webvpn {
                if !outer_vpn_cookie.is_empty() {
                    if let Some(inner) = ctx.vars.get("self_cookie")
                        && !inner.is_empty()
                    {
                        format!("{outer_vpn_cookie}; {inner}")
                    } else {
                        outer_vpn_cookie
                    }
                } else {
                    ctx.vars.get("self_cookie").cloned().unwrap_or_default()
                }
            } else {
                ctx.vars
                    .get("self_cookie")
                    .or_else(|| ctx.session.get("cookie"))
                    .cloned()
                    .unwrap_or_default()
            };

            ctx.session
                .insert("cookie".to_owned(), active_cookie.clone());
            let initial_json = ctx.vars.get("dashboard_json").cloned();

            {
                let mut guard = self.state.write().await;
                guard.account = username.to_owned();
                guard.password = password.to_owned();
                guard.via_webvpn = via_webvpn;
                guard.session_cookie = active_cookie;
                guard.csrf_token.clear();
            }

            self.fetch_dashboard_with_ctx(ctx, via_webvpn, username, initial_json.as_deref())
                .await
        })
    }

    fn portal_login<'a>(
        &'a self,
        username: &'a str,
        password: &'a str,
    ) -> BoxFuture<'a, Result<PortalLoginResult, CampNetError>> {
        Box::pin(async move {
            if !self.config.capabilities.portal_login {
                return Err(CampNetError::MissingCapability(
                    "portal_login is disabled by active provider".to_owned(),
                ));
            }
            let flow = self.config.flows.get("portal_login").ok_or_else(|| {
                CampNetError::MissingCapability("provider missing [flows.portal_login]".to_owned())
            })?;
            let mut ctx = EvalContext {
                service_base_url: self.config.service.base_url.clone(),
                account: username.to_owned(),
                password: password.to_owned(),
                ..EvalContext::default()
            };
            self.pipeline
                .execute_flow(&self.config, flow, &mut ctx, false)
                .await?;
            let via_ipv6 = ctx
                .vars
                .get("wlan_user_ipv6")
                .is_some_and(|v| !v.is_empty());
            let attempts = ctx
                .vars
                .get("attempts")
                .and_then(|s| s.parse::<u32>().ok())
                .unwrap_or(1);
            let mut res = PortalLoginResult::default();
            res.success = true;
            res.via_ipv6 = via_ipv6;
            res.attempts = attempts;
            res.message = "校园网认证成功".to_owned();
            Ok(res)
        })
    }

    fn fetch_dashboard<'a>(&'a self) -> BoxFuture<'a, Result<DashboardSummary, CampNetError>> {
        Box::pin(async move {
            let (via_webvpn, account) = self.ensure_self_service().await?;
            let ctx = self.base_ctx().await;
            self.fetch_dashboard_with_ctx(ctx, via_webvpn, &account, None)
                .await
        })
    }

    fn kick_device<'a>(&'a self, session_id: &'a str) -> BoxFuture<'a, Result<(), CampNetError>> {
        Box::pin(async move {
            let (via_webvpn, _) = self.ensure_self_service().await?;
            if !self.config.capabilities.kick_offline {
                return Err(CampNetError::MissingCapability(
                    "kick_offline is disabled by active provider".to_owned(),
                ));
            }
            let ep = self.config.endpoints.get("kick_offline").ok_or_else(|| {
                CampNetError::MissingCapability(
                    "provider missing [endpoints.kick_offline]".to_owned(),
                )
            })?;
            let mut ctx = self.base_ctx().await;
            ctx.inputs
                .insert("session_id".to_owned(), session_id.to_owned());
            self.pipeline
                .execute_endpoint(&self.config, ep, &mut ctx, via_webvpn)
                .await?;
            Ok(())
        })
    }

    fn fetch_yearly_bill<'a>(
        &'a self,
        year: i32,
    ) -> BoxFuture<'a, Result<YearlyBill, CampNetError>> {
        Box::pin(async move {
            let (via_webvpn, _) = self.ensure_self_service().await?;
            if !self.config.capabilities.yearly_bill {
                return Err(CampNetError::MissingCapability(
                    "yearly_bill is disabled by active provider".to_owned(),
                ));
            }
            let ep = self.config.endpoints.get("yearly_bill").ok_or_else(|| {
                CampNetError::MissingCapability(
                    "provider missing [endpoints.yearly_bill]".to_owned(),
                )
            })?;
            let mut ctx = self.base_ctx().await;
            ctx.inputs.insert("year".to_owned(), year.to_string());
            let resp = self
                .pipeline
                .execute_endpoint(&self.config, ep, &mut ctx, via_webvpn)
                .await?;
            let json: Value = serde_json::from_str(&resp.body)
                .map_err(|err| CampNetError::Parse(format!("invalid yearly_bill JSON: {err}")))?;
            map_yearly_bill(year, &json, ep.output_map.as_ref())
        })
    }

    fn fetch_online_logs<'a>(
        &'a self,
        start_date: &'a str,
        end_date: &'a str,
    ) -> BoxFuture<'a, Result<OnlineLogPage, CampNetError>> {
        Box::pin(async move {
            let (via_webvpn, _) = self.ensure_self_service().await?;
            if !self.config.capabilities.online_logs {
                return Err(CampNetError::MissingCapability(
                    "online_logs is disabled by active provider".to_owned(),
                ));
            }
            let ep = self.config.endpoints.get("online_logs").ok_or_else(|| {
                CampNetError::MissingCapability(
                    "provider missing [endpoints.online_logs]".to_owned(),
                )
            })?;
            let mut ctx = self.base_ctx().await;
            ctx.inputs
                .insert("start_date".to_owned(), start_date.to_owned());
            ctx.inputs
                .insert("end_date".to_owned(), end_date.to_owned());
            let resp = self
                .pipeline
                .execute_endpoint(&self.config, ep, &mut ctx, via_webvpn)
                .await?;
            let json: Value = serde_json::from_str(&resp.body)
                .map_err(|err| CampNetError::Parse(format!("invalid online_logs JSON: {err}")))?;
            map_online_logs(start_date, end_date, &json, ep.output_map.as_ref())
        })
    }

    fn fetch_bound_macs<'a>(&'a self) -> BoxFuture<'a, Result<Vec<BoundMac>, CampNetError>> {
        Box::pin(async move {
            let (via_webvpn, _) = self.ensure_self_service().await?;
            if !self.config.capabilities.mac_management {
                return Err(CampNetError::MissingCapability(
                    "mac_management is disabled by active provider".to_owned(),
                ));
            }
            let flow = self.config.flows.get("fetch_macs").ok_or_else(|| {
                CampNetError::MissingCapability("provider missing [flows.fetch_macs]".to_owned())
            })?;
            let mut ctx = self.base_ctx().await;
            let resp = self
                .pipeline
                .execute_flow(&self.config, flow, &mut ctx, via_webvpn)
                .await?
                .ok_or_else(|| {
                    CampNetError::Parse("fetch_macs returned empty response".to_owned())
                })?;
            if let Some(token) = ctx.vars.get("csrf_token")
                && !token.is_empty()
            {
                self.state.write().await.csrf_token = token.clone();
            }
            let json: Value = serde_json::from_str(&resp.body)
                .map_err(|err| CampNetError::Parse(format!("invalid mac list JSON: {err}")))?;
            map_bound_macs(&json, flow.output_map.as_ref())
        })
    }

    fn rename_bound_mac<'a>(
        &'a self,
        mac: &'a str,
        alias: &'a str,
    ) -> BoxFuture<'a, Result<(), CampNetError>> {
        Box::pin(async move {
            let (via_webvpn, _) = self.ensure_self_service().await?;
            if !self.config.capabilities.mac_rename {
                return Err(CampNetError::MissingCapability(
                    "mac_rename is disabled by active provider".to_owned(),
                ));
            }
            let ep = self.config.endpoints.get("rename_mac").ok_or_else(|| {
                CampNetError::MissingCapability(
                    "provider missing [endpoints.rename_mac]".to_owned(),
                )
            })?;
            self.ensure_csrf_token().await?;
            let mut ctx = self.base_ctx().await;
            ctx.inputs.insert("mac".to_owned(), mac.to_owned());
            ctx.inputs.insert("alias".to_owned(), alias.to_owned());
            self.pipeline
                .execute_endpoint(&self.config, ep, &mut ctx, via_webvpn)
                .await?;
            Ok(())
        })
    }

    fn unbind_mac<'a>(&'a self, mac: &'a str) -> BoxFuture<'a, Result<(), CampNetError>> {
        Box::pin(async move {
            let (via_webvpn, _) = self.ensure_self_service().await?;
            if !self.config.capabilities.mac_management {
                return Err(CampNetError::MissingCapability(
                    "mac_management is disabled by active provider".to_owned(),
                ));
            }
            let ep = self.config.endpoints.get("unbind_mac").ok_or_else(|| {
                CampNetError::MissingCapability(
                    "provider missing [endpoints.unbind_mac]".to_owned(),
                )
            })?;
            self.ensure_csrf_token().await?;
            let mut ctx = self.base_ctx().await;
            ctx.inputs.insert("mac".to_owned(), mac.to_owned());
            self.pipeline
                .execute_endpoint(&self.config, ep, &mut ctx, via_webvpn)
                .await?;
            Ok(())
        })
    }

    fn fetch_ammeter<'a>(
        &'a self,
        ammeter_number: &'a str,
    ) -> BoxFuture<'a, Result<f64, CampNetError>> {
        Box::pin(async move {
            if !self.config.capabilities.ammeter {
                return Err(CampNetError::MissingCapability(
                    "ammeter is disabled by active provider".to_owned(),
                ));
            }
            let ammeter = self.config.utilities.ammeter.as_ref().ok_or_else(|| {
                CampNetError::MissingCapability("provider missing [utilities.ammeter]".to_owned())
            })?;
            let mut ctx = self.base_ctx().await;
            ctx.inputs
                .insert("ammeter_number".to_owned(), ammeter_number.to_owned());
            let resp = self
                .pipeline
                .execute_simple_request(
                    &self.config,
                    ammeter.method,
                    &ammeter.url,
                    ammeter.transport,
                    &ammeter.headers,
                    &ammeter.query,
                    &ammeter.form,
                    &ctx,
                    false,
                )
                .await?;
            crate::extractor::run_extractors(&ammeter.extract, Some(&resp), &mut ctx)?;
            let raw = ctx.vars.get("remain_kwh").map(String::as_str).unwrap_or("");
            raw.trim()
                .parse::<f64>()
                .map_err(|_| CampNetError::NoData("电表号有误或无可用电费读数".to_owned()))
        })
    }

    fn check_campus_reachable<'a>(&'a self) -> BoxFuture<'a, Result<bool, CampNetError>> {
        Box::pin(async move {
            let probe_url = if !self.config.service.base_url.trim().is_empty() {
                self.config.service.base_url.trim().to_owned()
            } else if let Some(flow) = self.config.flows.get("self_service_login")
                && let Some(step) = flow.steps.first()
                && let Some(raw_url) = &step.url
            {
                let ctx = EvalContext {
                    service_base_url: self.config.service.base_url.clone(),
                    ..Default::default()
                };
                crate::template::render_template(raw_url, &ctx)
            } else {
                String::new()
            };
            if probe_url.is_empty() {
                return Ok(false);
            }
            Ok(self.pipeline.probe_reachable(&probe_url, 2000).await)
        })
    }

    fn probe_public_ip<'a>(&'a self) -> BoxFuture<'a, Result<PublicIpStatus, CampNetError>> {
        Box::pin(async move {
            let probe = self.config.utilities.ip_probe.as_ref().ok_or_else(|| {
                CampNetError::MissingCapability("provider missing [utilities.ip_probe]".to_owned())
            })?;
            let mut v4_candidates = probe.ipv4_urls.clone();
            if !probe.ipv4_url.trim().is_empty()
                && !v4_candidates.iter().any(|u| u == &probe.ipv4_url)
            {
                v4_candidates.push(probe.ipv4_url.clone());
            }
            let mut v6_candidates = probe.ipv6_urls.clone();
            if !probe.ipv6_url.trim().is_empty()
                && !v6_candidates.iter().any(|u| u == &probe.ipv6_url)
            {
                v6_candidates.push(probe.ipv6_url.clone());
            }

            let v4_fut = async {
                for url in v4_candidates {
                    if let Some(body) = self.pipeline.probe_text_url(&url, 4000).await
                        && body.parse::<std::net::Ipv4Addr>().is_ok()
                    {
                        return body;
                    }
                }
                String::new()
            };
            let v6_fut = async {
                for url in v6_candidates {
                    if let Some(body) = self.pipeline.probe_text_url(&url, 4000).await
                        && body.parse::<std::net::Ipv6Addr>().is_ok()
                    {
                        return body;
                    }
                }
                String::new()
            };
            let (ipv4, ipv6) = tokio::join!(v4_fut, v6_fut);
            let mut status = PublicIpStatus::default();
            status.ipv4 = ipv4;
            status.ipv6 = ipv6;
            Ok(status)
        })
    }

    fn lookup_ip_location<'a>(
        &'a self,
        ip: &'a str,
    ) -> BoxFuture<'a, Result<IpLocationInfo, CampNetError>> {
        Box::pin(async move {
            let geo = self.config.utilities.ip_location.as_ref().ok_or_else(|| {
                CampNetError::MissingCapability(
                    "provider missing [utilities.ip_location]".to_owned(),
                )
            })?;
            let mut ctx = EvalContext::default();
            ctx.inputs.insert("ip".to_owned(), ip.to_owned());
            let empty_map = BTreeMap::new();
            let resp = self
                .pipeline
                .execute_simple_request(
                    &self.config,
                    camp_net_core::HttpMethod::Get,
                    &geo.url,
                    camp_net_core::TransportMode::Direct,
                    &empty_map,
                    &geo.query,
                    &empty_map,
                    &ctx,
                    false,
                )
                .await?;
            let json: Value = serde_json::from_str(&resp.body)
                .map_err(|err| CampNetError::Parse(format!("invalid IP geo JSON: {err}")))?;

            let pick = |paths: &[&str]| -> String {
                for path in paths {
                    if let Some(v) = select_json_path(&json, path)
                        && let Some(s) = v.as_str()
                        && !s.is_empty()
                    {
                        return s.to_owned();
                    }
                }
                String::new()
            };

            let country = pick(&["$.data.country", "$.country"]);
            let province = pick(&["$.data.province", "$.province", "$.regionName"]);
            let city = pick(&["$.data.city", "$.city"]);
            let isp = pick(&["$.data.isp", "$.data.net", "$.isp"]);
            let summary = [
                country.as_str(),
                province.as_str(),
                city.as_str(),
                isp.as_str(),
            ]
            .into_iter()
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(" · ");

            let mut info = IpLocationInfo::default();
            info.ip = pick(&["$.data.ip", "$.ip"]).trim().to_owned();
            info.country = country;
            info.province = province;
            info.city = city;
            info.isp = isp;
            info.summary = if summary.is_empty() {
                resp.body.trim().to_owned()
            } else {
                summary
            };
            Ok(info)
        })
    }

    fn encrypt_webvpn_url(&self, raw_url: &str) -> Result<String, CampNetError> {
        let cfg = self.config.transport.webvpn.as_ref().ok_or_else(|| {
            CampNetError::MissingCapability("provider does not configure WebVPN".to_owned())
        })?;
        webvpn::encrypt_url(raw_url, cfg)
    }

    fn decrypt_webvpn_url(&self, vpn_url: &str) -> Result<String, CampNetError> {
        let cfg = self.config.transport.webvpn.as_ref().ok_or_else(|| {
            CampNetError::MissingCapability("provider does not configure WebVPN".to_owned())
        })?;
        webvpn::decrypt_url(vpn_url, cfg)
    }

    fn logout<'a>(&'a self) -> BoxFuture<'a, ()> {
        Box::pin(async move {
            let mut guard = self.state.write().await;
            guard.session_cookie.clear();
            guard.csrf_token.clear();
            guard.via_webvpn = false;
        })
    }
}

/// Manages built-in and user-imported campus provider TOML configurations.
#[derive(Debug, Clone)]
pub struct ProviderRegistry {
    providers_dir: Option<PathBuf>,
    entries: BTreeMap<String, (ProviderConfig, bool)>,
}

impl ProviderRegistry {
    /// Creates an in-memory registry containing the built-in USTB provider.
    pub fn builtin_only() -> Result<Self, CampNetError> {
        let mut entries = BTreeMap::new();
        let ustb = ProviderConfig::from_toml_str(BUILTIN_USTB_TOML)?;
        entries.insert(ustb.meta.id.clone(), (ustb, true));
        Ok(Self {
            providers_dir: None,
            entries,
        })
    }

    /// Creates a registry backed by `providers_dir` for user-imported `.toml` files.
    pub fn load_with_dir(providers_dir: impl AsRef<Path>) -> Result<Self, CampNetError> {
        let mut registry = Self::builtin_only()?;
        let dir = providers_dir.as_ref().to_path_buf();
        if dir.exists() {
            let rd = std::fs::read_dir(&dir).map_err(|err| {
                CampNetError::Storage(format!(
                    "failed reading providers dir {}: {err}",
                    dir.display()
                ))
            })?;
            for entry in rd.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) == Some("toml")
                    && let Ok(raw) = std::fs::read_to_string(&path)
                    && let Ok(cfg) = ProviderConfig::from_toml_str(&raw)
                {
                    registry.entries.insert(cfg.meta.id.clone(), (cfg, false));
                }
            }
        }
        registry.providers_dir = Some(dir);
        Ok(registry)
    }

    /// Lists summaries for all registered providers sorted by ID.
    #[must_use]
    pub fn list(&self) -> Vec<ProviderSummary> {
        self.entries
            .values()
            .map(|(cfg, builtin)| cfg.summary(*builtin))
            .collect()
    }

    /// Returns the raw TOML string for a registered provider.
    pub fn get_toml(&self, id: &str) -> Result<String, CampNetError> {
        let (cfg, _) = self
            .entries
            .get(id)
            .ok_or_else(|| CampNetError::InvalidConfig(format!("unknown provider `{id}`")))?;
        cfg.to_toml_string()
    }

    /// Validates, registers, and optionally persists a custom provider TOML file.
    pub fn import_toml(&mut self, raw: &str) -> Result<ProviderSummary, CampNetError> {
        let cfg = ProviderConfig::from_toml_str(raw)?;
        let id = cfg.meta.id.clone();
        if let Some(dir) = &self.providers_dir {
            std::fs::create_dir_all(dir).map_err(|err| {
                CampNetError::Storage(format!("failed creating {}: {err}", dir.display()))
            })?;
            let path = dir.join(format!("{id}.toml"));
            std::fs::write(&path, raw).map_err(|err| {
                CampNetError::Storage(format!("failed writing {}: {err}", path.display()))
            })?;
        }
        let summary = cfg.summary(false);
        self.entries.insert(id, (cfg, false));
        Ok(summary)
    }

    /// Removes a user-imported provider; built-in providers cannot be deleted.
    pub fn remove(&mut self, id: &str) -> Result<(), CampNetError> {
        let Some((_, builtin)) = self.entries.get(id) else {
            return Err(CampNetError::InvalidConfig(format!(
                "unknown provider `{id}`"
            )));
        };
        if *builtin {
            return Err(CampNetError::InvalidConfig(
                "cannot remove built-in provider".to_owned(),
            ));
        }
        self.entries.remove(id);
        if let Some(dir) = &self.providers_dir {
            let path = dir.join(format!("{id}.toml"));
            if path.exists() {
                let _ = std::fs::remove_file(path);
            }
        }
        Ok(())
    }

    /// Instantiates a [`ConfigDrivenAdapter`] for `id`.
    pub fn build_adapter(&self, id: &str) -> Result<ConfigDrivenAdapter, CampNetError> {
        let (cfg, builtin) = self
            .entries
            .get(id)
            .ok_or_else(|| CampNetError::InvalidConfig(format!("unknown provider `{id}`")))?;
        Ok(ConfigDrivenAdapter::new(cfg.clone(), *builtin))
    }
}
