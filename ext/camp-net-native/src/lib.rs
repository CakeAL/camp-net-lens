//! NSH native bridge module for `camp-net-lens`.

use nsh_core::prelude::*;

/// Exports native campus network capabilities to TSX.
#[native_module("camp-net-native")]
fn native(registry: &mut Registry) {
    registry.module::<BridgeInfo>();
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
