//! Only the Android widget consumes settings outside the application.
use camp_net_core::AppSettings;
use std::path::Path;

#[cfg(target_os = "android")]
mod android;

#[cfg(target_os = "android")]
pub(crate) fn publish(path: &Path, settings: &AppSettings) {
    if std::env::var_os("CAMP_NET_LENS_DATA_DIR").is_none()
        && let Some(dir) = path.parent()
    {
        android::publish(dir, settings);
    }
}

#[cfg(target_os = "android")]
pub(crate) fn ensure_tls() {
    android::ensure_tls();
}

#[cfg(not(target_os = "android"))]
pub(crate) fn ensure_tls() {}

#[cfg(not(target_os = "android"))]
pub(crate) fn publish(_: &Path, _: &AppSettings) {}
