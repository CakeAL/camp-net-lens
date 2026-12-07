//! Unified error types and structured error codes for `camp-net-lens`.

use serde::{Deserialize, Serialize};
use std::fmt;

/// Machine-readable error code shared across Rust crates, declarative providers, and TSX.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    /// Declarative provider TOML/JSON configuration failed parsing or validation.
    InvalidConfig,
    /// Active provider does not declare support for the requested capability.
    MissingCapability,
    /// Login credentials were rejected or session token could not be verified.
    InvalidCredentials,
    /// Existing session expired and requires re-authentication.
    SessionExpired,
    /// Device is already authenticated on the campus network.
    AlreadyOnline,
    /// Device is not connected to the campus intranet.
    NotOnCampus,
    /// Requested endpoint returned no data for the given range/account.
    NoData,
    /// Network transport, TLS, DNS, or HTTP timeout error.
    NetworkError,
    /// Failed to extract or parse HTML/JSON response payload.
    ParseError,
    /// Local storage or configuration persistence failure.
    StorageError,
    /// Cloud sync (e.g., OneDrive PKCE) failure.
    SyncError,
    /// Feature is unavailable on the current OS (e.g., local NIC probe on iOS/Android).
    PlatformUnsupported,
    /// Unexpected internal error.
    #[default]
    Internal,
}

impl ErrorCode {
    /// Parses a string error code from declarative provider rules.
    #[must_use]
    pub fn from_rule_code(raw: &str) -> Self {
        match raw.trim().to_ascii_uppercase().as_str() {
            "INVALID_CONFIG" => Self::InvalidConfig,
            "MISSING_CAPABILITY" => Self::MissingCapability,
            "INVALID_CREDENTIALS" | "AUTH_FAILED" => Self::InvalidCredentials,
            "SESSION_EXPIRED" => Self::SessionExpired,
            "ALREADY_ONLINE" => Self::AlreadyOnline,
            "NOT_ON_CAMPUS" => Self::NotOnCampus,
            "NO_DATA" => Self::NoData,
            "NETWORK_ERROR" => Self::NetworkError,
            "PARSE_ERROR" => Self::ParseError,
            "STORAGE_ERROR" => Self::StorageError,
            "SYNC_ERROR" => Self::SyncError,
            "PLATFORM_UNSUPPORTED" => Self::PlatformUnsupported,
            _ => Self::Internal,
        }
    }

    /// Returns the canonical wire code string.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::InvalidConfig => "INVALID_CONFIG",
            Self::MissingCapability => "MISSING_CAPABILITY",
            Self::InvalidCredentials => "INVALID_CREDENTIALS",
            Self::SessionExpired => "SESSION_EXPIRED",
            Self::AlreadyOnline => "ALREADY_ONLINE",
            Self::NotOnCampus => "NOT_ON_CAMPUS",
            Self::NoData => "NO_DATA",
            Self::NetworkError => "NETWORK_ERROR",
            Self::ParseError => "PARSE_ERROR",
            Self::StorageError => "STORAGE_ERROR",
            Self::SyncError => "SYNC_ERROR",
            Self::PlatformUnsupported => "PLATFORM_UNSUPPORTED",
            Self::Internal => "INTERNAL",
        }
    }
}

/// Serializable error payload exposed over native/TSX boundaries.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[non_exhaustive]
pub struct ErrorPayload {
    /// Machine-readable error category.
    pub code: ErrorCode,
    /// Human-readable diagnostic or user-facing message.
    pub message: String,
}

impl ErrorPayload {
    /// Creates a new serializable error payload.
    #[must_use]
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

/// Core error type returned by `camp-net-core`, `camp-net-engine`, and `camp-net-sync`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CampNetError {
    /// Invalid or malformed provider configuration.
    InvalidConfig(String),
    /// Requested capability is disabled by the active provider.
    MissingCapability(String),
    /// Authentication failure (bad credentials, WebVPN denial, or Portal rejection).
    AuthFailed {
        /// Fine-grained code distinguishing expired session vs invalid credentials.
        code: ErrorCode,
        /// Descriptive failure message.
        message: String,
    },
    /// Network or HTTP failure (including campus reachability errors).
    Network {
        /// Specific network-layer error code.
        code: ErrorCode,
        /// Descriptive failure message.
        message: String,
    },
    /// Response extraction or parsing failure.
    Parse(String),
    /// Endpoint returned empty/no-data sentinel.
    NoData(String),
    /// File or settings persistence error.
    Storage(String),
    /// Cloud synchronization error.
    Sync(String),
    /// Requested capability is unsupported on the current platform.
    PlatformUnsupported(String),
    /// Unexpected internal logic failure.
    Internal(String),
}

impl CampNetError {
    /// Returns the structured [`ErrorCode`] for this error.
    #[must_use]
    pub const fn code(&self) -> ErrorCode {
        match self {
            Self::InvalidConfig(_) => ErrorCode::InvalidConfig,
            Self::MissingCapability(_) => ErrorCode::MissingCapability,
            Self::AuthFailed { code, .. } => *code,
            Self::Network { code, .. } => *code,
            Self::Parse(_) => ErrorCode::ParseError,
            Self::NoData(_) => ErrorCode::NoData,
            Self::Storage(_) => ErrorCode::StorageError,
            Self::Sync(_) => ErrorCode::SyncError,
            Self::PlatformUnsupported(_) => ErrorCode::PlatformUnsupported,
            Self::Internal(_) => ErrorCode::Internal,
        }
    }

    /// Converts the error into a serializable [`ErrorPayload`].
    #[must_use]
    pub fn to_payload(&self) -> ErrorPayload {
        ErrorPayload::new(self.code(), self.to_string())
    }

    /// Constructs an appropriate typed error from a declarative `ErrorCode` and message.
    #[must_use]
    pub fn from_code(code: ErrorCode, message: impl Into<String>) -> Self {
        let message = message.into();
        match code {
            ErrorCode::InvalidConfig => Self::InvalidConfig(message),
            ErrorCode::MissingCapability => Self::MissingCapability(message),
            ErrorCode::InvalidCredentials | ErrorCode::SessionExpired => {
                Self::AuthFailed { code, message }
            }
            ErrorCode::AlreadyOnline | ErrorCode::NotOnCampus | ErrorCode::NetworkError => {
                Self::Network { code, message }
            }
            ErrorCode::NoData => Self::NoData(message),
            ErrorCode::ParseError => Self::Parse(message),
            ErrorCode::StorageError => Self::Storage(message),
            ErrorCode::SyncError => Self::Sync(message),
            ErrorCode::PlatformUnsupported => Self::PlatformUnsupported(message),
            ErrorCode::Internal => Self::Internal(message),
        }
    }
}

impl fmt::Display for CampNetError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidConfig(msg)
            | Self::MissingCapability(msg)
            | Self::Parse(msg)
            | Self::NoData(msg)
            | Self::Storage(msg)
            | Self::Sync(msg)
            | Self::PlatformUnsupported(msg)
            | Self::Internal(msg) => f.write_str(msg),
            Self::AuthFailed { message, .. } | Self::Network { message, .. } => {
                f.write_str(message)
            }
        }
    }
}

impl std::error::Error for CampNetError {}
