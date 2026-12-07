//! Atomic local settings persistence and legacy `ustb-wifi-tools` `config.json` importer.

use std::path::{Path, PathBuf};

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
        if let Some(parent) = self.path.parent()
            && !parent.as_os_str().is_empty()
        {
            std::fs::create_dir_all(parent).map_err(|err| {
                CampNetError::Storage(format!(
                    "failed creating directory {}: {err}",
                    parent.display()
                ))
            })?;
        }
        let json = serde_json::to_string_pretty(settings)
            .map_err(|err| CampNetError::Storage(format!("failed serializing settings: {err}")))?;
        let tmp = self.path.with_extension("json.tmp");
        std::fs::write(&tmp, json.as_bytes()).map_err(|err| {
            CampNetError::Storage(format!("failed writing temp file {}: {err}", tmp.display()))
        })?;
        std::fs::rename(&tmp, &self.path).map_err(|err| {
            CampNetError::Storage(format!(
                "failed replacing settings file {}: {err}",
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
