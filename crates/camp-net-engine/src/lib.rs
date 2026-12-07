//! Config-driven HTTP pipeline, WRDVPN cipher engine, extractors, and adapters for `camp-net-lens`.

pub mod adapter;
pub mod extractor;
pub mod pipeline;
pub mod template;
pub mod webvpn;

pub use adapter::{BUILTIN_USTB_TOML, ConfigDrivenAdapter, ProviderAdapter, ProviderRegistry};

#[cfg(test)]
mod tests {
    use super::*;
    use camp_net_core::{ErrorCode, ProviderConfig, WebVpnConfig, WebVpnEngine};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    #[test]
    fn loads_and_validates_builtin_ustb_provider_toml() {
        let registry = ProviderRegistry::builtin_only().expect("builtin registry should load");
        let list = registry.list();
        assert_eq!(list.len(), 1);
        assert!(list[0].builtin);
        assert!(list[0].capabilities.portal_login);
        assert!(list[0].capabilities.webvpn);
        assert!(list[0].capabilities.ammeter);
        assert_eq!(list[0].speedtest_sites.len(), 6);
    }

    #[test]
    fn webvpn_round_trips_and_matches_known_cipher_behavior() {
        let registry = ProviderRegistry::builtin_only().unwrap();
        let adapter = registry.build_adapter("ustb").unwrap();

        let cfg = adapter.config();
        let vpn_cfg = cfg.transport.webvpn.as_ref().unwrap();
        let target_url = format!("{}/Self/login/", cfg.service.base_url);
        let encrypted = adapter.encrypt_webvpn_url(&target_url).unwrap();
        assert!(encrypted.starts_with(&vpn_cfg.host));
        let decrypted = adapter.decrypt_webvpn_url(&encrypted).unwrap();
        assert_eq!(decrypted, target_url);

        let mut custom_cfg = WebVpnConfig::default();
        custom_cfg.engine = WebVpnEngine::WrdvpnAes128Cfb;
        custom_cfg.host = "https://vpn.example.edu".to_owned();
        custom_cfg.key = "wrdvpnisthebest!".to_owned();
        custom_cfg.iv = "wrdvpnisthebest!".to_owned();
        custom_cfg.zero_pad = true;
        let port_url = "http://192.0.2.66:8080/portal/login?v=1";
        let enc_port = webvpn::encrypt_url(port_url, &custom_cfg).unwrap();
        assert!(enc_port.contains("/http-8080/"));
        assert_eq!(
            webvpn::decrypt_url(&enc_port, &custom_cfg).unwrap(),
            port_url
        );
    }

    async fn spawn_mock_server<F>(handler: F) -> (String, tokio::task::JoinHandle<()>)
    where
        F: Fn(&str, &str) -> (u16, Vec<(String, String)>, String) + Send + Sync + 'static,
    {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let handler = std::sync::Arc::new(handler);
        let handle = tokio::spawn(async move {
            loop {
                let Ok((mut stream, _)) = listener.accept().await else {
                    break;
                };
                let handler = handler.clone();
                tokio::spawn(async move {
                    let mut buf = vec![0u8; 8192];
                    let n = stream.read(&mut buf).await.unwrap_or(0);
                    if n == 0 {
                        return;
                    }
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let first_line = req.lines().next().unwrap_or("");
                    let path = first_line.split_whitespace().nth(1).unwrap_or("/");
                    let (status, headers, body) = handler(path, &req);
                    let status_text = match status {
                        200 => "OK",
                        302 => "Found",
                        _ => "Error",
                    };
                    let mut raw = format!(
                        "HTTP/1.1 {status} {status_text}\r\nContent-Length: {}\r\nConnection: close\r\n",
                        body.len()
                    );
                    for (k, v) in headers {
                        raw.push_str(&format!("{k}: {v}\r\n"));
                    }
                    raw.push_str("\r\n");
                    raw.push_str(&body);
                    let _ = stream.write_all(raw.as_bytes()).await;
                });
            }
        });
        (format!("http://{addr}"), handle)
    }

    #[tokio::test]
    async fn config_driven_adapter_executes_self_service_webvpn_and_portal_flows() {
        let base_cfg = ProviderConfig::from_toml_str(BUILTIN_USTB_TOML).unwrap();
        let base_clone = base_cfg.clone();

        let (base, server_task) = spawn_mock_server(move |path, req| {
            let suffix_path = path.split('?').next().unwrap_or(path);
            if path == "/login" {
                return (
                    200,
                    vec![(
                        "Set-Cookie".to_owned(),
                        "wrdvpn=outer_tok; Path=/".to_owned(),
                    )],
                    r#"<input type="hidden" name="captcha_id" value="cap77" />"#.to_owned(),
                );
            }
            if path == "/do-login" {
                assert!(req.contains("wrdvpn=outer_tok"));
                return (200, vec![], "ok".to_owned());
            }
            // Handle WebVPN-rewritten paths like `/https/<hex>/Self/...`
            let inner_path = if suffix_path.starts_with("/http") {
                let parts: Vec<&str> = suffix_path.splitn(4, '/').collect();
                if parts.len() == 4 {
                    format!("/{}", parts[3])
                } else {
                    suffix_path.to_owned()
                }
            } else {
                suffix_path.to_owned()
            };

            if inner_path.starts_with("/Self/login/randomCode") {
                return (200, vec![], "ok".to_owned());
            }
            if inner_path == "/Self/login/" {
                return (
                    200,
                    vec![(
                        "Set-Cookie".to_owned(),
                        "JSESSIONID=mock123; Path=/".to_owned(),
                    )],
                    r#"<form><input name="checkcode" value="CHK99" /></form>"#.to_owned(),
                );
            }
            if inner_path == "/Self/login/verify" {
                assert!(req.contains("JSESSIONID=mock123"));
                return (
                    200,
                    vec![],
                    r#"<script>(function(user){ window.user = user || {}; })({"userName":"20200001","userRealName":"Test User","leftMoney":35.5,"leftFlow":12000,"invalidDate":1893456000000,"internetDownFlow":3000,"internetUpFlow":500,"chinanetDownFlow":8000,"chinanetUpFlow":2000,"serviceDefault":{"defaultName":"Campus 50G"},"userGroup":{"flowStart":51200,"flowRate":"100M"}});</script>"#.to_owned(),
                );
            }
            if inner_path == "/Self/dashboard" {
                return (
                    200,
                    vec![],
                    r#"<script>(function(user){ window.user = user || {}; })({"userName":"20200001","userRealName":"Test User","leftMoney":35.5,"leftFlow":12000,"invalidDate":1893456000000,"internetDownFlow":3000,"internetUpFlow":500,"chinanetDownFlow":8000,"chinanetUpFlow":2000,"serviceDefault":{"defaultName":"Campus 50G"},"userGroup":{"flowStart":51200,"flowRate":"100M"}});</script>"#.to_owned(),
                );
            }
            if inner_path == "/Self/dashboard/getOnlineList" {
                return (
                    200,
                    vec![],
                    r#"[{"sessionId":"S1","ip":"10.0.0.2","mac":"AA:BB:CC:DD:EE:FF","loginTime":"2026-12-07 09:00","useTime":600,"downFlow":1024,"upFlow":256,"hostName":"Laptop","terminalType":"macOS"}]"#.to_owned(),
                );
            }
            if inner_path == "/Self/dashboard/getLoginHistory" {
                return (
                    200,
                    vec![],
                    r#"[[1700000000000,1700003600000,"10.0.0.2","AA:BB:CC:DD:EE:FF",60,128.5,0,0.0,"Laptop","macOS"]]"#.to_owned(),
                );
            }
            if inner_path.starts_with("/Self/bill/getMonthPay") {
                return (
                    200,
                    vec![],
                    r#"{"summary":{"USEDMONEY":12.0,"USEFLOW":5000.0,"USETIME":900.0},"rows":[[1767225600000,1769904000000,"PlanA",0,12.0,900.0,5000.0]]}"#.to_owned(),
                );
            }
            if inner_path.starts_with("/Self/bill/getUserOnlineLog") {
                if path.contains("startTime=2025-01-01") {
                    return (200, vec![], "NO DATA".to_owned());
                }
                return (
                    200,
                    vec![],
                    r#"{"summary":{"COU":1,"COSTMONEY":1.5,"TIME":30.0,"FLOW":256.0},"rows":[{"loginTime":1767225600000,"logoutTime":1767227400000,"time":30.0,"flow":256.0,"costMoney":1.5,"fldupflowIPV4":10,"flddownflowIPV4":100,"fldupflowIPV6":20,"flddownflowIPV6":126,"userIp":"10.0.0.2","flduserip1":"2001:db8::1"}]}"#.to_owned(),
                );
            }
            if inner_path == "/Self/service/myMac" {
                return (200, vec![], "ajaxCsrfToken: 'csrf-42'".to_owned());
            }
            if inner_path == "/Self/service/getMacList" {
                return (
                    200,
                    vec![],
                    r#"{"rows":[[1,"AA:BB:CC:DD:EE:FF","Phone","2026-12-07","10.0.0.3",0,"MyPhone"]]}"#.to_owned(),
                );
            }
            if inner_path.starts_with("/Self/service/updateTerminalName")
                || inner_path.starts_with("/Self/service/unbindmac")
                || inner_path.starts_with("/Self/dashboard/tooffline")
            {
                return (200, vec![], r#"{"success":true}"#.to_owned());
            }
            if inner_path == "/portal-probe" {
                return (
                    302,
                    vec![(
                        "Location".to_owned(),
                        "http://127.0.0.1/redirect?mv6=2001:db8::10".to_owned(),
                    )],
                    String::new(),
                );
            }
            if inner_path == "/1.htm" {
                return (
                    302,
                    vec![(
                        "Location".to_owned(),
                        "http://127.0.0.1/portal?wlanuserip=10.1.2.3&wlanacname=AC1&nasip=10%2E0%2E0%2E1"
                            .to_owned(),
                    )],
                    String::new(),
                );
            }
            if inner_path.starts_with("/eportal/portal/login") {
                return (
                    200,
                    vec![],
                    r#"dr1004({"result":1,"msg":"认证成功"})"#.to_owned(),
                );
            }
            if inner_path == "/ammeter" {
                return (200, vec![], r#"{"ServiceKey":"142.5"}"#.to_owned());
            }
            let _ = &base_clone;
            (404, vec![], "not found".to_owned())
        })
        .await;

        // Dynamically rewrite URLs read out of BUILTIN_USTB_TOML (keeping zero hardcoded school domains in Rust).
        let mut rewritten = BUILTIN_USTB_TOML
            .replace(&base_cfg.service.base_url, &base)
            .replace(&base_cfg.transport.webvpn.as_ref().unwrap().host, &base);
        for url in &base_cfg.flows["portal_login"].steps[0].race_urls {
            rewritten = rewritten.replace(url, &format!("{base}/portal-probe"));
        }
        let v6_step_url = base_cfg.flows["portal_login"].steps[1]
            .url
            .as_deref()
            .unwrap();
        let v6_origin = v6_step_url.trim_end_matches("/1.htm");
        rewritten = rewritten.replace(v6_origin, &base);
        let eportal_url = base_cfg.flows["portal_login"].steps[3]
            .url
            .as_deref()
            .unwrap();
        rewritten = rewritten.replace(eportal_url, &format!("{base}/eportal/portal/login"));
        let ammeter_url = &base_cfg.utilities.ammeter.as_ref().unwrap().url;
        rewritten = rewritten.replace(ammeter_url, &format!("{base}/ammeter"));

        let parsed = ProviderConfig::from_toml_str(&rewritten).unwrap();
        let adapter = ConfigDrivenAdapter::new(parsed, false);

        // 1. Direct login + dashboard + online devices + login history
        let dash = adapter.login("20200001", "secret", false).await.unwrap();
        assert_eq!(dash.user_name, "Test User");
        assert_eq!(dash.left_flow_mb, 12000.0);
        assert_eq!(dash.used_flow_mb, 39200.0);
        assert_eq!(dash.online_devices.len(), 1);
        assert_eq!(dash.recent_history.len(), 1);

        // 2. Yearly bill + online logs + NO DATA assertion
        let bill = adapter.fetch_yearly_bill(2026).await.unwrap();
        assert_eq!(bill.total_money, 12.0);
        assert_eq!(bill.months.len(), 1);

        let logs = adapter
            .fetch_online_logs("2026-12-01", "2026-12-07")
            .await
            .unwrap();
        assert_eq!(logs.total_count, 1);
        assert_eq!(logs.entries.len(), 1);
        assert!((logs.ipv4_down_mb - 100.0).abs() < 1e-6);

        assert!(adapter.check_campus_reachable().await.unwrap());

        let no_data = adapter
            .fetch_online_logs("2025-01-01", "2025-01-02")
            .await
            .unwrap_err();
        assert_eq!(no_data.code(), ErrorCode::NoData);

        // 3. MAC management & kick
        let macs = adapter.fetch_bound_macs().await.unwrap();
        assert_eq!(macs.len(), 1);
        assert!(macs[0].online);
        assert_eq!(macs[0].alias, "MyPhone");
        adapter
            .rename_bound_mac("AA:BB:CC:DD:EE:FF", "Renamed")
            .await
            .unwrap();
        adapter.kick_device("S1").await.unwrap();

        // 4. WebVPN login & dashboard via rewritten WebVPN URLs
        let vpn_dash = adapter.login("20200001", "secret", true).await.unwrap();
        assert!(vpn_dash.via_webvpn);
        assert_eq!(vpn_dash.user_name, "Test User");

        // 5. Portal login over IPv6 branch + ammeter
        let portal = adapter.portal_login("20200001", "secret").await.unwrap();
        assert!(portal.success);
        assert!(portal.via_ipv6);

        let kwh = adapter.fetch_ammeter("1001").await.unwrap();
        assert!((kwh - 142.5).abs() < 1e-6);

        server_task.abort();
    }

    #[tokio::test]
    async fn ip_probe_falls_back_across_candidates_and_skips_invalid_bodies() {
        let (base, server_task) = spawn_mock_server(|path, _| match path {
            "/v4-html" => (200, vec![], "<html>error</html>".to_owned()),
            "/v4-ok" => (200, vec![], "203.0.113.42\n".to_owned()),
            "/v6-ok" => (200, vec![], "2001:db8::42\n".to_owned()),
            _ => (503, vec![], "unavailable".to_owned()),
        })
        .await;

        let base_cfg = ProviderConfig::from_toml_str(BUILTIN_USTB_TOML).unwrap();
        let mut custom_cfg = base_cfg;
        let ip_probe = custom_cfg.utilities.ip_probe.as_mut().unwrap();
        ip_probe.ipv4_url = String::new();
        ip_probe.ipv6_url = String::new();
        ip_probe.ipv4_urls = vec![
            format!("{base}/v4-fail"),
            format!("{base}/v4-html"),
            format!("{base}/v4-ok"),
        ];
        ip_probe.ipv6_urls = vec![format!("{base}/v6-fail"), format!("{base}/v6-ok")];

        let adapter = ConfigDrivenAdapter::new(custom_cfg, false);
        let status = adapter.probe_public_ip().await.unwrap();
        assert_eq!(status.ipv4, "203.0.113.42");
        assert_eq!(status.ipv6, "2001:db8::42");

        server_task.abort();
    }
}
