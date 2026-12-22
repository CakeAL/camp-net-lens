//! Stateful `CampusSession` class owning active provider adapter and reactive session snapshot.

use std::cell::RefCell;
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::rc::Rc;

use camp_net_core::{ErrorPayload, SessionSnapshot};
use camp_net_engine::{ConfigDrivenAdapter, ProviderAdapter, ProviderRegistry};
use camp_net_sync::ElectricLedgerStore;
use nsh_core::prelude::*;

use crate::dto::{
    JsBoundMac, JsDashboardSummary, JsElectricLedger, JsOnlineLogPage, JsPortalLoginResult,
    JsProviderSummary, JsSessionSnapshot, JsYearlyBill, resolve_data_dir,
};

struct SessionInner {
    data_dir: PathBuf,
    provider_id: String,
    adapter: Option<ConfigDrivenAdapter>,
    snapshot: SessionSnapshot,
    next_listener_id: u64,
    listeners: BTreeMap<u64, Callback<JsSessionSnapshot>>,
}

impl SessionInner {
    fn new(data_dir: PathBuf, provider_id: String) -> Self {
        let registry = ProviderRegistry::load_with_dir(data_dir.join("providers")).ok();
        let adapter = registry
            .as_ref()
            .and_then(|r| r.build_adapter(&provider_id).ok())
            .or_else(|| {
                registry
                    .as_ref()
                    .and_then(|r| r.list().first().and_then(|s| r.build_adapter(&s.id).ok()))
            });

        let resolved_id = adapter
            .as_ref()
            .map(|a| a.summary().id)
            .unwrap_or(provider_id);

        let mut snapshot = SessionSnapshot::default();
        snapshot.provider_id = resolved_id.clone();

        Self {
            data_dir,
            provider_id: resolved_id,
            adapter,
            snapshot,
            next_listener_id: 1,
            listeners: BTreeMap::new(),
        }
    }

    fn publish_snapshot(&self) {
        let js_snap = JsSessionSnapshot::from(&self.snapshot);
        for cb in self.listeners.values() {
            cb.post(js_snap.clone());
        }
    }
}

/// Stateful campus network session holding the active provider adapter and reactive auth state.
#[class]
pub struct CampusSession {
    inner: Rc<RefCell<SessionInner>>,
}

#[class]
impl CampusSession {
    /// Creates a new session scoped to `provider_id` (defaulting to the first built-in provider).
    pub fn new(provider_id: Option<String>, data_dir: Option<String>) -> Self {
        crate::widget::ensure_tls();
        let dir = resolve_data_dir(data_dir);
        let id = provider_id
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "ustb".to_owned());
        Self {
            inner: Rc::new(RefCell::new(SessionInner::new(dir, id))),
        }
    }

    /// Returns the current reactive session snapshot synchronously.
    pub fn get_snapshot(&self) -> JsSessionSnapshot {
        let guard = self.inner.borrow();
        JsSessionSnapshot::from(&guard.snapshot)
    }

    /// Returns metadata and capability flags for the currently bound provider, if valid.
    pub fn active_provider_summary(&self) -> Option<JsProviderSummary> {
        let guard = self.inner.borrow();
        guard
            .adapter
            .as_ref()
            .map(|a| JsProviderSummary::from(&a.summary()))
    }

    /// Subscribes to snapshot state changes, returning a `Stop` handle that unregisters cleanly.
    pub fn on_state_change(&self, #[args(snapshot)] listener: Callback<JsSessionSnapshot>) -> Stop {
        let mut guard = self.inner.borrow_mut();
        let id = guard.next_listener_id;
        guard.next_listener_id += 1;
        guard.listeners.insert(id, listener);
        let current = JsSessionSnapshot::from(&guard.snapshot);
        if let Some(cb) = guard.listeners.get(&id) {
            cb.post(current);
        }
        let weak = Rc::downgrade(&self.inner);
        Stop::new(move || {
            if let Some(rc) = weak.upgrade()
                && let Ok(mut g) = rc.try_borrow_mut()
            {
                g.listeners.remove(&id);
            }
        })
    }

    /// Switches the active campus provider configuration and clears any previous login state.
    pub fn set_provider(&self, provider_id: String) -> Result<JsProviderSummary, String> {
        let mut guard = self.inner.borrow_mut();
        let dir = guard.data_dir.join("providers");
        let registry = ProviderRegistry::load_with_dir(dir).map_err(|e| e.to_string())?;
        let adapter = registry
            .build_adapter(&provider_id)
            .map_err(|e| e.to_string())?;
        let summary = JsProviderSummary::from(&adapter.summary());
        guard.provider_id = summary.id.clone();
        guard.adapter = Some(adapter);
        guard.snapshot = SessionSnapshot::default();
        guard.snapshot.provider_id = summary.id.clone();
        guard.publish_snapshot();
        Ok(summary)
    }

    /// Probes whether the active campus self-service portal is directly reachable without WebVPN.
    pub async fn check_campus_reachable(this: Instance<Self>) -> Result<bool, String> {
        let adapter = this.with(|s| s.inner.borrow().adapter.clone());
        let adapter = adapter.ok_or_else(|| "active provider not configured".to_owned())?;
        background(async move { adapter.check_campus_reachable().await })
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())
    }

    /// Signs in to the self-service portal directly or via WebVPN (`via_webvpn = true`).
    pub async fn login(
        this: Instance<Self>,
        username: String,
        password: String,
        via_webvpn: bool,
    ) -> Result<JsDashboardSummary, String> {
        let (inner, adapter) = this.with(|s| {
            let mut guard = s.inner.borrow_mut();
            guard.snapshot.loading = true;
            guard.snapshot.active_username = username.clone();
            guard.snapshot.last_error = None;
            guard.publish_snapshot();
            (s.inner.clone(), guard.adapter.clone())
        });

        let adapter = adapter.ok_or_else(|| "active provider not configured".to_owned())?;
        let result =
            background(async move { adapter.login(&username, &password, via_webvpn).await })
                .await
                .map_err(|e| e.to_string())?;

        match result {
            Ok(dash) => {
                let js_dash = JsDashboardSummary::from(&dash);
                let mut guard = inner.borrow_mut();
                guard.snapshot.authenticated = true;
                guard.snapshot.loading = false;
                guard.snapshot.via_webvpn = dash.via_webvpn;
                guard.snapshot.last_error = None;
                guard.snapshot.dashboard = Some(dash);
                guard.publish_snapshot();
                Ok(js_dash)
            }
            Err(err) => {
                let msg = err.to_string();
                let payload = ErrorPayload::new(err.code(), msg.clone());
                let mut guard = inner.borrow_mut();
                guard.snapshot.authenticated = false;
                guard.snapshot.loading = false;
                guard.snapshot.last_error = Some(payload);
                guard.publish_snapshot();
                Err(msg)
            }
        }
    }

    /// Performs one-click campus Portal Wi-Fi authentication.
    pub async fn portal_login(
        this: Instance<Self>,
        username: String,
        password: String,
    ) -> Result<JsPortalLoginResult, String> {
        let adapter = this.with(|s| s.inner.borrow().adapter.clone());
        let adapter = adapter.ok_or_else(|| "active provider not configured".to_owned())?;
        let res = background(async move { adapter.portal_login(&username, &password).await })
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())?;
        Ok(JsPortalLoginResult {
            success: res.success,
            via_ipv6: res.via_ipv6,
            attempts: res.attempts,
            message: res.message,
        })
    }

    /// Refreshes dashboard metrics, online devices, and recent session history.
    pub async fn refresh_dashboard(this: Instance<Self>) -> Result<JsDashboardSummary, String> {
        let (inner, adapter) = this.with(|s| {
            let mut guard = s.inner.borrow_mut();
            guard.snapshot.loading = true;
            guard.publish_snapshot();
            (s.inner.clone(), guard.adapter.clone())
        });
        let adapter = adapter.ok_or_else(|| "active provider not configured".to_owned())?;
        let result = background(async move { adapter.fetch_dashboard().await })
            .await
            .map_err(|e| e.to_string())?;

        match result {
            Ok(dash) => {
                let js_dash = JsDashboardSummary::from(&dash);
                let mut guard = inner.borrow_mut();
                guard.snapshot.authenticated = true;
                guard.snapshot.loading = false;
                guard.snapshot.via_webvpn = dash.via_webvpn;
                guard.snapshot.last_error = None;
                guard.snapshot.dashboard = Some(dash);
                guard.publish_snapshot();
                Ok(js_dash)
            }
            Err(err) => {
                let code = err.code();
                let msg = err.to_string();
                let mut guard = inner.borrow_mut();
                if matches!(
                    code,
                    camp_net_core::ErrorCode::SessionExpired
                        | camp_net_core::ErrorCode::InvalidCredentials
                        | camp_net_core::ErrorCode::ParseError
                ) {
                    guard.snapshot.authenticated = false;
                }
                guard.snapshot.loading = false;
                guard.snapshot.last_error = Some(err.to_payload());
                guard.publish_snapshot();
                Err(msg)
            }
        }
    }

    /// Kicks an online session offline by `session_id` and refreshes dashboard state.
    pub async fn kick_device(this: Instance<Self>, session_id: String) -> Result<(), String> {
        let (inner, adapter) = this.with(|s| {
            let guard = s.inner.borrow();
            (s.inner.clone(), guard.adapter.clone())
        });
        let adapter = adapter.ok_or_else(|| "active provider not configured".to_owned())?;
        let updated = background(async move {
            adapter.kick_device(&session_id).await?;
            adapter.fetch_dashboard().await
        })
        .await
        .map_err(|e| e.to_string())?;

        match updated {
            Ok(dash) => {
                let mut guard = inner.borrow_mut();
                guard.snapshot.dashboard = Some(dash);
                guard.publish_snapshot();
                Ok(())
            }
            Err(err) => Err(err.to_string()),
        }
    }

    /// Queries yearly/monthly billing breakdown for `year`.
    pub async fn fetch_yearly_bill(
        this: Instance<Self>,
        year: i32,
    ) -> Result<JsYearlyBill, String> {
        let adapter = this.with(|s| s.inner.borrow().adapter.clone());
        let adapter = adapter.ok_or_else(|| "active provider not configured".to_owned())?;
        let bill = background(async move { adapter.fetch_yearly_bill(year).await })
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())?;
        Ok(JsYearlyBill::from(&bill))
    }

    /// Queries detailed connection logs across `[start_date, end_date]` (`YYYY-MM-DD`).
    pub async fn fetch_online_logs(
        this: Instance<Self>,
        start_date: String,
        end_date: String,
    ) -> Result<JsOnlineLogPage, String> {
        let adapter = this.with(|s| s.inner.borrow().adapter.clone());
        let adapter = adapter.ok_or_else(|| "active provider not configured".to_owned())?;
        let page =
            background(async move { adapter.fetch_online_logs(&start_date, &end_date).await })
                .await
                .map_err(|e| e.to_string())?
                .map_err(|e| e.to_string())?;
        Ok(JsOnlineLogPage::from(&page))
    }

    /// Lists all bound MAC addresses registered under the self-service account.
    pub async fn fetch_bound_macs(this: Instance<Self>) -> Result<Vec<JsBoundMac>, String> {
        let adapter = this.with(|s| s.inner.borrow().adapter.clone());
        let adapter = adapter.ok_or_else(|| "active provider not configured".to_owned())?;
        let macs = background(async move { adapter.fetch_bound_macs().await })
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())?;
        Ok(macs.iter().map(JsBoundMac::from).collect())
    }

    /// Updates a bound MAC terminal alias.
    pub async fn rename_bound_mac(
        this: Instance<Self>,
        mac: String,
        alias: String,
    ) -> Result<(), String> {
        let adapter = this.with(|s| s.inner.borrow().adapter.clone());
        let adapter = adapter.ok_or_else(|| "active provider not configured".to_owned())?;
        background(async move { adapter.rename_bound_mac(&mac, &alias).await })
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())
    }

    /// Unbinds a MAC address from the account.
    pub async fn unbind_mac(this: Instance<Self>, mac: String) -> Result<(), String> {
        let adapter = this.with(|s| s.inner.borrow().adapter.clone());
        let adapter = adapter.ok_or_else(|| "active provider not configured".to_owned())?;
        background(async move { adapter.unbind_mac(&mac).await })
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())
    }

    /// Queries current dormitory ammeter balance and persists today's reading in the ledger.
    pub async fn fetch_ammeter_and_record(
        this: Instance<Self>,
        ammeter_number: String,
    ) -> Result<JsElectricLedger, String> {
        let (adapter, ledger_path) = this.with(|s| {
            let guard = s.inner.borrow();
            (guard.adapter.clone(), guard.data_dir.clone())
        });
        let adapter = adapter.ok_or_else(|| "active provider not configured".to_owned())?;
        background(async move {
            let meter = ammeter_number.trim();
            let store = ElectricLedgerStore::for_meter(&ledger_path, &adapter.summary().id, meter)
                .map_err(|e| e.to_string())?;
            let ledger = store
                .collect_today(meter, || adapter.fetch_ammeter(meter))
                .await
                .map_err(|e| e.to_string())?;
            Ok::<JsElectricLedger, String>(JsElectricLedger::from(&ledger))
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// Signs out of the current session and clears cached authentication state.
    pub async fn logout(this: Instance<Self>) {
        let (inner, adapter) = this.with(|s| {
            let guard = s.inner.borrow();
            (s.inner.clone(), guard.adapter.clone())
        });
        if let Some(a) = adapter {
            let _ = background(async move { a.logout().await }).await;
        }
        let mut guard = inner.borrow_mut();
        guard.snapshot.authenticated = false;
        guard.snapshot.via_webvpn = false;
        guard.snapshot.dashboard = None;
        guard.snapshot.last_error = None;
        guard.publish_snapshot();
    }
}
