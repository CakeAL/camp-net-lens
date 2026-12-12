//! Settings persistence, legacy config migration, electric ledger, and OneDrive PKCE sync.

use camp_net_core as core;
use camp_net_sync::{ElectricLedgerStore, OneDriveClient, SettingsStore};
use nsh_core::prelude::*;

use crate::dto::{JsAppSettings, JsElectricLedger, JsPkceAuthChallenge, resolve_data_dir};

/// Local storage, migration, and OneDrive PKCE synchronization helpers exposed to TSX.
#[module]
pub struct SyncTools;

#[module]
impl SyncTools {
    /// Reads the saved wallpaper as an image source, if this device has one.
    pub async fn load_wallpaper(data_dir: Option<String>) -> Result<Option<String>, String> {
        let store = SettingsStore::new(resolve_data_dir(data_dir).join("settings.json"));
        blocking(move || store.load_wallpaper().map_err(|err| err.to_string()))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Saves the selected image locally and returns an image source for immediate display.
    pub async fn save_wallpaper(
        bytes: Vec<u8>,
        data_dir: Option<String>,
    ) -> Result<String, String> {
        let store = SettingsStore::new(resolve_data_dir(data_dir).join("settings.json"));
        blocking(move || store.save_wallpaper(&bytes).map_err(|err| err.to_string()))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Clears the saved image from the current device.
    pub async fn clear_wallpaper(data_dir: Option<String>) -> Result<(), String> {
        let store = SettingsStore::new(resolve_data_dir(data_dir).join("settings.json"));
        blocking(move || store.clear_wallpaper().map_err(|err| err.to_string()))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Opens the directory containing the local config and data files in a desktop file manager.
    pub async fn open_settings_directory() -> Result<(), String> {
        let store = SettingsStore::new(resolve_data_dir(None).join("settings.json"));
        blocking(move || store.open_directory().map_err(|err| err.to_string()))
            .await
            .map_err(|err| err.to_string())?
    }

    /// Returns whether an update check should run and records its time if due or manual.
    pub async fn record_update_check(
        manual: bool,
        data_dir: Option<String>,
    ) -> Result<bool, String> {
        let store = SettingsStore::new(resolve_data_dir(data_dir).join("settings.json"));
        blocking(move || {
            store
                .record_update_check(manual)
                .map_err(|err| err.to_string())
        })
        .await
        .map_err(|err| err.to_string())?
    }

    /// Loads persisted application settings from local storage.
    pub async fn load_settings(data_dir: Option<String>) -> Result<JsAppSettings, String> {
        let path = resolve_data_dir(data_dir).join("settings.json");
        blocking(move || {
            let store = SettingsStore::new(path);
            store
                .load()
                .inspect(|s| crate::widget::publish(store.path(), s))
                .map(|s| JsAppSettings::from(&s))
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// Saves `settings` atomically to local storage.
    pub async fn save_settings(
        settings: JsAppSettings,
        data_dir: Option<String>,
    ) -> Result<(), String> {
        let path = resolve_data_dir(data_dir).join("settings.json");
        let core_settings = core::AppSettings::from(&settings);
        blocking(move || {
            let store = SettingsStore::new(path);
            store
                .save(&core_settings)
                .inspect(|_| crate::widget::publish(store.path(), &core_settings))
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// Imports a legacy `ustb-wifi-tools` `config.json` string and returns merged settings.
    pub async fn import_legacy_config(
        raw_legacy_json: String,
        provider_id: String,
        data_dir: Option<String>,
    ) -> Result<JsAppSettings, String> {
        let path = resolve_data_dir(data_dir).join("settings.json");
        blocking(move || {
            let store = SettingsStore::new(path);
            store
                .import_legacy_json(&raw_legacy_json, &provider_id)
                .inspect(|s| crate::widget::publish(store.path(), s))
                .map(|s| JsAppSettings::from(&s))
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// Loads chronological dormitory electricity history for `ammeter_number`.
    pub async fn load_electric_ledger(
        ammeter_number: String,
        provider_id: String,
        data_dir: Option<String>,
    ) -> Result<JsElectricLedger, String> {
        let path = resolve_data_dir(data_dir);
        blocking(move || {
            let ledger = ElectricLedgerStore::for_meter(&path, &provider_id, &ammeter_number)
                .map_err(|e| e.to_string())?;
            ledger
                .load(&ammeter_number)
                .map(|l| JsElectricLedger::from(&l))
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// Generates an OAuth2 PKCE authorize URL and code verifier for OneDrive cloud sync.
    pub fn onedrive_begin_auth() -> JsPkceAuthChallenge {
        let client = OneDriveClient::new();
        let ch = client.begin_auth();
        JsPkceAuthChallenge {
            authorize_url: ch.authorize_url,
            code_verifier: ch.code_verifier,
            state: ch.state,
        }
    }

    /// Completes OneDrive OAuth2 PKCE code exchange and uploads `settings` to `approot:/setting.txt`.
    pub async fn onedrive_complete_upload(
        code_or_redirect_url: String,
        code_verifier: String,
        settings: JsAppSettings,
    ) -> Result<(), String> {
        let core_settings = core::AppSettings::from(&settings);
        background(async move {
            let client = OneDriveClient::new();
            let token = client
                .exchange_code(&code_or_redirect_url, &code_verifier)
                .await
                .map_err(|e| e.to_string())?;
            client
                .upload_settings(&token, &core_settings)
                .await
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// Completes OneDrive OAuth2 PKCE code exchange, downloads `setting.txt`, and persists it locally.
    pub async fn onedrive_complete_download(
        code_or_redirect_url: String,
        code_verifier: String,
        data_dir: Option<String>,
    ) -> Result<JsAppSettings, String> {
        let settings_path = resolve_data_dir(data_dir).join("settings.json");
        background(async move {
            let client = OneDriveClient::new();
            let token = client
                .exchange_code(&code_or_redirect_url, &code_verifier)
                .await
                .map_err(|e| e.to_string())?;
            let downloaded = client
                .download_settings(&token)
                .await
                .map_err(|e| e.to_string())?;
            SettingsStore::new(&settings_path)
                .save(&downloaded)
                .inspect(|_| crate::widget::publish(&settings_path, &downloaded))
                .map_err(|e| e.to_string())?;
            Ok::<JsAppSettings, String>(JsAppSettings::from(&downloaded))
        })
        .await
        .map_err(|e| e.to_string())?
    }
}
