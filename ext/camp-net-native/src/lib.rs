//! NSH native bridge module for `camp-net-lens`.

use nsh_core::prelude::*;

pub mod dto;
pub mod providers;
pub mod session;
pub mod sync;
pub mod tools;
mod widget;

use providers::ProviderStore;
use session::CampusSession;
use sync::SyncTools;
use tools::NetTools;

/// Exports native campus network capabilities and stateful sessions to TSX.
#[native_module("camp-net-native")]
fn native(registry: &mut Registry) {
    widget::ensure_tls();
    registry
        .module::<BridgeInfo>()
        .module::<ProviderStore>()
        .module::<NetTools>()
        .module::<SyncTools>()
        .class::<CampusSession>();
}

/// Basic bridge metadata exported during workspace bootstrap.
#[module]
pub struct BridgeInfo;

#[module]
impl BridgeInfo {
    /// Returns the native bridge version string.
    pub fn version() -> String {
        env!("CARGO_PKG_VERSION").to_owned()
    }
}
