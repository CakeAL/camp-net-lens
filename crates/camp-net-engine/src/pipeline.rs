//! Async HTTP pipeline executor for declarative flows and endpoints.

use std::collections::BTreeMap;
use std::time::Duration;

use camp_net_core::{
    AssertRule, CampNetError, EndpointConfig, ErrorCode, FlowConfig, HttpMethod, ProviderConfig,
    RequestStep, RetryPolicy, TransportMode,
};
use reqwest::Client;
use reqwest::header::{COOKIE, HeaderMap, HeaderName, HeaderValue};
use tokio::task::JoinSet;

use crate::extractor::{HttpResponseData, run_extractors};
use crate::template::{EvalContext, eval_condition, render_template};
use crate::webvpn;

/// Runtime HTTP client pair (with and without redirect following) and declarative step runner.
#[derive(Debug, Clone)]
pub struct HttpPipeline {
    follow_client: Client,
    no_redirect_client: Client,
}

impl Default for HttpPipeline {
    fn default() -> Self {
        Self::new()
    }
}

impl HttpPipeline {
    /// Creates an HTTP pipeline bypassing system proxies for direct intranet reliability.
    #[must_use]
    pub fn new() -> Self {
        let follow_client = Client::builder()
            .no_proxy()
            .user_agent("CampNetLens/2.0")
            .timeout(Duration::from_millis(8000))
            .build()
            .expect("reqwest follow_client should build");
        let no_redirect_client = Client::builder()
            .no_proxy()
            .user_agent("CampNetLens/2.0")
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_millis(8000))
            .build()
            .expect("reqwest no_redirect_client should build");
        Self {
            follow_client,
            no_redirect_client,
        }
    }

    /// Probes whether `url` responds directly (without proxy) within `timeout_ms`.
    pub async fn probe_reachable(&self, url: &str, timeout_ms: u64) -> bool {
        if url.trim().is_empty() {
            return false;
        }
        match self
            .no_redirect_client
            .get(url)
            .timeout(Duration::from_millis(timeout_ms))
            .send()
            .await
        {
            Ok(resp) => resp.status().as_u16() < 500,
            Err(_) => false,
        }
    }

    /// Fetches a plain-text GET URL directly within `timeout_ms`, returning trimmed body on 2xx.
    pub async fn probe_text_url(&self, url: &str, timeout_ms: u64) -> Option<String> {
        if url.trim().is_empty() {
            return None;
        }
        let resp = self
            .follow_client
            .get(url)
            .timeout(Duration::from_millis(timeout_ms))
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let text = resp.text().await.ok()?;
        let trimmed = text.trim().to_owned();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    }

    /// Executes a declarative multi-step [`FlowConfig`], honoring any [`RetryPolicy`].
    pub async fn execute_flow(
        &self,
        provider: &ProviderConfig,
        flow: &FlowConfig,
        ctx: &mut EvalContext,
        via_webvpn: bool,
    ) -> Result<Option<HttpResponseData>, CampNetError> {
        let mut default_retry = RetryPolicy::default();
        default_retry.max_attempts = 1;
        default_retry.backoff_ms = 0;
        let retry = flow.retry.unwrap_or(default_retry);
        let max_attempts = retry.max_attempts.max(1);
        let base_vars = ctx.vars.clone();
        let mut last_err = None;

        for attempt in 1..=max_attempts {
            ctx.vars = base_vars.clone();
            match self
                .execute_steps(provider, &flow.steps, ctx, via_webvpn)
                .await
            {
                Ok(resp) => {
                    ctx.vars.insert("attempts".to_owned(), attempt.to_string());
                    return Ok(resp);
                }
                Err(err) => {
                    last_err = Some(err);
                    if attempt < max_attempts && retry.backoff_ms > 0 {
                        tokio::time::sleep(Duration::from_millis(retry.backoff_ms)).await;
                    }
                }
            }
        }

        Err(last_err
            .unwrap_or_else(|| CampNetError::Internal("flow failed with no error".to_owned())))
    }

    /// Executes a sequence of [`RequestStep`] entries against the shared [`EvalContext`].
    pub async fn execute_steps(
        &self,
        provider: &ProviderConfig,
        steps: &[RequestStep],
        ctx: &mut EvalContext,
        via_webvpn: bool,
    ) -> Result<Option<HttpResponseData>, CampNetError> {
        let mut last_resp = None;
        for step in steps {
            if let Some(when_expr) = &step.when
                && !eval_condition(when_expr, ctx)
            {
                continue;
            }
            if let Some(delay) = step.delay_before_ms
                && delay > 0
            {
                tokio::time::sleep(Duration::from_millis(delay)).await;
            }

            if step.url.is_none() && step.race_urls.is_empty() {
                run_extractors(&step.extract, None, ctx)?;
                continue;
            }

            let timeout_ms = step.timeout_ms.unwrap_or(8000);
            let resp = if !step.race_urls.is_empty() {
                let mut urls = Vec::with_capacity(step.race_urls.len());
                for raw in &step.race_urls {
                    urls.push(self.resolve_url(provider, raw, step.transport, ctx, via_webvpn)?);
                }
                self.race_get(
                    urls,
                    timeout_ms,
                    step.no_redirect,
                    step.on_timeout_error.as_ref(),
                )
                .await?
            } else {
                let raw_url = step.url.as_deref().unwrap_or("");
                let resolved_url =
                    self.resolve_url(provider, raw_url, step.transport, ctx, via_webvpn)?;
                self.send_single(
                    step.method,
                    &resolved_url,
                    step.no_redirect,
                    timeout_ms,
                    &step.headers,
                    &step.query,
                    &step.form,
                    step.body.as_deref(),
                    step.transport,
                    via_webvpn,
                    ctx,
                )
                .await?
            };

            evaluate_assertions(&step.assert, &resp)?;
            run_extractors(&step.extract, Some(&resp), ctx)?;
            if let Some(cookie_tmpl) = &step.save_session_cookie {
                let val = render_template(cookie_tmpl, ctx);
                if !val.is_empty() {
                    ctx.session.insert("cookie".to_owned(), val);
                }
            }
            last_resp = Some(resp);
        }
        Ok(last_resp)
    }

    /// Executes a single declarative [`EndpointConfig`].
    pub async fn execute_endpoint(
        &self,
        provider: &ProviderConfig,
        endpoint: &EndpointConfig,
        ctx: &mut EvalContext,
        via_webvpn: bool,
    ) -> Result<HttpResponseData, CampNetError> {
        let resolved_url =
            self.resolve_url(provider, &endpoint.url, endpoint.transport, ctx, via_webvpn)?;
        let timeout_ms = endpoint.timeout_ms.unwrap_or(8000);
        let resp = self
            .send_single(
                endpoint.method,
                &resolved_url,
                false,
                timeout_ms,
                &endpoint.headers,
                &endpoint.query,
                &endpoint.form,
                endpoint.body.as_deref(),
                endpoint.transport,
                via_webvpn,
                ctx,
            )
            .await?;

        evaluate_assertions(&endpoint.assert, &resp)?;
        run_extractors(&endpoint.extract, Some(&resp), ctx)?;
        Ok(resp)
    }

    /// Executes a simple parameterized HTTP request without full endpoint configuration.
    #[allow(clippy::too_many_arguments)]
    pub async fn execute_simple_request(
        &self,
        provider: &ProviderConfig,
        method: HttpMethod,
        url_template: &str,
        transport: TransportMode,
        headers: &BTreeMap<String, String>,
        query: &BTreeMap<String, String>,
        form: &BTreeMap<String, String>,
        ctx: &EvalContext,
        via_webvpn: bool,
    ) -> Result<HttpResponseData, CampNetError> {
        let resolved_url = self.resolve_url(provider, url_template, transport, ctx, via_webvpn)?;
        self.send_single(
            method,
            &resolved_url,
            false,
            8000,
            headers,
            query,
            form,
            None,
            transport,
            via_webvpn,
            ctx,
        )
        .await
    }

    fn resolve_url(
        &self,
        provider: &ProviderConfig,
        raw_template: &str,
        transport: TransportMode,
        ctx: &EvalContext,
        via_webvpn: bool,
    ) -> Result<String, CampNetError> {
        let rendered = render_template(raw_template, ctx);
        let use_vpn = match transport {
            TransportMode::Auto => via_webvpn,
            TransportMode::Webvpn => true,
            TransportMode::Direct => false,
        };
        if use_vpn {
            let vpn_cfg = provider.transport.webvpn.as_ref().ok_or_else(|| {
                CampNetError::MissingCapability("provider does not configure WebVPN".to_owned())
            })?;
            webvpn::encrypt_url(&rendered, vpn_cfg)
        } else {
            Ok(rendered)
        }
    }

    #[allow(clippy::too_many_arguments)]
    async fn send_single(
        &self,
        method: HttpMethod,
        url: &str,
        no_redirect: bool,
        timeout_ms: u64,
        headers: &BTreeMap<String, String>,
        query: &BTreeMap<String, String>,
        form: &BTreeMap<String, String>,
        body: Option<&str>,
        transport: TransportMode,
        via_webvpn: bool,
        ctx: &EvalContext,
    ) -> Result<HttpResponseData, CampNetError> {
        let client = if no_redirect {
            &self.no_redirect_client
        } else {
            &self.follow_client
        };

        let mut req = match method {
            HttpMethod::Get => client.get(url),
            HttpMethod::Post => client.post(url),
            HttpMethod::Put => client.put(url),
        }
        .timeout(Duration::from_millis(timeout_ms));

        let use_vpn = matches!(transport, TransportMode::Webvpn)
            || (matches!(transport, TransportMode::Auto) && via_webvpn);
        let session_cookie = ctx.session.get("cookie").map(String::as_str).unwrap_or("");
        let mut header_map = HeaderMap::new();
        let mut saw_cookie_header = false;

        for (k, v_tmpl) in headers {
            let rendered_val = render_template(v_tmpl, ctx);
            if k.eq_ignore_ascii_case("cookie") {
                saw_cookie_header = true;
                let merged = if use_vpn && !session_cookie.is_empty() && !rendered_val.is_empty() {
                    format!("{session_cookie}; {rendered_val}")
                } else if use_vpn && !session_cookie.is_empty() {
                    session_cookie.to_owned()
                } else {
                    rendered_val
                };
                if !merged.is_empty()
                    && let Ok(val) = HeaderValue::from_str(&merged)
                {
                    header_map.insert(COOKIE, val);
                }
            } else if let (Ok(name), Ok(val)) = (
                HeaderName::from_bytes(k.as_bytes()),
                HeaderValue::from_str(&rendered_val),
            ) {
                header_map.insert(name, val);
            }
        }

        if !saw_cookie_header
            && !session_cookie.is_empty()
            && transport != TransportMode::Direct
            && let Ok(val) = HeaderValue::from_str(session_cookie)
        {
            header_map.insert(COOKIE, val);
        }
        if !header_map.is_empty() {
            req = req.headers(header_map);
        }

        if !query.is_empty() {
            let pairs: Vec<(String, String)> = query
                .iter()
                .map(|(k, v)| (k.clone(), render_template(v, ctx)))
                .collect();
            req = req.query(&pairs);
        }

        if !form.is_empty() {
            let pairs: Vec<(String, String)> = form
                .iter()
                .map(|(k, v)| (k.clone(), render_template(v, ctx)))
                .collect();
            req = req.form(&pairs);
        } else if let Some(raw_body) = body {
            req = req.body(render_template(raw_body, ctx));
        }

        let resp = req.send().await.map_err(|err| CampNetError::Network {
            code: ErrorCode::NetworkError,
            message: format!("HTTP request to `{url}` failed: {err}"),
        })?;
        let status = resp.status().as_u16();
        let resp_headers = resp.headers().clone();
        let text = resp.text().await.map_err(|err| CampNetError::Network {
            code: ErrorCode::NetworkError,
            message: format!("failed reading response body from `{url}`: {err}"),
        })?;

        Ok(HttpResponseData {
            status,
            headers: resp_headers,
            body: text,
        })
    }

    async fn race_get(
        &self,
        urls: Vec<String>,
        timeout_ms: u64,
        no_redirect: bool,
        on_timeout: Option<&camp_net_core::TimeoutErrorSpec>,
    ) -> Result<HttpResponseData, CampNetError> {
        let client = if no_redirect {
            self.no_redirect_client.clone()
        } else {
            self.follow_client.clone()
        };
        let mut set = JoinSet::new();
        for url in urls {
            let client = client.clone();
            set.spawn(async move {
                let resp = client
                    .get(&url)
                    .timeout(Duration::from_millis(timeout_ms))
                    .send()
                    .await
                    .map_err(|err| err.to_string())?;
                let status = resp.status().as_u16();
                let headers = resp.headers().clone();
                let body = resp.text().await.map_err(|err| err.to_string())?;
                Ok::<HttpResponseData, String>(HttpResponseData {
                    status,
                    headers,
                    body,
                })
            });
        }

        let mut last_err = None;
        while let Some(joined) = set.join_next().await {
            match joined {
                Ok(Ok(data)) => {
                    set.abort_all();
                    return Ok(data);
                }
                Ok(Err(err)) => last_err = Some(err),
                Err(err) => last_err = Some(err.to_string()),
            }
        }

        if let Some(spec) = on_timeout {
            return Err(CampNetError::from_code(
                ErrorCode::from_rule_code(&spec.code),
                spec.message.clone(),
            ));
        }

        Err(CampNetError::Network {
            code: ErrorCode::NetworkError,
            message: last_err.unwrap_or_else(|| "all raced URLs failed".to_owned()),
        })
    }
}

fn evaluate_assertions(rules: &[AssertRule], resp: &HttpResponseData) -> Result<(), CampNetError> {
    for rule in rules {
        if !rule.status_in.is_empty() && !rule.status_in.contains(&resp.status) {
            return Err(CampNetError::from_code(
                ErrorCode::from_rule_code(&rule.error_code),
                if rule.message.is_empty() {
                    format!("unexpected HTTP status {}", resp.status)
                } else {
                    rule.message.clone()
                },
            ));
        }
        if let Some(needle) = &rule.body_contains
            && !resp.body.contains(needle)
        {
            return Err(CampNetError::from_code(
                ErrorCode::from_rule_code(&rule.error_code),
                if rule.message.is_empty() {
                    format!("response missing expected marker `{needle}`")
                } else {
                    rule.message.clone()
                },
            ));
        }
        if let Some(forbidden) = &rule.body_not_contains
            && resp.body.contains(forbidden)
        {
            return Err(CampNetError::from_code(
                ErrorCode::from_rule_code(&rule.error_code),
                if rule.message.is_empty() {
                    format!("response contained error marker `{forbidden}`")
                } else {
                    rule.message.clone()
                },
            ));
        }
        if let Some(not_eq) = &rule.body_not_equals
            && resp.body.trim() == not_eq
        {
            return Err(CampNetError::from_code(
                ErrorCode::from_rule_code(&rule.error_code),
                if rule.message.is_empty() {
                    format!("response returned `{not_eq}`")
                } else {
                    rule.message.clone()
                },
            ));
        }
    }
    Ok(())
}
