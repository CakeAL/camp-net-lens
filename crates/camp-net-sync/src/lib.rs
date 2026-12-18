//! Local settings persistence, legacy migration, electric ledger, and OneDrive PKCE sync.

mod atomic;
pub mod electric_ledger;
pub mod onedrive;
pub mod settings_store;

pub use electric_ledger::ElectricLedgerStore;
pub use onedrive::{OneDriveClient, PkceAuthChallenge};
pub use settings_store::SettingsStore;

#[cfg(test)]
mod tests {
    use super::*;
    use camp_net_core::{AccentMode, AppearanceMode};
    use std::path::PathBuf;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "camp_net_sync_test_{name}_{}_{}",
            std::process::id(),
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn settings_store_saves_loads_and_imports_legacy_config() {
        let dir = temp_dir("settings");
        let store = SettingsStore::new(dir.join("settings.json"));
        assert_eq!(store.load().unwrap().accent_mode, AccentMode::Emerald);

        let legacy = r#"{
            "account": [["20200001", "pw1"], ["20200002", "pw2"]],
            "ammeter_number": "1042",
            "background_image_path": "/tmp/bg.png",
            "background_transparence": 0.45,
            "background_blur": 12.0,
            "collapsed": true
        }"#;

        let mut imported = store.import_legacy_json(legacy, "ustb").unwrap();
        assert_eq!(imported.active_provider_id, "ustb");
        assert_eq!(imported.accounts.len(), 2);
        assert_eq!(imported.ammeter_number, "1042");
        assert!((imported.background_opacity - 0.45).abs() < 1e-6);
        assert!(imported.sidebar_collapsed);

        imported.appearance = AppearanceMode::Dark;
        imported.accent_mode = AccentMode::System;
        store.save(&imported).unwrap();

        let reloaded = store.load().unwrap();
        assert_eq!(reloaded, imported);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn wallpaper_survives_reopening_and_failed_replacement() {
        let dir = temp_dir("wallpaper");
        let path = dir.join("settings.json");
        let store = SettingsStore::new(&path);
        assert!(store.load_wallpaper().unwrap().is_none());
        let png = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
        let source = store.save_wallpaper(&png).unwrap();
        assert!(source.starts_with("data:image/png;base64,"));
        assert!(store.save_wallpaper(b"invalid").is_err());
        let reopened = SettingsStore::new(&path);
        assert_eq!(reopened.load_wallpaper().unwrap(), Some(source));
        reopened.clear_wallpaper().unwrap();
        assert!(store.load_wallpaper().unwrap().is_none());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn automatic_update_checks_are_due_daily_across_restarts() {
        use std::time::{Duration, SystemTime};
        let dir = temp_dir("update");
        let path = dir.join("settings.json");
        let store = SettingsStore::new(&path);
        assert!(store.record_update_check(false).unwrap());
        let reopened = SettingsStore::new(&path);
        assert!(!reopened.record_update_check(false).unwrap());
        assert!(reopened.record_update_check(true).unwrap());
        // Windows needs write access to change a file's modification time.
        let stamp = std::fs::OpenOptions::new()
            .write(true)
            .open(dir.join("last-update-check"))
            .unwrap();
        stamp
            .set_modified(SystemTime::now() - Duration::from_secs(23 * 60 * 60))
            .unwrap();
        assert!(!reopened.record_update_check(false).unwrap());
        stamp
            .set_modified(SystemTime::now() - Duration::from_secs(24 * 60 * 60))
            .unwrap();
        assert!(reopened.record_update_check(false).unwrap());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn automatic_meter_reads_retry_failures_and_skip_successes() {
        let dir = temp_dir("automatic");
        let store = ElectricLedgerStore::for_meter(&dir, "test", "11").unwrap();
        assert!(
            store
                .collect_today("11", || async {
                    Err(camp_net_core::CampNetError::NoData("offline".into()))
                })
                .await
                .is_err()
        );
        let attempts = std::sync::atomic::AtomicUsize::new(0);
        let read = || {
            store.collect_today("11", || async {
                attempts.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                tokio::task::yield_now().await;
                Ok(10.0)
            })
        };
        let (a, b) = tokio::join!(read(), read());
        assert_eq!(a.unwrap(), b.unwrap());
        assert_eq!(attempts.into_inner(), 1);
        assert!(
            ElectricLedgerStore::for_meter(&dir, "test", "12")
                .unwrap()
                .load("12")
                .unwrap()
                .readings
                .is_empty()
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn electric_ledger_deduplicates_daily_and_computes_usage_average() {
        let dir = temp_dir("ledger");
        let ledger_store = ElectricLedgerStore::new(dir.join("electric.json"));

        let l1 = ledger_store
            .record_for_date("1001", "2026-12-01", 100.0)
            .unwrap();
        assert_eq!(l1.readings.len(), 1);
        assert_eq!(l1.latest_remain_kwh, Some(100.0));

        // Duplicate same-day record is ignored
        let l1_dup = ledger_store
            .record_for_date("1001", "2026-12-01", 98.0)
            .unwrap();
        assert_eq!(l1_dup.readings.len(), 1);
        assert_eq!(l1_dup.latest_remain_kwh, Some(100.0));

        // Two days later: 100 -> 90 over 2 days = 5.0 kWh/day
        let l2 = ledger_store
            .record_for_date("1001", "2026-12-03", 90.0)
            .unwrap();
        assert_eq!(l2.readings.len(), 2);
        assert_eq!(l2.latest_remain_kwh, Some(90.0));
        assert!((l2.latest_average_kwh.unwrap() - 5.0).abs() < 1e-6);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn onedrive_pkce_token_upload_and_download_round_trip() {
        let stored_blob = std::sync::Arc::new(tokio::sync::Mutex::new(String::new()));
        let blob_ref = stored_blob.clone();

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            loop {
                let Ok((mut stream, _)) = listener.accept().await else {
                    break;
                };
                let blob_ref = blob_ref.clone();
                tokio::spawn(async move {
                    let mut buf = vec![0u8; 8192];
                    let n = stream.read(&mut buf).await.unwrap_or(0);
                    if n == 0 {
                        return;
                    }
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let mut lines = req.lines();
                    let first = lines.next().unwrap_or("");
                    let body = req.split("\r\n\r\n").nth(1).unwrap_or("");
                    let (status, resp_body) = if first.starts_with("POST /common/oauth2/v2.0/token")
                    {
                        ("200 OK", r#"{"access_token":"tok-123"}"#.to_owned())
                    } else if first.starts_with("PUT /v1.0/drive/special/approot") {
                        *blob_ref.lock().await = body.trim().to_owned();
                        ("200 OK", r#"{"id":"file1"}"#.to_owned())
                    } else if first.starts_with("GET /v1.0/drive/special/approot") {
                        ("200 OK", blob_ref.lock().await.clone())
                    } else {
                        ("404 Not Found", "not found".to_owned())
                    };
                    let raw = format!(
                        "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{resp_body}",
                        resp_body.len()
                    );
                    let _ = stream.write_all(raw.as_bytes()).await;
                });
            }
        });

        let base = format!("http://{addr}");
        let client = OneDriveClient::new().with_endpoints(base.clone(), base);
        let challenge = client.begin_auth();
        assert!(
            challenge
                .authorize_url
                .contains("code_challenge_method=S256")
        );

        let token = client
            .exchange_code(
                "https://login.microsoftonline.com/common/oauth2/nativeclient?code=auth-code-99&state=abc",
                &challenge.code_verifier,
            )
            .await
            .unwrap();
        assert_eq!(token, "tok-123");

        let mut settings = camp_net_core::AppSettings::default();
        settings.active_provider_id = "ustb".to_owned();
        settings.ammeter_number = "2026".to_owned();
        client.upload_settings(&token, &settings).await.unwrap();
        let downloaded = client.download_settings(&token).await.unwrap();
        assert_eq!(downloaded, settings);

        // Verify legacy ustb-wifi-tools OneDrive backup compatibility
        use base64::Engine as _;
        let legacy_json =
            r#"{"account":[["U20210001","pw123"]],"ammeter_number":"5678","collapsed":true}"#;
        *stored_blob.lock().await = base64::engine::general_purpose::URL_SAFE.encode(legacy_json);
        let legacy_downloaded = client.download_settings(&token).await.unwrap();
        assert_eq!(legacy_downloaded.accounts.len(), 1);
        assert_eq!(legacy_downloaded.accounts[0].username, "U20210001");
        assert_eq!(legacy_downloaded.ammeter_number, "5678");
        assert!(legacy_downloaded.sidebar_collapsed);

        server.abort();
    }
}
