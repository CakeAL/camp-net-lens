//! Response extractors and JSON-to-DTO normalizers driven by declarative `OutputMapConfig`.

use camp_net_core::{
    BoundMac, CampNetError, DashboardSummary, ErrorCode, ExtractRule, ExtractSource, MonthlyBill,
    OnlineDevice, OnlineLogEntry, OnlineLogPage, OutputMapConfig, RowFormat, SessionRecord,
    YearlyBill,
};
use chrono::{Datelike, Local, TimeZone, Utc};
use regex::Regex;
use reqwest::header::HeaderMap;
use scraper::{Html, Selector};
use serde_json::Value;

use crate::template::{
    EvalContext, extract_url_nth_value, extract_url_query_param, render_template,
};

/// HTTP response snapshot passed to extraction and assertion evaluation.
#[derive(Debug, Clone)]
pub struct HttpResponseData {
    /// Numeric HTTP status code.
    pub status: u16,
    /// Response headers.
    pub headers: HeaderMap,
    /// UTF-8 response body text.
    pub body: String,
}

/// Evaluates all `extract` rules for a step or endpoint, mutating `ctx.vars`.
pub fn run_extractors(
    rules: &[ExtractRule],
    resp: Option<&HttpResponseData>,
    ctx: &mut EvalContext,
) -> Result<(), CampNetError> {
    for rule in rules {
        let extracted = match rule.from {
            ExtractSource::Literal => {
                Some(render_template(rule.value.as_deref().unwrap_or(""), ctx))
            }
            ExtractSource::Cookie => {
                let r = resp.ok_or_else(|| {
                    CampNetError::Internal("cookie extractor requires HTTP response".to_owned())
                })?;
                extract_cookies(&r.headers, rule.name.as_deref(), rule.first_pair)
            }
            ExtractSource::Header => {
                let r = resp.ok_or_else(|| {
                    CampNetError::Internal("header extractor requires HTTP response".to_owned())
                })?;
                let header_name = rule.name.as_deref().unwrap_or("");
                r.headers
                    .get(header_name)
                    .and_then(|v| v.to_str().ok())
                    .map(|s| s.trim().to_owned())
            }
            ExtractSource::HtmlAttr => {
                let r = resp.ok_or_else(|| {
                    CampNetError::Internal("html_attr extractor requires HTTP response".to_owned())
                })?;
                let selector_str = rule.selector.as_deref().ok_or_else(|| {
                    CampNetError::InvalidConfig("html_attr rule missing selector".to_owned())
                })?;
                let attr_name = rule.attr.as_deref().ok_or_else(|| {
                    CampNetError::InvalidConfig("html_attr rule missing attr".to_owned())
                })?;
                let selector = Selector::parse(selector_str).map_err(|err| {
                    CampNetError::InvalidConfig(format!(
                        "invalid CSS selector `{selector_str}`: {err}"
                    ))
                })?;
                let doc = Html::parse_document(&r.body);
                doc.select(&selector)
                    .next()
                    .and_then(|el| el.value().attr(attr_name))
                    .map(str::to_owned)
            }
            ExtractSource::Regex => {
                let r = resp.ok_or_else(|| {
                    CampNetError::Internal("regex extractor requires HTTP response".to_owned())
                })?;
                let pattern = rule.pattern.as_deref().ok_or_else(|| {
                    CampNetError::InvalidConfig("regex rule missing pattern".to_owned())
                })?;
                let re = Regex::new(pattern).map_err(|err| {
                    CampNetError::InvalidConfig(format!("invalid regex `{pattern}`: {err}"))
                })?;
                re.captures(&r.body)
                    .and_then(|caps| caps.get(rule.group.unwrap_or(0)))
                    .map(|m| m.as_str().to_owned())
            }
            ExtractSource::JsonPath => {
                let r = resp.ok_or_else(|| {
                    CampNetError::Internal("json_path extractor requires HTTP response".to_owned())
                })?;
                let path = rule.path.as_deref().unwrap_or("$");
                let json: Value = serde_json::from_str(&r.body)
                    .map_err(|err| CampNetError::Parse(format!("invalid JSON body: {err}")))?;
                select_json_path(&json, path).and_then(value_to_string)
            }
            ExtractSource::UrlQuery => {
                let source = match &rule.source {
                    Some(src) => render_template(src, ctx),
                    None => ctx
                        .vars
                        .get("redirect_location")
                        .cloned()
                        .unwrap_or_default(),
                };
                if let Some(nth) = rule.nth_value {
                    extract_url_nth_value(&source, nth)
                } else if let Some(param) = &rule.param {
                    extract_url_query_param(&source, param)
                } else {
                    None
                }
            }
        };

        match extracted {
            Some(val) if !val.is_empty() || !rule.required => {
                ctx.vars.insert(rule.var.clone(), val);
            }
            _ if rule.required => {
                let code = rule
                    .error_code
                    .as_deref()
                    .map(ErrorCode::from_rule_code)
                    .unwrap_or(ErrorCode::ParseError);
                return Err(CampNetError::from_code(
                    code,
                    format!("failed to extract required field `{}`", rule.var),
                ));
            }
            _ => {
                ctx.vars.insert(rule.var.clone(), String::new());
            }
        }
    }
    Ok(())
}

fn extract_cookies(
    headers: &HeaderMap,
    target_name: Option<&str>,
    first_pair: bool,
) -> Option<String> {
    let mut pairs = Vec::new();
    for val in headers.get_all("set-cookie") {
        let Ok(raw) = val.to_str() else {
            continue;
        };
        let kv = raw.split(';').next().unwrap_or("").trim();
        if kv.is_empty() {
            continue;
        }
        if let Some(wanted) = target_name {
            if let Some((k, _)) = kv.split_once('=')
                && k.trim() == wanted
            {
                return Some(kv.to_owned());
            }
        } else {
            pairs.push(kv.to_owned());
            if first_pair {
                break;
            }
        }
    }
    if pairs.is_empty() {
        None
    } else {
        Some(pairs.join("; "))
    }
}

/// Evaluates a simplified JSONPath expression such as `$.summary.USEDMONEY` or `$[2]`.
#[must_use]
pub fn select_json_path<'a>(root: &'a Value, path: &str) -> Option<&'a Value> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed == "$" {
        return Some(root);
    }
    let mut cursor = root;
    let mut rest = trimmed.strip_prefix('$').unwrap_or(trimmed);
    while !rest.is_empty() {
        if let Some(after_dot) = rest.strip_prefix('.') {
            rest = after_dot;
            let end = rest.find(['.', '[']).unwrap_or(rest.len());
            let key = &rest[..end];
            cursor = cursor.get(key)?;
            rest = &rest[end..];
        } else if let Some(after_bracket) = rest.strip_prefix('[') {
            let close = after_bracket.find(']')?;
            let idx_str = after_bracket[..close].trim();
            let idx: usize = idx_str.parse().ok()?;
            cursor = cursor.get(idx)?;
            rest = &after_bracket[close + 1..];
        } else {
            let end = rest.find(['.', '[']).unwrap_or(rest.len());
            let key = &rest[..end];
            cursor = cursor.get(key)?;
            rest = &rest[end..];
        }
    }
    Some(cursor)
}

fn value_to_string(v: &Value) -> Option<String> {
    match v {
        Value::Null => None,
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        other => Some(other.to_string()),
    }
}

fn value_to_f64(v: &Value) -> f64 {
    match v {
        Value::Number(n) => n.as_f64().unwrap_or(0.0),
        Value::String(s) => s.trim().parse::<f64>().unwrap_or(0.0),
        _ => 0.0,
    }
}

fn value_to_i64(v: &Value) -> i64 {
    match v {
        Value::Number(n) => n
            .as_i64()
            .unwrap_or_else(|| n.as_f64().unwrap_or(0.0) as i64),
        Value::String(s) => s.trim().parse::<i64>().unwrap_or(0),
        _ => 0,
    }
}

fn value_to_u64(v: &Value) -> u64 {
    value_to_i64(v).max(0) as u64
}

fn value_to_bool(v: &Value) -> bool {
    match v {
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_i64().unwrap_or(0) != 0,
        Value::String(s) => {
            let low = s.trim().to_ascii_lowercase();
            matches!(low.as_str(), "true" | "1" | "yes" | "online" | "在线")
        }
        _ => false,
    }
}

fn map_string(
    row: &Value,
    fields: &std::collections::BTreeMap<String, String>,
    key: &str,
) -> String {
    fields
        .get(key)
        .and_then(|path| select_json_path(row, path))
        .and_then(value_to_string)
        .unwrap_or_default()
}

fn map_f64(row: &Value, fields: &std::collections::BTreeMap<String, String>, key: &str) -> f64 {
    fields
        .get(key)
        .and_then(|path| select_json_path(row, path))
        .map(value_to_f64)
        .unwrap_or(0.0)
}

fn map_i64(row: &Value, fields: &std::collections::BTreeMap<String, String>, key: &str) -> i64 {
    fields
        .get(key)
        .and_then(|path| select_json_path(row, path))
        .map(value_to_i64)
        .unwrap_or(0)
}

fn format_epoch_date(ms: i64) -> String {
    if ms <= 0 {
        return String::new();
    }
    Utc.timestamp_millis_opt(ms)
        .single()
        .map(|dt| dt.format("%Y-%m-%d").to_string())
        .unwrap_or_default()
}

/// Normalizes a dashboard JSON object into [`DashboardSummary`].
#[must_use]
pub fn map_dashboard(
    json: &Value,
    map: Option<&OutputMapConfig>,
    account_fallback: &str,
    via_webvpn: bool,
) -> DashboardSummary {
    let fields = map.map(|m| {
        if !m.flat_fields.is_empty() {
            &m.flat_fields
        } else {
            &m.fields
        }
    });

    let account = fields
        .map(|f| map_string(json, f, "user_name"))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| account_fallback.to_owned());
    let user_name = fields
        .map(|f| map_string(json, f, "user_real_name"))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| account.clone());
    let package_name = fields
        .map(|f| map_string(json, f, "user_group_name"))
        .unwrap_or_default();
    let left_money = fields
        .map(|f| map_f64(json, f, "left_money"))
        .unwrap_or(0.0);
    let left_flow_mb = fields
        .map(|f| map_f64(json, f, "left_flow_mb"))
        .unwrap_or(0.0);
    let total_flow_mb = fields
        .map(|f| map_f64(json, f, "flow_start_mb"))
        .unwrap_or(0.0);
    let internet_down_mb = fields
        .map(|f| map_f64(json, f, "ipv4_down_mb"))
        .unwrap_or(0.0);
    let internet_up_mb = fields
        .map(|f| map_f64(json, f, "ipv4_up_mb"))
        .unwrap_or(0.0);
    let chinanet_down_mb = fields
        .map(|f| map_f64(json, f, "ipv6_down_mb"))
        .unwrap_or(0.0);
    let chinanet_up_mb = fields
        .map(|f| map_f64(json, f, "ipv6_up_mb"))
        .unwrap_or(0.0);
    let flow_rate_label = fields
        .map(|f| map_string(json, f, "flow_rate"))
        .unwrap_or_default();
    let invalid_date_ms = fields
        .map(|f| map_i64(json, f, "invalid_date_ms"))
        .unwrap_or(0);
    let invalid_date_label = fields
        .and_then(|f| {
            let val = f
                .get("invalid_date_ms")
                .and_then(|p| select_json_path(json, p))?;
            if let Value::String(s) = val
                && !s.chars().all(|c| c.is_ascii_digit())
            {
                return Some(s.clone());
            }
            Some(format_epoch_date(invalid_date_ms))
        })
        .unwrap_or_default();

    let used_flow_mb = if total_flow_mb > 0.0 {
        (total_flow_mb - left_flow_mb).max(0.0)
    } else {
        internet_down_mb + internet_up_mb + chinanet_down_mb + chinanet_up_mb
    };

    let mut summary = DashboardSummary::default();
    summary.account = account;
    summary.user_name = user_name;
    summary.package_name = package_name;
    summary.left_flow_mb = left_flow_mb;
    summary.total_flow_mb = total_flow_mb;
    summary.used_flow_mb = used_flow_mb;
    summary.left_money = left_money;
    summary.invalid_date_ms = invalid_date_ms;
    summary.invalid_date_label = invalid_date_label;
    summary.internet_down_mb = internet_down_mb;
    summary.internet_up_mb = internet_up_mb;
    summary.chinanet_down_mb = chinanet_down_mb;
    summary.chinanet_up_mb = chinanet_up_mb;
    summary.flow_rate_label = flow_rate_label;
    summary.via_webvpn = via_webvpn;
    summary
}

/// Normalizes active online devices list from JSON.
pub fn map_online_devices(
    json: &Value,
    map: Option<&OutputMapConfig>,
) -> Result<Vec<OnlineDevice>, CampNetError> {
    let default_map = OutputMapConfig::default();
    let cfg = map.unwrap_or(&default_map);
    let root_path = cfg.root.as_deref().unwrap_or("$");
    let rows = select_json_path(json, root_path)
        .and_then(Value::as_array)
        .ok_or_else(|| {
            CampNetError::Parse("online_list response is not a JSON array".to_owned())
        })?;
    let fields = if cfg.fields.is_empty() {
        &cfg.row_fields
    } else {
        &cfg.fields
    };

    Ok(rows
        .iter()
        .enumerate()
        .map(|(idx, row)| {
            let session_id = map_string(row, fields, "session_id");
            let ip = map_string(row, fields, "ip");
            let mac = map_string(row, fields, "mac");
            let id = if !session_id.is_empty() {
                session_id.clone()
            } else {
                format!("online-{idx}-{ip}-{mac}")
            };
            let use_time_sec = fields
                .get("use_time_sec")
                .and_then(|p| select_json_path(row, p))
                .map(value_to_u64)
                .unwrap_or(0);
            let mut dev = OnlineDevice::default();
            dev.id = id;
            dev.session_id = session_id;
            dev.ip = ip;
            dev.mac = mac;
            dev.login_time = map_string(row, fields, "login_time");
            dev.device_type = map_string(row, fields, "terminal_type");
            dev.host_name = map_string(row, fields, "host_name");
            dev.use_time_sec = use_time_sec;
            dev.down_flow_kb = map_f64(row, fields, "down_flow_kb");
            dev.up_flow_kb = map_f64(row, fields, "up_flow_kb");
            dev
        })
        .collect())
}

/// Normalizes recent login history items from JSON.
pub fn map_login_history(
    json: &Value,
    map: Option<&OutputMapConfig>,
) -> Result<Vec<SessionRecord>, CampNetError> {
    let default_map = OutputMapConfig::default();
    let cfg = map.unwrap_or(&default_map);
    let root_path = cfg.root.as_deref().unwrap_or("$");
    let rows = select_json_path(json, root_path)
        .and_then(Value::as_array)
        .ok_or_else(|| {
            CampNetError::Parse("login_history response is not a JSON array".to_owned())
        })?;
    let fields = if cfg.fields.is_empty() {
        &cfg.row_fields
    } else {
        &cfg.fields
    };

    Ok(rows
        .iter()
        .enumerate()
        .map(|(idx, row)| {
            let login_time_ms = map_i64(row, fields, "login_time_ms");
            let ip = map_string(row, fields, "ip");
            let mac = map_string(row, fields, "mac");
            let device_type = {
                let term = map_string(row, fields, "terminal_type");
                if term.is_empty() {
                    map_string(row, fields, "host_name")
                } else {
                    term
                }
            };
            let mut rec = SessionRecord::default();
            rec.id = format!("hist-{login_time_ms}-{idx}");
            rec.login_time_ms = login_time_ms;
            rec.logout_time_ms = map_i64(row, fields, "logout_time_ms");
            rec.ip = ip;
            rec.mac = mac;
            rec.used_flow_mb = map_f64(row, fields, "flow_mb");
            rec.duration_min = map_f64(row, fields, "duration_min");
            rec.cost_money = map_f64(row, fields, "cost_money");
            rec.device_type = device_type;
            rec
        })
        .collect())
}

/// Normalizes yearly/monthly billing summary from JSON.
pub fn map_yearly_bill(
    year: i32,
    json: &Value,
    map: Option<&OutputMapConfig>,
) -> Result<YearlyBill, CampNetError> {
    let default_map = OutputMapConfig::default();
    let cfg = map.unwrap_or(&default_map);
    let rows_path = cfg
        .rows_root
        .as_deref()
        .or(cfg.root.as_deref())
        .unwrap_or("$.rows");
    let rows = select_json_path(json, rows_path)
        .and_then(Value::as_array)
        .ok_or_else(|| CampNetError::Parse("yearly_bill missing rows array".to_owned()))?;

    let row_fields = if cfg.row_fields.is_empty() {
        &cfg.fields
    } else {
        &cfg.row_fields
    };

    let months: Vec<MonthlyBill> = rows
        .iter()
        .enumerate()
        .map(|(idx, row)| {
            let start_time_ms = map_i64(row, row_fields, "start_time_ms");
            let month = Local
                .timestamp_millis_opt(start_time_ms)
                .single()
                .map(|dt| dt.month())
                .unwrap_or((idx + 1) as u32);
            let mut bill = MonthlyBill::default();
            bill.id = format!("bill-{year}-{month:02}-{idx}");
            bill.month = month;
            bill.start_time_ms = start_time_ms;
            bill.end_time_ms = map_i64(row, row_fields, "end_time_ms");
            bill.user_type = map_string(row, row_fields, "user_type");
            bill.base_money = map_f64(row, row_fields, "base_money");
            bill.used_money = map_f64(row, row_fields, "used_money");
            bill.used_time_min = map_f64(row, row_fields, "used_time_min");
            bill.used_flow_mb = map_f64(row, row_fields, "used_flow_mb");
            bill
        })
        .collect();

    let total_money = if cfg.summary.contains_key("used_money") {
        map_f64(json, &cfg.summary, "used_money")
    } else {
        months.iter().map(|m| m.used_money).sum()
    };
    let total_flow_mb = if cfg.summary.contains_key("used_flow_mb") {
        map_f64(json, &cfg.summary, "used_flow_mb")
    } else {
        months.iter().map(|m| m.used_flow_mb).sum()
    };
    let total_time_min = if cfg.summary.contains_key("used_time_min") {
        map_f64(json, &cfg.summary, "used_time_min")
    } else {
        months.iter().map(|m| m.used_time_min).sum()
    };

    let mut bill = YearlyBill::default();
    bill.year = year;
    bill.months = months;
    bill.total_money = total_money;
    bill.total_flow_mb = total_flow_mb;
    bill.total_time_min = total_time_min;
    Ok(bill)
}

/// Normalizes online session logs across a date range from JSON.
pub fn map_online_logs(
    start_date: &str,
    end_date: &str,
    json: &Value,
    map: Option<&OutputMapConfig>,
) -> Result<OnlineLogPage, CampNetError> {
    let default_map = OutputMapConfig::default();
    let cfg = map.unwrap_or(&default_map);
    let rows_path = cfg
        .rows_root
        .as_deref()
        .or(cfg.root.as_deref())
        .unwrap_or("$.rows");
    let rows = select_json_path(json, rows_path)
        .and_then(Value::as_array)
        .ok_or_else(|| CampNetError::Parse("online_logs missing rows array".to_owned()))?;
    let row_fields = if cfg.row_fields.is_empty() {
        &cfg.fields
    } else {
        &cfg.row_fields
    };

    let entries: Vec<OnlineLogEntry> = rows
        .iter()
        .enumerate()
        .map(|(idx, row)| {
            let login_time_ms = map_i64(row, row_fields, "login_time_ms");
            let mut entry = OnlineLogEntry::default();
            entry.id = format!("log-{login_time_ms}-{idx}");
            entry.login_time_ms = login_time_ms;
            entry.logout_time_ms = map_i64(row, row_fields, "logout_time_ms");
            entry.duration_min = map_f64(row, row_fields, "duration_min");
            entry.total_flow_mb = map_f64(row, row_fields, "total_flow_mb");
            entry.cost_money = map_f64(row, row_fields, "cost_money");
            entry.ipv4_up_mb = map_f64(row, row_fields, "ipv4_up_mb");
            entry.ipv4_down_mb = map_f64(row, row_fields, "ipv4_down_mb");
            entry.ipv6_up_mb = map_f64(row, row_fields, "ipv6_up_mb");
            entry.ipv6_down_mb = map_f64(row, row_fields, "ipv6_down_mb");
            entry.ipv4_addr = map_string(row, row_fields, "ipv4_addr");
            entry.ipv6_addr = map_string(row, row_fields, "ipv6_addr");
            entry
        })
        .collect();

    let total_count = cfg
        .summary
        .get("count")
        .and_then(|p| select_json_path(json, p))
        .map(value_to_u64)
        .unwrap_or(entries.len() as u64);
    let summary_or = |key: &str, fallback: f64| -> f64 {
        cfg.summary
            .get(key)
            .and_then(|p| select_json_path(json, p))
            .map(value_to_f64)
            .unwrap_or(fallback)
    };
    let total_cost_money = summary_or("cost_money", entries.iter().map(|e| e.cost_money).sum());
    let total_time_min = summary_or("time_min", entries.iter().map(|e| e.duration_min).sum());
    let total_flow_mb = summary_or(
        "total_flow_mb",
        entries.iter().map(|e| e.total_flow_mb).sum(),
    );
    let ipv4_down_mb = summary_or("ipv4_down_mb", entries.iter().map(|e| e.ipv4_down_mb).sum());
    let ipv4_up_mb = summary_or("ipv4_up_mb", entries.iter().map(|e| e.ipv4_up_mb).sum());
    let ipv6_down_mb = summary_or("ipv6_down_mb", entries.iter().map(|e| e.ipv6_down_mb).sum());
    let ipv6_up_mb = summary_or("ipv6_up_mb", entries.iter().map(|e| e.ipv6_up_mb).sum());

    let mut page = OnlineLogPage::default();
    page.start_date = start_date.to_owned();
    page.end_date = end_date.to_owned();
    page.total_count = total_count;
    page.total_cost_money = total_cost_money;
    page.total_time_min = total_time_min;
    page.total_flow_mb = total_flow_mb;
    page.ipv4_down_mb = ipv4_down_mb;
    page.ipv4_up_mb = ipv4_up_mb;
    page.ipv6_down_mb = ipv6_down_mb;
    page.ipv6_up_mb = ipv6_up_mb;
    page.entries = entries;
    Ok(page)
}

/// Normalizes bound MAC address rows (`tuple_array` or object rows) into [`BoundMac`].
pub fn map_bound_macs(
    json: &Value,
    map: Option<&OutputMapConfig>,
) -> Result<Vec<BoundMac>, CampNetError> {
    let default_map = OutputMapConfig::default();
    let cfg = map.unwrap_or(&default_map);
    let rows_path = cfg
        .rows_root
        .as_deref()
        .or(cfg.root.as_deref())
        .unwrap_or("$.rows");
    let rows = select_json_path(json, rows_path)
        .and_then(Value::as_array)
        .ok_or_else(|| CampNetError::Parse("mac list response missing rows array".to_owned()))?;
    let row_fields = if cfg.row_fields.is_empty() {
        &cfg.fields
    } else {
        &cfg.row_fields
    };

    Ok(rows
        .iter()
        .enumerate()
        .map(|(idx, row)| {
            let mac = map_string(row, row_fields, "mac");
            let online = row_fields
                .get("is_online")
                .and_then(|p| select_json_path(row, p))
                .map(value_to_bool)
                .unwrap_or(false);
            let is_dumb = row_fields
                .get("is_dumb")
                .and_then(|p| select_json_path(row, p))
                .map(value_to_bool)
                .unwrap_or(false);
            let _ = cfg.row_type == RowFormat::TupleArray;
            let mut item = BoundMac::default();
            item.id = if mac.is_empty() {
                format!("mac-{idx}")
            } else {
                mac.clone()
            };
            item.mac = mac;
            item.alias = map_string(row, row_fields, "alias");
            item.device_type = map_string(row, row_fields, "device_type");
            item.online = online;
            item.is_dumb = is_dumb;
            item.last_login = map_string(row, row_fields, "last_login");
            item.last_ip = map_string(row, row_fields, "last_ip");
            item
        })
        .collect())
}

#[cfg(test)]
mod yearly_bill_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn billing_month_uses_local_calendar_at_month_boundary() {
        let january = Local.with_ymd_and_hms(2026, 1, 15, 12, 0, 0).unwrap();
        let february = Local.with_ymd_and_hms(2026, 2, 1, 0, 0, 0).unwrap();
        let mut map = OutputMapConfig::default();
        map.row_fields.insert("start_time_ms".into(), "$[0]".into());
        let bill = map_yearly_bill(
            2026,
            &json!({"rows": [
                [january.timestamp_millis()], [february.timestamp_millis()]
            ]}),
            Some(&map),
        )
        .unwrap();
        assert_eq!(
            bill.months.iter().map(|row| row.month).collect::<Vec<_>>(),
            vec![1, 2]
        );
    }
}
