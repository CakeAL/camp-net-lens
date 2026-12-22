//! Quota fetching for Android widgets, independent of the NSH engine.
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
    /// Whether the active provider supports Portal Wi-Fi authentication.
    #[serde(default)]
    portal: bool,
}

#[derive(Default, Serialize, Deserialize)]
struct Quota {
    remaining: Option<f64>,
    total: Option<f64>,
    updated: Option<u64>,
    note: String,
}

/// `auth.json`: the outcome of the last widget-triggered Portal Wi-Fi authentication.
#[derive(Default, Serialize, Deserialize)]
struct PortalAuth {
    /// One of `working`, `success` or `failed`; empty means no attempt yet.
    state: String,
    message: String,
    updated: Option<u64>,
}

fn epoch_seconds() -> Option<u64> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|d| d.as_secs())
}

fn write_portal_auth(dir: &Path, state: &str, message: &str) {
    let auth = PortalAuth {
        state: state.to_owned(),
        message: message.to_owned(),
        updated: epoch_seconds(),
    };
    if let Ok(json) = serde_json::to_vec(&auth) {
        let _ = write(&dir.join("auth.json"), &json);
    }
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
    let portal = ProviderConfig::from_toml_str(&provider)
        .is_ok_and(|config| config.capabilities.portal_login);
    let request = Request {
        provider,
        account,
        hours: settings.widget_hours.clamp(1, 12),
        fallback: settings.use_webvpn_fallback,
        portal,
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
        write(
            &dir.join("auth.json"),
            &serde_json::to_vec(&PortalAuth::default())?,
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

async fn fetch(req: &Request) -> Result<(f64, f64), &'static str> {
    let account = req.account.as_ref().ok_or("请打开应用保存账号")?;
    let cfg = ProviderConfig::from_toml_str(&req.provider).map_err(|_| "配置无效")?;
    if !cfg.capabilities.self_service {
        return Err("不支持查询");
    }
    let vpn_allowed = cfg.capabilities.webvpn && req.fallback;
    let adapter = ConfigDrivenAdapter::new(cfg, false);
    let local = adapter.check_campus_reachable().await.unwrap_or(false);
    if !local && !vpn_allowed {
        return Err("未连接校园网");
    }
    let first_via_vpn = !local;
    match adapter
        .login(&account.username, &account.password, first_via_vpn)
        .await
    {
        Ok(dashboard) => Ok((dashboard.left_flow_mb, dashboard.total_flow_mb)),
        // If the campus probe succeeded on a flaky/captive network, fall back to WebVPN when allowed.
        Err(_) if !first_via_vpn && vpn_allowed => adapter
            .login(&account.username, &account.password, true)
            .await
            .map(|d| (d.left_flow_mb, d.total_flow_mb))
            .map_err(|_| "更新失败"),
        Err(_) => Err("更新失败"),
    }
}

/// Authenticates the campus Wi-Fi Portal from the widget worker thread and records the result.
///
/// The widget Java layer writes the initial `working` state before scheduling this job; this
/// function replaces it with a user-facing success or failure message in `auth.json`.
pub fn portal_login(dir: &Path) -> bool {
    let file = dir.join("request.json");
    let Ok(data) = fs::read(&file) else {
        write_portal_auth(dir, "failed", "请打开应用保存账号");
        return false;
    };
    let Ok(request) = serde_json::from_slice::<Request>(&data) else {
        write_portal_auth(dir, "failed", "小部件配置无效，请重新打开应用");
        return false;
    };
    let Some(account) = request.account.as_ref() else {
        write_portal_auth(dir, "failed", "请打开应用保存账号");
        return false;
    };
    let Ok(cfg) = ProviderConfig::from_toml_str(&request.provider) else {
        write_portal_auth(dir, "failed", "高校配置无效，请重新打开应用");
        return false;
    };
    if !cfg.capabilities.portal_login {
        write_portal_auth(dir, "failed", "当前高校不支持 Wi-Fi 认证");
        return false;
    }
    let username = account.username.clone();
    let password = account.password.clone();
    let adapter = ConfigDrivenAdapter::new(cfg, false);
    let outcome = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .ok()
        .map(|rt| {
            rt.block_on(async {
                tokio::time::timeout(
                    Duration::from_secs(60),
                    adapter.portal_login(&username, &password),
                )
                .await
            })
        });
    // A new account/provider published while the request was running supersedes this result.
    if fs::read(&file).ok().as_deref() != Some(&data) {
        return false;
    }
    match outcome {
        Some(Ok(Ok(result))) => {
            let message = if result.message.trim().is_empty() {
                "校园网 Wi-Fi 认证成功".to_owned()
            } else {
                result.message
            };
            write_portal_auth(dir, "success", &message);
            true
        }
        Some(Ok(Err(err))) => {
            let message = err.to_string();
            write_portal_auth(
                dir,
                "failed",
                if message.trim().is_empty() {
                    "认证失败，请稍后重试"
                } else {
                    message.as_str()
                },
            );
            false
        }
        Some(Err(_)) => {
            write_portal_auth(dir, "failed", "认证超时，请稍后重试");
            false
        }
        None => {
            write_portal_auth(dir, "failed", "无法启动认证任务");
            false
        }
    }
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
        .map(|rt| {
            rt.block_on(async {
                tokio::time::timeout(Duration::from_secs(45), fetch(&request))
                    .await
                    .unwrap_or(Err("请求超时"))
            })
        })
        .unwrap_or(Err("更新失败"));
    let Ok(_guard) = lock(dir) else {
        return hours;
    };
    if fs::read(file).ok().as_deref() != Some(&data) {
        return hours;
    }
    let output = dir.join("quota.json");
    let quota = match result {
        Ok((remaining, total)) => Quota {
            remaining: Some(remaining),
            total: Some(total),
            updated: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .ok()
                .map(|d| d.as_secs()),
            note: String::new(),
        },
        Err(_) if request.account.is_none() => Quota {
            note: "请打开应用保存账号".into(),
            ..Default::default()
        },
        Err(msg) => Quota {
            note: msg.into(),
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
        assert!(request().portal);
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
        write(
            &dir.join("auth.json"),
            &serde_json::to_vec(&PortalAuth {
                state: "success".to_owned(),
                message: "校园网 Wi-Fi 认证成功".to_owned(),
                updated: Some(1),
            })
            .unwrap(),
        )
        .unwrap();
        settings.accounts.clear();
        assert!(publish(&dir, &dir, &settings).unwrap());
        assert!(request().account.is_none());
        assert_eq!(read().remaining, None);
        let auth_state = || {
            serde_json::from_slice::<PortalAuth>(&fs::read(dir.join("auth.json")).unwrap()).unwrap()
        };
        assert_eq!(auth_state().state, "");
        assert_eq!(refresh(&dir), 1);
        assert!(!read().note.is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn portal_login_without_account_points_to_the_app() {
        let dir = std::env::temp_dir().join(format!(
            "camp-widget-auth-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        write(
            &dir.join("request.json"),
            &serde_json::to_vec(&Request {
                provider: camp_net_engine::BUILTIN_USTB_TOML.to_owned(),
                account: None,
                hours: 2,
                fallback: true,
                portal: true,
            })
            .unwrap(),
        )
        .unwrap();
        assert!(!portal_login(&dir));
        let auth: PortalAuth =
            serde_json::from_slice(&fs::read(dir.join("auth.json")).unwrap()).unwrap();
        assert_eq!(auth.state, "failed");
        assert!(auth.message.contains("保存账号"));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn portal_login_runs_the_provider_flow_and_records_success() {
        use std::io::{Read, Write};
        use std::sync::{Arc, Mutex};

        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let paths = Arc::new(Mutex::new(Vec::<String>::new()));
        let seen = paths.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { break };
                let mut buf = [0u8; 8192];
                let n = stream.read(&mut buf).unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]).to_string();
                let path = req
                    .lines()
                    .next()
                    .and_then(|line| line.split_whitespace().nth(1))
                    .unwrap_or("/")
                    .to_owned();
                seen.lock().unwrap().push(path.clone());
                let (status, reason, extra, body) = if path.starts_with("/portal-probe") {
                    (
                        302,
                        "Found",
                        format!(
                            "Location: http://{addr}/portal?wlanuserip=10.1.2.3&wlanacname=AC1&nasip=10%2E0%2E0%2E1\r\n"
                        ),
                        String::new(),
                    )
                } else if path.starts_with("/eportal/portal/login") {
                    (
                        200,
                        "OK",
                        String::new(),
                        r#"dr1004({"result":1,"msg":"认证成功"})"#.to_owned(),
                    )
                } else {
                    (404, "Not Found", String::new(), "not found".to_owned())
                };
                let raw = format!(
                    "HTTP/1.1 {status} {reason}\r\nContent-Length: {}\r\nConnection: close\r\n{extra}\r\n{body}",
                    body.len()
                );
                let _ = stream.write_all(raw.as_bytes());
            }
        });

        let base = format!("http://{addr}");
        let mut cfg = ProviderConfig::from_toml_str(camp_net_engine::BUILTIN_USTB_TOML).unwrap();
        let original = camp_net_engine::BUILTIN_USTB_TOML.to_owned();
        let mut rewritten = original;
        for url in &cfg.flows["portal_login"].steps[0].race_urls {
            rewritten = rewritten.replace(url, &format!("{base}/portal-probe"));
        }
        // The IPv6 helper URL is not reached for the IPv4 redirect, but must still parse.
        rewritten = rewritten.replace("http://202.204.48.82", &base);
        rewritten = rewritten.replace(&cfg.service.base_url, &base);
        let eportal = cfg.flows["portal_login"].steps[3]
            .url
            .clone()
            .expect("the portal submission URL");
        rewritten = rewritten.replace(&eportal, &format!("{base}/eportal/portal/login"));
        cfg = ProviderConfig::from_toml_str(&rewritten).unwrap();
        assert!(cfg.capabilities.portal_login);

        let dir = std::env::temp_dir().join(format!(
            "camp-widget-portal-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let mut account = AccountCredential::default();
        account.username = "20200001".to_owned();
        account.password = "secret".to_owned();
        write(
            &dir.join("request.json"),
            &serde_json::to_vec(&Request {
                provider: rewritten,
                account: Some(account),
                hours: 2,
                fallback: true,
                portal: true,
            })
            .unwrap(),
        )
        .unwrap();

        assert!(portal_login(&dir));
        let auth: PortalAuth =
            serde_json::from_slice(&fs::read(dir.join("auth.json")).unwrap()).unwrap();
        assert_eq!(auth.state, "success");
        assert!(auth.updated.is_some());
        let seen = paths.lock().unwrap().clone();
        let submission = seen
            .iter()
            .find(|path| path.starts_with("/eportal/portal/login"))
            .expect("the portal submission request");
        assert!(submission.contains("wlan_user_mac=000000000000"));
        assert!(submission.contains("wlan_user_ip=10.1.2.3"));
        assert!(seen.iter().any(|path| path.starts_with("/portal-probe")));
        fs::remove_dir_all(dir).unwrap();
    }
}
