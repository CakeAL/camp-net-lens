//! Dispatch from the settings worker to the platform widget host.
use camp_net_core::AppSettings;
use std::path::Path;

pub(crate) fn publish(path: &Path, settings: &AppSettings) {
    if std::env::var_os("CAMP_NET_LENS_DATA_DIR").is_some() {
        return;
    }
    if let Some(dir) = path.parent() {
        #[cfg(target_vendor = "apple")]
        apple(dir, settings);
        #[cfg(target_os = "android")]
        android::publish(dir, settings);
        #[cfg(not(any(target_vendor = "apple", target_os = "android")))]
        let _ = (dir, settings);
    }
}

#[cfg(target_vendor = "apple")]
fn apple(dir: &Path, settings: &AppSettings) {
    use std::{
        ffi::{CStr, OsStr, c_char},
        os::unix::ffi::OsStrExt,
    };
    unsafe extern "C" {
        fn camp_widget_directory() -> *mut c_char;
        fn camp_widget_free(ptr: *mut c_char);
        fn camp_widget_changed();
    }
    // Host.swift returns a strdup of the app-group path, or nil in a dev host.
    let raw = unsafe { camp_widget_directory() };
    if raw.is_null() {
        return;
    }
    let path = Path::new(OsStr::from_bytes(unsafe { CStr::from_ptr(raw) }.to_bytes())).to_owned();
    unsafe { camp_widget_free(raw) };
    if camp_net_widget::publish(&path, dir, settings).unwrap_or(false) {
        unsafe { camp_widget_changed() };
    }
}

#[cfg(target_os = "android")]
mod android;
