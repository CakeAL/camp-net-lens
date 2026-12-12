//! Shared quota fetch for system widgets. Widgets run without the NSH engine.
use camp_net_core::{AccountCredential, AppSettings, ProviderConfig};
use camp_net_engine::{ConfigDrivenAdapter, ProviderAdapter, ProviderRegistry};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::Path,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

#[derive(Serialize, Deserialize)]
struct Request {
    provider: String,
    account: Option<AccountCredential>,
    hours: u32,
    fallback: bool,
}

#[derive(Default, Serialize, Deserialize)]
struct Quota {
    remaining: Option<f64>,
    total: Option<f64>,
    updated: Option<u64>,
    note: String,
}

fn write(path: &Path, data: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let temp = path.with_extension(format!("{}.tmp", std::process::id()));
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options.open(&temp)?.write_all(data)?;
    fs::rename(temp, path)
}

/// Publish only the active account and provider into the app-private widget container.
/// Returns whether the OS should reload timelines, never runs a network request.
pub fn publish(dir: &Path, data_dir: &Path, settings: &AppSettings) -> std::io::Result<bool> {
    fs::create_dir_all(dir)?;
    let file = dir.join("request.json");
    let registry = ProviderRegistry::load_with_dir(data_dir.join("providers"))
        .map_err(std::io::Error::other)?;
    let id = if settings.active_provider_id.is_empty() {
        registry
            .list()
            .first()
            .map(|p| p.id.clone())
            .unwrap_or_default()
    } else {
        settings.active_provider_id.clone()
    };
    let provider = registry.get_toml(&id).unwrap_or_default();
    let account = if provider.is_empty() {
        None
    } else {
        settings
            .accounts
            .get(settings.active_account_index)
            .filter(|a| !a.username.is_empty() && !a.password.is_empty())
            .cloned()
    };
    let request = Request {
        provider,
        account,
        hours: settings.widget_hours.clamp(1, 12),
        fallback: settings.use_webvpn_fallback,
    };
    let bytes = serde_json::to_vec(&request)?;
    let _lock = lock(dir)?;
    let old = fs::read(&file).unwrap_or_default();
    if old == bytes {
        return Ok(false);
    }
    let previous = serde_json::from_slice::<Request>(&old).ok();
    if previous.is_none_or(|p| p.provider != request.provider || p.account != request.account) {
        write(
            &dir.join("quota.json"),
            &serde_json::to_vec(&Quota::default())?,
        )?;
    }
    write(&file, &bytes)?;
    Ok(true)
}

fn lock(dir: &Path) -> std::io::Result<fs::File> {
    let file = fs::File::create(dir.join("widget.lock"))?;
    file.lock()?;
    Ok(file)
}

async fn fetch(req: &Request) -> Option<(f64, f64)> {
    let account = req.account.as_ref()?;
    let cfg = ProviderConfig::from_toml_str(&req.provider).ok()?;
    if !cfg.capabilities.self_service {
        return None;
    }
    let vpn = cfg.capabilities.webvpn && req.fallback;
    let adapter = ConfigDrivenAdapter::new(cfg, false);
    let local = adapter.check_campus_reachable().await.unwrap_or(false);
    if !local && !vpn {
        return None;
    }
    let dashboard = adapter
        .login(&account.username, &account.password, !local)
        .await
        .ok()?;
    Some((dashboard.left_flow_mb, dashboard.total_flow_mb))
}

/// Called on a widget worker thread, only while the OS has a widget instance.
pub fn refresh(dir: &Path) -> u32 {
    let file = dir.join("request.json");
    let Ok(data) = fs::read(&file) else {
        return 2;
    };
    let Ok(request) = serde_json::from_slice::<Request>(&data) else {
        return 2;
    };
    let hours = request.hours.clamp(1, 12);
    let result = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .ok()
        .and_then(|rt| {
            rt.block_on(async {
                tokio::time::timeout(Duration::from_secs(20), fetch(&request))
                    .await
                    .ok()
                    .flatten()
            })
        });
    let Ok(_guard) = lock(dir) else {
        return hours;
    };
    if fs::read(file).ok().as_deref() != Some(&data) {
        return hours;
    }
    let output = dir.join("quota.json");
    let quota = match result {
        Some((remaining, total)) => Quota {
            remaining: Some(remaining),
            total: Some(total),
            updated: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .ok()
                .map(|d| d.as_secs()),
            note: String::new(),
        },
        None if request.account.is_none() => Quota {
            note: "请打开应用保存账号".into(),
            ..Default::default()
        },
        None => Quota {
            note: "更新失败".into(),
            ..fs::read(&output)
                .ok()
                .and_then(|bytes| serde_json::from_slice(&bytes).ok())
                .unwrap_or_default()
        },
    };
    if let Ok(json) = serde_json::to_vec(&quota) {
        let _ = write(&output, &json);
    }
    hours
}

#[cfg(target_vendor = "apple")]
/// # Safety
/// The Swift caller passes a non-null, NUL-terminated file system path for this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn camp_quota_refresh(path: *const std::ffi::c_char) -> u32 {
    use std::os::unix::ffi::OsStrExt;
    let bytes = unsafe { std::ffi::CStr::from_ptr(path) }.to_bytes();
    refresh(Path::new(std::ffi::OsStr::from_bytes(bytes)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn publish_and_reset_quota_on_account_change() {
        let dir = std::env::temp_dir().join(format!(
            "camp-widget-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let mut settings: AppSettings = serde_json::from_str("{}").unwrap();
        assert_eq!(settings.widget_hours, 2);
        assert!(publish(&dir, &dir, &settings).unwrap());
        assert!(!publish(&dir, &dir, &settings).unwrap());
        assert_eq!(refresh(&dir), 2);
        let request = || {
            serde_json::from_slice::<Request>(&fs::read(dir.join("request.json")).unwrap()).unwrap()
        };
        assert!(ProviderConfig::from_toml_str(&request().provider).is_ok());
        let mut account = AccountCredential::default();
        account.username = "guest".into();
        account.password = "example".into();
        settings.accounts.push(account);
        settings.widget_hours = 25;
        assert!(publish(&dir, &dir, &settings).unwrap());
        assert_eq!(request().hours, 12);
        assert!(request().account.is_some());
        let cache = dir.join("quota.json");
        write(
            &cache,
            &serde_json::to_vec(&Quota {
                remaining: Some(500.),
                ..Default::default()
            })
            .unwrap(),
        )
        .unwrap();
        settings.widget_hours = 0;
        assert!(publish(&dir, &dir, &settings).unwrap());
        assert_eq!(request().hours, 1);
        let read = || serde_json::from_slice::<Quota>(&fs::read(&cache).unwrap()).unwrap();
        assert_eq!(read().remaining, Some(500.));
        settings.accounts.clear();
        assert!(publish(&dir, &dir, &settings).unwrap());
        assert!(request().account.is_none());
        assert_eq!(read().remaining, None);
        assert_eq!(refresh(&dir), 1);
        assert!(!read().note.is_empty());
        fs::remove_dir_all(dir).unwrap();
    }
}
