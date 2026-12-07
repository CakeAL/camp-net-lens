//! Declarative WRDVPN AES-128-CFB URL rewriter.

use aes::Aes128;
use camp_net_core::{CampNetError, WebVpnConfig, WebVpnEngine};
use cfb_mode::cipher::{AsyncStreamCipher, KeyIvInit};
use cfb_mode::{Decryptor, Encryptor};
use url::Url;

type Aes128CfbEnc = Encryptor<Aes128>;
type Aes128CfbDec = Decryptor<Aes128>;

fn pad_16(input: &str, zero_pad: bool) -> Result<[u8; 16], CampNetError> {
    let bytes = input.as_bytes();
    if bytes.len() > 16 {
        return Err(CampNetError::InvalidConfig(
            "WebVPN key/iv length cannot exceed 16 bytes".to_owned(),
        ));
    }
    if !zero_pad && bytes.len() < 16 {
        return Err(CampNetError::InvalidConfig(
            "WebVPN key/iv must be 16 bytes when zero_pad is false".to_owned(),
        ));
    }
    let mut out = [0_u8; 16];
    out[..bytes.len()].copy_from_slice(bytes);
    Ok(out)
}

fn aes_cfb_encrypt_host(host: &str, cfg: &WebVpnConfig) -> Result<String, CampNetError> {
    match cfg.engine {
        WebVpnEngine::WrdvpnAes128Cfb => {
            let key = pad_16(&cfg.key, cfg.zero_pad)?;
            let iv = pad_16(&cfg.iv, cfg.zero_pad)?;
            let mut buffer = host.as_bytes().to_vec();
            let padded_len = buffer.len().div_ceil(16) * 16;
            buffer.resize(padded_len, 0);

            Aes128CfbEnc::new_from_slices(&key, &iv)
                .map_err(|err| CampNetError::Internal(format!("WebVPN cipher init failed: {err}")))?
                .encrypt(&mut buffer);

            let encrypted_hex = hex::encode(&buffer[..host.len()]);
            Ok(format!("{}{}", hex::encode(iv), encrypted_hex))
        }
    }
}

fn aes_cfb_decrypt_host(hex_payload: &str, cfg: &WebVpnConfig) -> Result<String, CampNetError> {
    match cfg.engine {
        WebVpnEngine::WrdvpnAes128Cfb => {
            if hex_payload.len() < 32 {
                return Err(CampNetError::Parse(
                    "encrypted WebVPN host token is shorter than IV".to_owned(),
                ));
            }
            let key = pad_16(&cfg.key, cfg.zero_pad)?;
            let (iv_hex, cipher_hex) = hex_payload.split_at(32);
            let iv_bytes = hex::decode(iv_hex).map_err(|err| {
                CampNetError::Parse(format!("invalid WebVPN IV hex payload: {err}"))
            })?;
            let cipher_bytes = hex::decode(cipher_hex).map_err(|err| {
                CampNetError::Parse(format!("invalid WebVPN cipher hex payload: {err}"))
            })?;
            if iv_bytes.len() != 16 {
                return Err(CampNetError::Parse(
                    "decoded WebVPN IV is not 16 bytes".to_owned(),
                ));
            }
            let orig_len = cipher_bytes.len();
            let mut buffer = cipher_bytes;
            let padded_len = buffer.len().div_ceil(16) * 16;
            buffer.resize(padded_len, 0);

            Aes128CfbDec::new_from_slices(&key, &iv_bytes)
                .map_err(|err| CampNetError::Internal(format!("WebVPN cipher init failed: {err}")))?
                .decrypt(&mut buffer);

            String::from_utf8(buffer[..orig_len].to_vec()).map_err(|err| {
                CampNetError::Parse(format!("decrypted WebVPN host is not valid UTF-8: {err}"))
            })
        }
    }
}

/// Converts a plain HTTP/HTTPS campus URL into its WebVPN tunnel URL using `cfg`.
pub fn encrypt_url(raw_url: &str, cfg: &WebVpnConfig) -> Result<String, CampNetError> {
    let parsed = Url::parse(raw_url.trim())
        .map_err(|err| CampNetError::InvalidConfig(format!("invalid target URL: {err}")))?;
    let host = parsed
        .host_str()
        .ok_or_else(|| CampNetError::InvalidConfig("target URL has no host".to_owned()))?;
    let vpn_base = Url::parse(cfg.host.trim()).map_err(|err| {
        CampNetError::InvalidConfig(format!("invalid WebVPN host URL `{}`: {err}", cfg.host))
    })?;

    // If URL is already rewritten to the WebVPN origin, return unchanged.
    if vpn_base.host_str() == Some(host) && parsed.path().starts_with("/http") {
        return Ok(raw_url.trim().to_owned());
    }

    let scheme_part = match parsed.port() {
        Some(port) => format!("{}-{port}", parsed.scheme()),
        None => parsed.scheme().to_owned(),
    };
    let encrypted_host = aes_cfb_encrypt_host(host, cfg)?;
    let mut suffix = parsed.path().to_owned();
    if let Some(query) = parsed.query() {
        suffix.push('?');
        suffix.push_str(query);
    }
    if let Some(fragment) = parsed.fragment() {
        suffix.push('#');
        suffix.push_str(fragment);
    }

    let base = cfg.host.trim_end_matches('/');
    Ok(format!("{base}/{scheme_part}/{encrypted_host}{suffix}"))
}

/// Decodes a WebVPN tunnel URL back into its original campus intranet URL using `cfg`.
pub fn decrypt_url(vpn_url: &str, cfg: &WebVpnConfig) -> Result<String, CampNetError> {
    let parsed = Url::parse(vpn_url.trim())
        .map_err(|err| CampNetError::InvalidConfig(format!("invalid WebVPN URL: {err}")))?;
    let vpn_base = Url::parse(cfg.host.trim()).map_err(|err| {
        CampNetError::InvalidConfig(format!("invalid WebVPN host URL `{}`: {err}", cfg.host))
    })?;
    if parsed.host_str() != vpn_base.host_str() {
        return Err(CampNetError::Parse(
            "URL host does not match configured WebVPN gateway".to_owned(),
        ));
    }

    let trimmed_path = parsed.path().trim_start_matches('/');
    let (scheme_part, rest) = trimmed_path.split_once('/').ok_or_else(|| {
        CampNetError::Parse("WebVPN URL missing scheme and encrypted host segments".to_owned())
    })?;
    let (hex_host, sub_path) = match rest.find('/') {
        Some(idx) => (&rest[..idx], &rest[idx..]),
        None => (rest, "/"),
    };

    let host = aes_cfb_decrypt_host(hex_host, cfg)?;
    let (scheme, port_suffix) = match scheme_part.split_once('-') {
        Some((s, port)) => (s, format!(":{port}")),
        None => (scheme_part, String::new()),
    };

    let mut out = format!("{scheme}://{host}{port_suffix}{sub_path}");
    if let Some(query) = parsed.query() {
        out.push('?');
        out.push_str(query);
    }
    if let Some(fragment) = parsed.fragment() {
        out.push('#');
        out.push_str(fragment);
    }
    Ok(out)
}
