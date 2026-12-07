//! Safe, deterministic template evaluator for declarative provider configurations.

use std::collections::BTreeMap;
use std::net::Ipv6Addr;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use chrono::Utc;
use sha2::{Digest, Sha256};
use url::Url;

/// Runtime evaluation context passed into template rendering and condition checks.
#[derive(Debug, Clone, Default)]
pub struct EvalContext {
    /// Service base URL (`{{service.base_url}}`).
    pub service_base_url: String,
    /// Authenticated username (`{{account}}`).
    pub account: String,
    /// Authenticated password (`{{password}}`).
    pub password: String,
    /// Action-specific parameters (`{{input.*}}`).
    pub inputs: BTreeMap<String, String>,
    /// Extracted intermediate workflow variables (`{{vars.*}}`).
    pub vars: BTreeMap<String, String>,
    /// Persisted session values (`{{session.*}}`).
    pub session: BTreeMap<String, String>,
}

impl EvalContext {
    /// Looks up a dotted path inside this context.
    #[must_use]
    pub fn resolve_var(&self, path: &str) -> String {
        let trimmed = path.trim();
        match trimmed {
            "service.base_url" => self.service_base_url.clone(),
            "account" => self.account.clone(),
            "password" => self.password.clone(),
            _ if trimmed.starts_with("input.") => self
                .inputs
                .get(&trimmed["input.".len()..])
                .cloned()
                .unwrap_or_default(),
            _ if trimmed.starts_with("vars.") => self
                .vars
                .get(&trimmed["vars.".len()..])
                .cloned()
                .unwrap_or_default(),
            _ if trimmed.starts_with("session.") => self
                .session
                .get(&trimmed["session.".len()..])
                .cloned()
                .unwrap_or_default(),
            _ => self
                .vars
                .get(trimmed)
                .or_else(|| self.inputs.get(trimmed))
                .or_else(|| self.session.get(trimmed))
                .cloned()
                .unwrap_or_default(),
        }
    }
}

/// Evaluates `{{ ... }}` placeholders within `template`.
#[must_use]
pub fn render_template(template: &str, ctx: &EvalContext) -> String {
    let mut output = String::with_capacity(template.len());
    let mut rest = template;
    while let Some(start) = rest.find("{{") {
        output.push_str(&rest[..start]);
        let after_start = &rest[start + 2..];
        if let Some(end) = after_start.find("}}") {
            let expr = &after_start[..end];
            output.push_str(&eval_expr(expr, ctx));
            rest = &after_start[end + 2..];
        } else {
            output.push_str("{{");
            rest = after_start;
            break;
        }
    }
    output.push_str(rest);
    output
}

/// Evaluates step `when` condition (`is_ipv6(vars.x)` or `!is_ipv6(vars.x)`).
#[must_use]
pub fn eval_condition(expr: &str, ctx: &EvalContext) -> bool {
    let trimmed = expr.trim();
    if let Some(inner) = trimmed.strip_prefix('!') {
        return !eval_condition(inner, ctx);
    }
    if let Some(arg) = strip_call(trimmed, "is_ipv6") {
        let value = eval_arg(arg, ctx);
        return value.trim().parse::<Ipv6Addr>().is_ok();
    }
    if let Some((lhs, rhs)) = trimmed.split_once("==") {
        return eval_arg(lhs, ctx) == eval_arg(rhs, ctx);
    }
    if let Some((lhs, rhs)) = trimmed.split_once("!=") {
        return eval_arg(lhs, ctx) != eval_arg(rhs, ctx);
    }
    !ctx.resolve_var(trimmed).is_empty()
}

fn eval_expr(expr: &str, ctx: &EvalContext) -> String {
    let trimmed = expr.trim();
    if trimmed == "random_f64()" {
        return rand::random::<f64>().to_string();
    }
    if trimmed == "timestamp_ms()" {
        return Utc::now().timestamp_millis().to_string();
    }
    if let Some(arg) = strip_call(trimmed, "md5") {
        let val = eval_arg(arg, ctx);
        return format!("{:x}", md5::compute(val.as_bytes()));
    }
    if let Some(arg) = strip_call(trimmed, "sha256") {
        let val = eval_arg(arg, ctx);
        let digest = Sha256::digest(val.as_bytes());
        return hex::encode(digest);
    }
    if let Some(arg) = strip_call(trimmed, "base64") {
        let val = eval_arg(arg, ctx);
        return BASE64_STANDARD.encode(val.as_bytes());
    }
    if let Some(arg) = strip_call(trimmed, "url_encode") {
        let val = eval_arg(arg, ctx);
        return url::form_urlencoded::byte_serialize(val.as_bytes()).collect();
    }
    if let Some(args_str) = strip_call(trimmed, "url_query") {
        let args = split_args(args_str);
        if args.len() == 2 {
            let url_val = eval_arg(args[0], ctx);
            let key = eval_arg(args[1], ctx);
            return extract_url_query_param(&url_val, &key).unwrap_or_default();
        }
    }
    if let Some(args_str) = strip_call(trimmed, "replace") {
        let args = split_args(args_str);
        if args.len() == 3 {
            let source = eval_arg(args[0], ctx);
            let from = eval_arg(args[1], ctx);
            let to = eval_arg(args[2], ctx);
            return source.replace(&from, &to);
        }
    }
    ctx.resolve_var(trimmed)
}

/// Parses a URL's query string returning either a named parameter value or an indexed value.
#[must_use]
pub fn extract_url_query_param(raw_url: &str, param: &str) -> Option<String> {
    if let Ok(parsed) = Url::parse(raw_url.trim()) {
        for (k, v) in parsed.query_pairs() {
            if k == param {
                return Some(v.into_owned());
            }
        }
    }
    // Fallback string scan matching raw percent-encoded values when server omits scheme or encodes dots.
    let query = raw_url.split_once('?')?.1;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=')
            && k == param
        {
            return Some(v.to_owned());
        }
    }
    None
}

/// Extracts the `nth` parameter value matching legacy `url.split(['=', '&']).nth(1 + nth * 2)`.
#[must_use]
pub fn extract_url_nth_value(raw_url: &str, nth_value: usize) -> Option<String> {
    let query = raw_url.split_once('?')?.1;
    query
        .split('&')
        .nth(nth_value)
        .and_then(|pair| pair.split_once('='))
        .map(|(_, v)| v.to_owned())
}

fn eval_arg(raw: &str, ctx: &EvalContext) -> String {
    let trimmed = raw.trim();
    if ((trimmed.starts_with('"') && trimmed.ends_with('"'))
        || (trimmed.starts_with('\'') && trimmed.ends_with('\'')))
        && trimmed.len() >= 2
    {
        return trimmed[1..trimmed.len() - 1].to_owned();
    }
    eval_expr(trimmed, ctx)
}

fn strip_call<'a>(expr: &'a str, fn_name: &str) -> Option<&'a str> {
    let after_name = expr.strip_prefix(fn_name)?.trim_start();
    let inner = after_name.strip_prefix('(')?.strip_suffix(')')?;
    Some(inner)
}

fn split_args(raw: &str) -> Vec<&str> {
    let mut parts = Vec::new();
    let mut depth = 0usize;
    let mut in_quotes: Option<char> = None;
    let mut start = 0usize;
    for (idx, ch) in raw.char_indices() {
        if let Some(q) = in_quotes {
            if ch == q {
                in_quotes = None;
            }
            continue;
        }
        match ch {
            '"' | '\'' => in_quotes = Some(ch),
            '(' => depth += 1,
            ')' => depth = depth.saturating_sub(1),
            ',' if depth == 0 => {
                parts.push(raw[start..idx].trim());
                start = idx + 1;
            }
            _ => {}
        }
    }
    parts.push(raw[start..].trim());
    parts
}
