//! Campus provider registry module exported to TSX.

use camp_net_core::ProviderConfig;
use camp_net_engine::ProviderRegistry;
use nsh_core::prelude::*;

use crate::dto::{JsProviderSummary, resolve_data_dir};

/// Manages built-in and user-imported declarative campus provider TOML configs.
#[module]
pub struct ProviderStore;

#[module]
impl ProviderStore {
    /// Lists all available built-in and imported campus providers.
    pub async fn list_providers(
        data_dir: Option<String>,
    ) -> Result<Vec<JsProviderSummary>, String> {
        let dir = resolve_data_dir(data_dir).join("providers");
        background(async move {
            let registry = ProviderRegistry::load_with_dir(dir).map_err(|e| e.to_string())?;
            Ok::<Vec<JsProviderSummary>, String>(
                registry
                    .list()
                    .iter()
                    .map(JsProviderSummary::from)
                    .collect(),
            )
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// Reads the raw TOML definition of a registered provider by `provider_id`.
    pub async fn get_provider_toml(
        provider_id: String,
        data_dir: Option<String>,
    ) -> Result<String, String> {
        let dir = resolve_data_dir(data_dir).join("providers");
        background(async move {
            let registry = ProviderRegistry::load_with_dir(dir).map_err(|e| e.to_string())?;
            registry.get_toml(&provider_id).map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// Validates raw provider TOML without saving and returns its normalized summary.
    pub fn validate_provider_toml(raw_toml: String) -> Result<JsProviderSummary, String> {
        let cfg = ProviderConfig::from_toml_str(&raw_toml).map_err(|e| e.to_string())?;
        Ok(JsProviderSummary::from(&cfg.summary(false)))
    }

    /// Validates, saves, and registers a custom provider TOML file.
    pub async fn import_provider_toml(
        raw_toml: String,
        data_dir: Option<String>,
    ) -> Result<JsProviderSummary, String> {
        let dir = resolve_data_dir(data_dir).join("providers");
        background(async move {
            let mut registry = ProviderRegistry::load_with_dir(dir).map_err(|e| e.to_string())?;
            let summary = registry.import_toml(&raw_toml).map_err(|e| e.to_string())?;
            Ok::<JsProviderSummary, String>(JsProviderSummary::from(&summary))
        })
        .await
        .map_err(|e| e.to_string())?
    }

    /// Removes a user-imported provider configuration (`built-in` providers cannot be removed).
    pub async fn remove_provider(
        provider_id: String,
        data_dir: Option<String>,
    ) -> Result<(), String> {
        let dir = resolve_data_dir(data_dir).join("providers");
        background(async move {
            let mut registry = ProviderRegistry::load_with_dir(dir).map_err(|e| e.to_string())?;
            registry.remove(&provider_id).map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())?
    }
}
