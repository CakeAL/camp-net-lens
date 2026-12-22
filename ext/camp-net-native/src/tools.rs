//! Network diagnostics, WebVPN URL conversion, local MAC probe, and OS accent probe.

use camp_net_engine::{ProviderAdapter, ProviderRegistry};
use nsh_core::prelude::*;

use crate::dto::{
    JsIpLocationInfo, JsLocalMacProbeResult, JsPublicIpStatus, JsSystemAccentInfo, resolve_data_dir,
};

/// Native network utility and OS integration helpers exposed to TSX.
#[module]
pub struct NetTools;

#[module]
impl NetTools {
    /// Probes public IPv4 and IPv6 addresses via the selected provider's echo endpoints.
    pub async fn probe_public_ip(
        provider_id: String,
        data_dir: Option<String>,
    ) -> Result<JsPublicIpStatus, String> {
        let dir = resolve_data_dir(data_dir).join("providers");
        background(async move {
            let registry = ProviderRegistry::load_with_dir(dir).map_err(|e| e.to_string())?;
            let adapter = registry
                .build_adapter(&provider_id)
                .map_err(|e| e.to_string())?;
            let status = adapter.probe_public_ip().await.map_err(|e| e.to_string())?;
            Ok::<JsPublicIpStatus, String>(JsPublicIpStatus {
                ipv4: status.ipv4,
                ipv6: status.ipv6,
            })
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// Queries geographic location for `ip` via the selected provider's IP-geo endpoint.
    pub async fn lookup_ip_location(
        provider_id: String,
        ip: String,
        data_dir: Option<String>,
    ) -> Result<JsIpLocationInfo, String> {
        let dir = resolve_data_dir(data_dir).join("providers");
        background(async move {
            let registry = ProviderRegistry::load_with_dir(dir).map_err(|e| e.to_string())?;
            let adapter = registry
                .build_adapter(&provider_id)
                .map_err(|e| e.to_string())?;
            let info = adapter
                .lookup_ip_location(&ip)
                .await
                .map_err(|e| e.to_string())?;
            Ok::<JsIpLocationInfo, String>(JsIpLocationInfo {
                ip: info.ip,
                country: info.country,
                province: info.province,
                city: info.city,
                isp: info.isp,
                summary: info.summary,
            })
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// Converts an intranet URL into its WebVPN tunnel equivalent using the provider's cipher settings.
    pub fn encrypt_webvpn_url(
        provider_id: String,
        raw_url: String,
        data_dir: Option<String>,
    ) -> Result<String, String> {
        let dir = resolve_data_dir(data_dir).join("providers");
        let registry = ProviderRegistry::load_with_dir(dir).map_err(|e| e.to_string())?;
        let adapter = registry
            .build_adapter(&provider_id)
            .map_err(|e| e.to_string())?;
        adapter
            .encrypt_webvpn_url(&raw_url)
            .map_err(|e| e.to_string())
    }

    /// Restores a WebVPN tunnel URL back to its plain intranet URL.
    pub fn decrypt_webvpn_url(
        provider_id: String,
        vpn_url: String,
        data_dir: Option<String>,
    ) -> Result<String, String> {
        let dir = resolve_data_dir(data_dir).join("providers");
        let registry = ProviderRegistry::load_with_dir(dir).map_err(|e| e.to_string())?;
        let adapter = registry
            .build_adapter(&provider_id)
            .map_err(|e| e.to_string())?;
        adapter
            .decrypt_webvpn_url(&vpn_url)
            .map_err(|e| e.to_string())
    }

    /// Enumerates local network interface MAC and IP addresses on desktop OSes; returns structured unsupported info on mobile.
    pub async fn probe_local_macs() -> Result<JsLocalMacProbeResult, String> {
        blocking(probe_local_macs_impl)
            .await
            .map_err(|e| e.to_string())
    }

    /// Probes the host operating system's accent color (`AppleAccentColor` on macOS, DWM `AccentColor` on Windows).
    pub async fn get_system_accent_color() -> Result<JsSystemAccentInfo, String> {
        blocking(probe_system_accent_impl)
            .await
            .map_err(|e| e.to_string())
    }

    /// Shows or hides the macOS Dock icon by switching between Regular and Accessory activation policies.
    /// No-op on Windows, Linux, iOS, and Android.
    pub fn set_dock_visible(visible: bool) -> bool {
        set_dock_visible_impl(visible)
    }
}

#[cfg(target_os = "macos")]
fn set_dock_visible_impl(visible: bool) -> bool {
    use std::ffi::{CStr, c_void};

    #[link(name = "objc")]
    unsafe extern "C" {
        fn objc_getClass(name: *const std::ffi::c_char) -> *mut c_void;
        fn sel_registerName(name: *const std::ffi::c_char) -> *mut c_void;
        fn objc_msgSend();
    }

    unsafe extern "C" {
        fn pthread_main_np() -> std::ffi::c_int;
        static _dispatch_main_q: c_void;
        fn dispatch_async_f(
            queue: *const c_void,
            context: *mut c_void,
            work: extern "C" fn(*mut c_void),
        );
    }

    extern "C" fn apply_policy(ctx: *mut c_void) {
        let visible = ctx as usize != 0;
        // SAFETY: Always executed on the AppKit main thread with static C strings matching
        // `+[NSApplication sharedApplication]`, `-[NSApplication setActivationPolicy:]`, and
        // `-[NSApplication activateIgnoringOtherApps:]`.
        unsafe {
            let cls = objc_getClass(CStr::from_bytes_with_nul_unchecked(b"NSApplication\0").as_ptr());
            if cls.is_null() {
                return;
            }
            let shared_sel = sel_registerName(
                CStr::from_bytes_with_nul_unchecked(b"sharedApplication\0").as_ptr(),
            );
            let get_shared: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
                std::mem::transmute(objc_msgSend as *const ());
            let app = get_shared(cls, shared_sel);
            if app.is_null() {
                return;
            }
            let policy_sel = sel_registerName(
                CStr::from_bytes_with_nul_unchecked(b"setActivationPolicy:\0").as_ptr(),
            );
            let set_policy: extern "C" fn(*mut c_void, *mut c_void, isize) -> bool =
                std::mem::transmute(objc_msgSend as *const ());
            // NSApplicationActivationPolicyRegular = 0, Accessory = 1
            let _ = set_policy(app, policy_sel, if visible { 0 } else { 1 });
            if visible {
                let activate_sel = sel_registerName(
                    CStr::from_bytes_with_nul_unchecked(b"activateIgnoringOtherApps:\0").as_ptr(),
                );
                let activate: extern "C" fn(*mut c_void, *mut c_void, bool) =
                    std::mem::transmute(objc_msgSend as *const ());
                activate(app, activate_sel, true);
            }
        }
    }

    let arg = usize::from(visible) as *mut c_void;
    // SAFETY: Dispatching an integer-encoded boolean onto the global main queue is always valid.
    unsafe {
        if pthread_main_np() != 0 {
            apply_policy(arg);
        } else {
            dispatch_async_f(&_dispatch_main_q, arg, apply_policy);
        }
    }
    true
}

#[cfg(not(target_os = "macos"))]
fn set_dock_visible_impl(_visible: bool) -> bool {
    true
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn computer_name() -> String {
    #[cfg(target_os = "macos")]
    let name = std::process::Command::new("/usr/sbin/scutil")
        .args(["--get", "ComputerName"])
        .output()
        .ok()
        .filter(|output| output.status.success())
        .and_then(|output| String::from_utf8(output.stdout).ok());
    #[cfg(target_os = "windows")]
    let name = std::env::var("COMPUTERNAME").ok();
    #[cfg(target_os = "linux")]
    let name = std::fs::read_to_string("/proc/sys/kernel/hostname").ok();
    name.unwrap_or_default().trim().to_owned()
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn probe_local_macs_impl() -> JsLocalMacProbeResult {
    use std::collections::BTreeMap;

    use crate::dto::JsLocalInterfaceMac;

    let computer_name = computer_name();
    let Ok(addrs) = if_addrs::get_if_addrs() else {
        return JsLocalMacProbeResult {
            computer_name,
            supported: false,
            reason: "无法读取本机网络适配器列表".to_owned(),
            interfaces: Vec::new(),
        };
    };

    let mut grouped: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for iface in addrs {
        if iface.is_loopback() {
            continue;
        }
        grouped
            .entry(iface.name.clone())
            .or_default()
            .push(iface.ip().to_string());
    }

    let interfaces = grouped
        .into_iter()
        .filter_map(|(name, ips)| {
            let mac = mac_address::mac_address_by_name(&name)
                .ok()
                .flatten()
                .map(|m| m.to_string())
                .unwrap_or_default();
            if mac.is_empty() && ips.is_empty() {
                return None;
            }
            Some(JsLocalInterfaceMac { name, mac, ips })
        })
        .collect();

    JsLocalMacProbeResult {
        computer_name,
        supported: true,
        reason: String::new(),
        interfaces,
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn probe_local_macs_impl() -> JsLocalMacProbeResult {
    JsLocalMacProbeResult {
        computer_name: String::new(),
        supported: false,
        reason: "iOS 与 Android 不向普通应用开放本机硬件 MAC（Android 6+ 的 WifiInfo 返回占位值，Android 10+ 默认按 Wi-Fi 网络使用随机 MAC）。请在系统 Wi-Fi 详情页查看当前网络的 MAC；Portal 认证不依赖这里的结果。".to_owned(),
        interfaces: Vec::new(),
    }
}

#[cfg(target_os = "macos")]
fn probe_system_accent_impl() -> JsSystemAccentInfo {
    let output = std::process::Command::new("defaults")
        .args(["read", "-g", "AppleAccentColor"])
        .output();

    if let Ok(out) = output
        && out.status.success()
    {
        let code = String::from_utf8_lossy(&out.stdout).trim().to_owned();
        let hex = match code.as_str() {
            "-1" => "#8E8E93",
            "0" => "#FF3B30",
            "1" => "#FF9500",
            "2" => "#D97706",
            "3" => "#16A34A",
            "4" => "#007AFF",
            "5" => "#8B5CF6",
            "6" => "#EC4899",
            _ => "#007AFF",
        };
        return JsSystemAccentInfo {
            supported: true,
            hex: hex.to_owned(),
            source: "macos-defaults".to_owned(),
        };
    }

    // Standard macOS default accent when AppleAccentColor key is unset (multicolor/blue).
    JsSystemAccentInfo {
        supported: true,
        hex: "#007AFF".to_owned(),
        source: "macos-default-blue".to_owned(),
    }
}

#[cfg(target_os = "windows")]
fn probe_system_accent_impl() -> JsSystemAccentInfo {
    let output = std::process::Command::new("reg")
        .args([
            "query",
            r"HKCU\Software\Microsoft\Windows\DWM",
            "/v",
            "AccentColor",
        ])
        .output();

    if let Ok(out) = output
        && out.status.success()
    {
        let text = String::from_utf8_lossy(&out.stdout);
        for tok in text.split_whitespace() {
            if let Some(hex_raw) = tok.strip_prefix("0x")
                && let Ok(abgr) = u32::from_str_radix(hex_raw, 16)
            {
                let r = abgr & 0xFF;
                let g = (abgr >> 8) & 0xFF;
                let b = (abgr >> 16) & 0xFF;
                return JsSystemAccentInfo {
                    supported: true,
                    hex: format!("#{r:02X}{g:02X}{b:02X}"),
                    source: "windows-dwm".to_owned(),
                };
            }
        }
    }

    JsSystemAccentInfo {
        supported: true,
        hex: "#0078D4".to_owned(),
        source: "windows-default-blue".to_owned(),
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn probe_system_accent_impl() -> JsSystemAccentInfo {
    JsSystemAccentInfo {
        supported: false,
        hex: String::new(),
        source: "platform-unsupported".to_owned(),
    }
}
