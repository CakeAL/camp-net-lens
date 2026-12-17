//! Atomic local settings persistence and legacy `ustb-wifi-tools` `config.json` importer.

use std::{
    fs, io,
    path::{Path, PathBuf},
    time::{Duration, SystemTime},
};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use camp_net_core::{AccountCredential, AppSettings, CampNetError};
use serde::Deserialize;

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct LegacySettingJson {
    account: Vec<(String, String)>,
    ammeter_number: String,
    background_image_path: String,
    background_transparence: Option<f64>,
    background_blur: Option<f64>,
    collapsed: Option<bool>,
}

/// Manages local `AppSettings` persistence using atomic write-then-rename.
#[derive(Debug, Clone)]
pub struct SettingsStore {
    path: PathBuf,
}

impl SettingsStore {
    /// Creates a store backed by `path` (e.g. `<app_data_dir>/settings.json`).
    #[must_use]
    pub fn new(path: impl Into<PathBuf>) -> Self {
        Self { path: path.into() }
    }

    /// Returns the backing file path.
    #[must_use]
    pub fn path(&self) -> &Path {
        &self.path
    }

    fn directory(&self) -> &Path {
        self.path
            .parent()
            .filter(|p| !p.as_os_str().is_empty())
            .unwrap_or(Path::new("."))
    }

    /// Reads the device-local wallpaper, if present, as an image data URL.
    pub fn load_wallpaper(&self) -> Result<Option<String>, CampNetError> {
        match fs::read(self.directory().join("wallpaper")) {
            Ok(bytes) => wallpaper_data_url(&bytes).map(Some),
            Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(err) => Err(CampNetError::Storage(err.to_string())),
        }
    }

    /// Atomically replaces the device-local wallpaper and returns its image data URL.
    pub fn save_wallpaper(&self, bytes: &[u8]) -> Result<String, CampNetError> {
        let source = wallpaper_data_url(bytes)?;
        crate::atomic::write(&self.directory().join("wallpaper"), bytes)
            .map_err(|err| CampNetError::Storage(err.to_string()))?;
        Ok(source)
    }

    /// Removes the device-local wallpaper.
    pub fn clear_wallpaper(&self) -> Result<(), CampNetError> {
        match fs::remove_file(self.directory().join("wallpaper")) {
            Ok(()) => Ok(()),
            Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(err) => Err(CampNetError::Storage(err.to_string())),
        }
    }

    /// Records an update check if seven days have passed, or if requested manually.
    pub fn record_update_check(&self, manual: bool) -> Result<bool, CampNetError> {
        let path = self.directory().join("last-update-check");
        if !manual {
            match fs::metadata(&path).and_then(|metadata| metadata.modified()) {
                Ok(last)
                    if SystemTime::now()
                        .duration_since(last)
                        .is_ok_and(|age| age < Duration::from_secs(7 * 24 * 60 * 60)) =>
                {
                    return Ok(false);
                }
                Ok(_) => {}
                Err(err) if err.kind() == io::ErrorKind::NotFound => {}
                Err(err) => return Err(CampNetError::Storage(err.to_string())),
            }
        }
        fs::create_dir_all(self.directory())
            .and_then(|()| fs::write(path, []))
            .map_err(|err| CampNetError::Storage(err.to_string()))?;
        Ok(true)
    }

    /// Opens the local settings directory with the system file manager.
    pub fn open_directory(&self) -> Result<(), CampNetError> {
        let dir = self.directory();
        fs::create_dir_all(dir).map_err(|err| CampNetError::Storage(err.to_string()))?;

        #[cfg(target_os = "windows")]
        {
            shell_open_directory(dir)
        }
        #[cfg(any(target_os = "macos", target_os = "linux"))]
        {
            #[cfg(target_os = "macos")]
            let program = "open";
            #[cfg(target_os = "linux")]
            let program = "xdg-open";
            let status = std::process::Command::new(program)
                .arg(dir)
                .status()
                .map_err(|err| CampNetError::Storage(format!("{program}: {err}")))?;
            if !status.success() {
                return Err(CampNetError::Storage(format!("{program}: {status}")));
            }
            Ok(())
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
        Err(CampNetError::PlatformUnsupported(
            "无法打开配置文件夹".into(),
        ))
    }

    /// Loads settings from disk, returning [`AppSettings::default()`] when missing.
    pub fn load(&self) -> Result<AppSettings, CampNetError> {
        if !self.path.exists() {
            return Ok(AppSettings::default());
        }
        let raw = std::fs::read_to_string(&self.path).map_err(|err| {
            CampNetError::Storage(format!(
                "failed reading settings file {}: {err}",
                self.path.display()
            ))
        })?;
        serde_json::from_str::<AppSettings>(&raw).map_err(|err| {
            CampNetError::Storage(format!(
                "failed parsing settings file {}: {err}",
                self.path.display()
            ))
        })
    }

    /// Atomically persists `settings` to disk.
    pub fn save(&self, settings: &AppSettings) -> Result<(), CampNetError> {
        let json = serde_json::to_string_pretty(settings)
            .map_err(|err| CampNetError::Storage(format!("failed serializing settings: {err}")))?;
        crate::atomic::write(&self.path, json.as_bytes()).map_err(|err| {
            CampNetError::Storage(format!(
                "failed saving settings file {}: {err}",
                self.path.display()
            ))
        })
    }

    /// Parses a legacy `ustb-wifi-tools` `config.json` string into `AppSettings`.
    pub fn parse_legacy_json(
        raw_legacy_json: &str,
        base: Option<AppSettings>,
        provider_id: &str,
    ) -> Result<AppSettings, CampNetError> {
        let legacy: LegacySettingJson = serde_json::from_str(raw_legacy_json).map_err(|err| {
            CampNetError::Parse(format!("failed to parse legacy config.json: {err}"))
        })?;
        let mut settings = base.unwrap_or_default();

        if !provider_id.trim().is_empty() {
            settings.active_provider_id = provider_id.trim().to_owned();
        }
        for (username, password) in legacy.account {
            if username.trim().is_empty() {
                continue;
            }
            if let Some(existing) = settings
                .accounts
                .iter_mut()
                .find(|a| a.username == username)
            {
                existing.password = password;
            } else {
                let mut cred = AccountCredential::default();
                cred.username = username;
                cred.password = password;
                settings.accounts.push(cred);
            }
        }
        if !legacy.ammeter_number.trim().is_empty() {
            settings.ammeter_number = legacy.ammeter_number.trim().to_owned();
        }
        if !legacy.background_image_path.trim().is_empty() {
            settings.background_image_path = legacy.background_image_path;
        }
        if let Some(op) = legacy.background_transparence {
            settings.background_opacity = op.clamp(0.0, 1.0);
        }
        if let Some(blur) = legacy.background_blur {
            settings.background_blur = blur.max(0.0);
        }
        if let Some(collapsed) = legacy.collapsed {
            settings.sidebar_collapsed = collapsed;
        }
        Ok(settings)
    }

    /// Merges a legacy `ustb-wifi-tools` `config.json` string into current settings and saves.
    pub fn import_legacy_json(
        &self,
        raw_legacy_json: &str,
        provider_id: &str,
    ) -> Result<AppSettings, CampNetError> {
        let current = self.load().unwrap_or_default();
        let settings = Self::parse_legacy_json(raw_legacy_json, Some(current), provider_id)?;
        self.save(&settings)?;
        Ok(settings)
    }
}

/// Opens `dir` in File Explorer through the Windows shell.
///
/// Launching `explorer.exe` as a child process with `CreateProcess` is not
/// the same thing: the new process can fail to initialize its DLLs with
/// `0xc0000142` and pop up an error dialog. `ShellExecuteW` hands the folder
/// to the running shell instead, which opens it in the existing Explorer.
#[cfg(target_os = "windows")]
fn shell_open_directory(dir: &Path) -> Result<(), CampNetError> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::{
        System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize},
        UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
    };

    let operation: Vec<u16> = "open".encode_utf16().chain(std::iter::once(0)).collect();
    let path: Vec<u16> = dir
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    // SAFETY: both strings are NUL-terminated and outlive the call; the
    // optional window and parameter pointers are null. The shell's handlers
    // ask for a single-threaded COM apartment, initialized and released here.
    unsafe {
        let initialized = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32) >= 0;
        let result = ShellExecuteW(
            std::ptr::null_mut(),
            operation.as_ptr(),
            path.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        );
        if initialized {
            CoUninitialize();
        }
        // ShellExecuteW returns a value greater than 32 on success.
        if result as isize > 32 {
            Ok(())
        } else {
            Err(CampNetError::Storage(format!(
                "ShellExecuteW could not open {} (code {})",
                dir.display(),
                result as isize
            )))
        }
    }
}

fn wallpaper_data_url(bytes: &[u8]) -> Result<String, CampNetError> {
    let format = match bytes {
        [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, ..] => "png",
        [0xff, 0xd8, 0xff, ..] => "jpeg",
        [b'G', b'I', b'F', b'8', ..] => "gif",
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => "webp",
        _ => return Err(CampNetError::Parse("不支持的壁纸图片格式".into())),
    };
    Ok(format!(
        "data:image/{format};base64,{}",
        STANDARD.encode(bytes)
    ))
}
