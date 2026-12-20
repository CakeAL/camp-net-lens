# 其他高校适配与 PR 指南

> 本文档面向希望让 **CampNetLens** 支持自己学校的同学与贡献者，说明如何判断学校后台是否兼容、如何借助 AI Agent 快速编写 `providers/<school_id>.toml`、如何验证跑通并提交 Pull Request（PR）纳入官方内置高校列表。
>
> 相关文档：[声明式配置规范](./provider-spec.md) · [总体架构方案](./architecture.md) · [参考配置 `providers/ustb.toml`](../providers/ustb.toml) · [配置 Schema](../providers/schema.json)

---

## 1. 适配机制总览

CampNetLens 基于 `ustb-wifi-tools` 的纯 Rust 底层架构，使用 **NSH (Native Shell)** 重构为 **Windows / macOS / iOS / Android** 跨平台自适应应用。所有高校差异均从 Rust 代码中剥离，采用**双层扩展架构**：

1. **第一层：声明式配置（`providers/<school_id>.toml`）—— 推荐，零代码改动**
   - 只要学校后台可以通过标准的 HTTP 请求序列完成登录、查询和解析，你只需编写一份 TOML 配置文件。
   - **无需重新编译**：在 App「设置 → 校园网配置（Providers）→ 导入高校配置」中即可热导入并立即试用。
   - **UI 自动适配**：前端依据 `[capabilities]` 动态显隐对应功能入口（例如学校没有电费接口时，设 `ammeter = false` 即可隐藏电费统计）。
2. **第二层：Rust `ProviderAdapter` 扩展 —— 仅针对特殊加密/复杂协议**
   - 如果学校后台需要自定义非对称加密、动态挑战签名（如 SRun `xencode` / RSA / SM2/SM4）或复杂多步交互，可在 `crates/camp-net-engine` 中实现 `ProviderAdapter` trait 覆写对应方法，其余能力仍复用配置引擎。

---

## 2. 支持的校园网后端平台

### 2.1 开箱即用（纯 TOML 即可适配）

| 平台 / 协议类型 | 说明 | 对应配置区块 |
| :--- | :--- | :--- |
| **城市热点 Dr.COM / 哆点体系（`Self` 自助服务 + `ePortal`）** | 例如 `/Self/login/`、`/Self/dashboard`（含内嵌 JSON 或纯 JSON）、`getOnlineList`、`tooffline`、`getMonthPay`、`getUserOnlineLog`、`getMacList` 以及 `/eportal/portal/login`（含 IPv4 / IPv6 302 重定向探测）。**已通过北京科技大学（USTB）完整验证。** | `[flows.self_service_login]`、`[endpoints.*]`、`[flows.portal_login]` |
| **WRDVPN 校园 WebVPN（AES-128-CFB）** | 国内高校广泛使用的 `/https/<iv+cipher>/...` URL 改写型 WebVPN。引擎内建 `wrdvpn_aes_128_cfb`，配置 `host`、`key`、`iv`、`zero_pad` 及 `login_steps` 后，所有 `transport = "auto"` 的接口自动支持校外隧道访问。 | `[transport.webvpn]` |
| **通用 HTTP / 表单 Portal 认证** | 不依赖特殊前端 JS 加密的 HTTP/HTTPS 表单或 Query 参数认证，支持并发竞速探测（`race_urls`）、禁用重定向读取 `302 Location`、条件分支（`when`）、自动重试（`retry`）。 | `[flows.portal_login]` |
| **其他兼容标准 HTTP 的自助服务 / 工具接口** | 认证仅涉及 Cookie、CSRF Token、静态隐藏域、以及 `md5` / `sha256` / `base64` / `url_encode` 等白名单函数的接口；以及宿舍电费查询、IP 归属地 JSON 接口、校内测速站列表。 | `[utilities.*]`、`[guides]`、`[links]` |

### 2.2 需要扩展 Rust `ProviderAdapter`（或暂不直接兼容）

| 场景 | 原因与建议路径 |
| :--- | :--- |
| **深澜 SRun `srun_portal` 动态挑战加密** | 需先获取 `challenge`，再执行自定义 `xencode`、HMAC-MD5、SHA1 校验和拼装；目前模板白名单不含这些原语，需扩展 `ProviderAdapter`。 |
| **统一身份认证（CAS / SSO）动态加密** | 登录密码需 RSA 公钥加密、AES-CBC 动态盐值加密或国密 SM2/SM4 加密时，需在 Rust 层实现对应加密逻辑或适配器。 |
| **强交互验证码 / 2FA** | 需人工识别图形验证码、滑块验证、短信/邮件动态码的登录流程，目前声明式引擎不支持中途弹窗交互。 |
| **非 WRDVPN 协议的 WebVPN** | 例如深信服 SSL VPN（EasyConnect）等私有客户端隧道协议；目前仅内置 `wrdvpn_aes_128_cfb`。 |
| **GraphQL / 复杂 JSON Body / 多页游标循环** | 当前 `output_map` 面向单次请求返回的 JSON 对象或二维数组（`tuple_array`）；不支持循环翻页请求。 |
| **部分平台硬件限制** | iOS / Android 不允许普通应用读取硬件真实 MAC（Android 10+ 默认按 SSID 随机化 MAC），因此 **Portal 认证流不得依赖本机 MAC 探测**；「本机匹配」仅在桌面端自动可用，移动端会自动降级为手动选择已绑定设备。 |

> 不确定学校属于哪一类？打开浏览器开发者工具（F12 → Network）抓一次登录流程，看请求是否只含普通表单、Cookie、隐藏域或 MD5/SHA256/Base64；若如此，基本可以用纯 TOML 完成适配。

---

## 3. 使用 AI Agent 快速适配指南

你可以直接让 AI Coding Agent（例如在仓库根目录打开本项目的 Agent）帮你分析抓包并生成 `providers/<school_id>.toml` 与离线测试。

### 3.1 准备材料（务必先脱敏！）

在向 Agent 发送任何信息前，**必须删除或替换**以下敏感数据：

- 真实学号 / 工号、密码、姓名、手机号、邮箱
- 真实 Cookie（`JSESSIONID`、`wrdvpn_vpn_token` 等）、CSRF Token
- 真实宿舍电表号、设备 MAC 地址（可替换为 `00:11:22:33:44:55`）、公网 IP（可用 `203.0.113.10`）

建议收集以下脱敏后的材料：

1. **网络环境与后台信息**：学校全称/英文简称、主域名（如 `example.edu.cn`）、是否支持校外 WebVPN（若是，提供网关地址和登录页 URL）。
2. **Wi-Fi Portal 认证抓包**（如需要 `portal_login`）：未登录状态下访问内网 HTTP 地址时的 `302 Location` 重定向链路、最终提交认证的 URL / Method / 参数、认证成功与失败的响应文本。
3. **自助服务后台抓包**（如需要 `self_service`）：
   - 登录页 HTML 关键片段（隐藏字段如 `checkcode`）、验证码/激活接口、登录 POST 表单及密码是否经过哈希（如 MD5）。
   - 仪表盘页面或接口响应样本（保留 JSON 结构与字段名，脱敏个人数值）。
   - 按需收集：在线设备列表与踢下线、最近登录记录、年度月账单、上下线流水、已绑定 MAC 列表（含 CSRF 获取方式）、改名/解绑、宿舍电费查询。
4. **实用工具信息**（可选）：校内测速站 URL、计费说明文案、修改密码页面等快捷链接。

### 3.2 推荐给 Agent 的工作流

1. 让 Agent 先阅读本项目规范：`AGENTS.md`、`crates/camp-net-core/src/provider.rs`、`crates/camp-net-engine/src/extractor.rs`、`crates/camp-net-engine/src/template.rs` 以及参考配置 `providers/ustb.toml`。
2. 明确告诉 Agent **哪些功能有、哪些没有**（没有的在 `[capabilities]` 设 `false`，不要编造接口）。
3. 让 Agent 生成 `providers/<school_id>.toml`，**严禁在 Rust 代码中硬编码任何高校域名、IP、正则或表单字段**。
4. 如果需要纳入官方内置高校，让 Agent 在 `crates/camp-net-engine` 中补充基于脱敏 Mock 响应的单元测试，并按第 5 节跑通全部检查。

### 3.3 可直接复制的 Agent Prompt 模板

```text
请帮我为 CampNetLens 适配一所新高校，生成声明式配置 providers/<school_id>.toml。

在动手前，请先阅读：
- AGENTS.md
- doc/school-adaptation.md
- crates/camp-net-core/src/provider.rs
- crates/camp-net-engine/src/template.rs
- crates/camp-net-engine/src/extractor.rs
- providers/ustb.toml

约束要求：
1. 不要在任何 .rs 文件中硬编码学校域名、IP、正则或表单字段名。
2. 仅使用模板函数与提取器实际支持的原语，不要臆造不存在的字段或函数。
3. 抓包中未提供的功能，在 [capabilities] 中设为 false。
4. Portal 认证流不得依赖本机硬件 MAC 读取。
5. 完成后帮我检查配置文件是否能通过 ProviderConfig::from_toml_str 校验；如果我需要提交 PR 内置该学校，请同时补充离线 Mock 单元测试。

学校基本信息：
- id: <school_id>（仅小写字母、数字、- 或 _）
- 学校名称: <全称>
- 简称: <SHORT>
- 域名: <example.edu.cn>
- 后台类型: <例如 Dr.COM Self + ePortal / WRDVPN / 其他>

以下是脱敏后的抓包信息（请求 URL、Header、表单、响应示例）：
<在此粘贴脱敏后的抓包摘要>
```

---

## 4. 构建 `providers/<school_id>.toml` 配置详解

配置文件路径为 `providers/<school_id>.toml`（文件名与 `[meta].id` 保持一致）。`meta.id` 仅允许小写 ASCII 字母、数字、`-` 与 `_`，`meta.schema_version` 固定为 `1`。

### 4.1 最小可用配置骨架

如果只想先跑通「自助服务登录 + 仪表盘查询」，最小配置如下（其他能力全部设为 `false`）：

```toml
[meta]
id = "example"
name = "示例大学"
short_name = "EXU"
campus_domain = "example.edu.cn"
schema_version = 1
maintainers = ["your-github-handle"]
tags = ["drcom", "self-service"]

[capabilities]
portal_login = false
self_service = true
webvpn = false
online_devices = false
kick_offline = false
mac_management = false
mac_rename = false
yearly_bill = false
online_logs = false
ammeter = false
speed_test = false
webvpn_translator = false
ip_geo = false

[service]
base_url = "https://self.example.edu.cn"

[flows.self_service_login]
save_session_cookie_auto = true

[[flows.self_service_login.steps]]
id = "get_login_page"
method = "GET"
url = "{{service.base_url}}/Self/login/"
transport = "auto"
extract = [
  { var = "self_cookie", from = "cookie", required = true, error_code = "NETWORK_ERROR" },
  { var = "check_code", from = "html_attr", selector = 'input[name="checkcode"]', attr = "value", required = true }
]

[[flows.self_service_login.steps]]
id = "verify_login"
method = "POST"
url = "{{service.base_url}}/Self/login/verify"
transport = "auto"
headers = { Cookie = "{{vars.self_cookie}}", Referer = "{{service.base_url}}/Self/login/" }
form = { account = "{{account}}", password = "{{md5(password)}}", checkcode = "{{vars.check_code}}" }
assert = [
  { body_not_contains = "密码错误", error_code = "INVALID_CREDENTIALS", message = "学号或密码错误" }
]

[endpoints.dashboard]
method = "GET"
url = "{{service.base_url}}/Self/dashboard"
transport = "auto"
extract = [
  { var = "raw_json", from = "regex", pattern = 'window\.user = user \|\| \{\};\s*\}\)\((\{.*\})\);', group = 1, required = true, error_code = "SESSION_EXPIRED" }
]

[endpoints.dashboard.output_map]
user_name = "$.userName"
user_real_name = "$.userRealName"
user_group_name = "$.serviceDefault.defaultName"
left_money = "$.leftMoney"
left_flow_mb = "$.leftFlow"
flow_start_mb = "$.userGroup.flowStart"
flow_rate = "$.userGroup.flowRate"
ipv4_down_mb = "$.internetDownFlow"
ipv4_up_mb = "$.internetUpFlow"
ipv6_down_mb = "$.chinanetDownFlow"
ipv6_up_mb = "$.chinanetUpFlow"
invalid_date_ms = "$.invalidDate"
```

### 4.2 能力开关与必备区块对照表

`ProviderConfig::validate()` 与 `ConfigDrivenAdapter` 按以下约定查找流程与端点名称（**名称必须精确匹配**）：

| `[capabilities]` 开关 | 必填 / 关联配置区块 | 运行时输入变量（`{{input.*}}`） / 说明 |
| :--- | :--- | :--- |
| `self_service = true` | `[service]`（`base_url`）、`[flows.self_service_login]`、`[endpoints.dashboard]` | `{{account}}`、`{{password}}`；可选在 `dashboard` 中提取 `vars.raw_json`（否则直接把响应体当作 JSON） |
| `portal_login = true` | `[flows.portal_login]` | `{{account}}`、`{{password}}`；可将 `retry = { max_attempts = 10, backoff_ms = 200 }` 放在 `[flows.portal_login]` 顶层 |
| `webvpn = true` | `[transport.webvpn]`（`engine = "wrdvpn_aes_128_cfb"`、`host`、`key`、`iv`、`zero_pad`、`login_steps`） | 可选 `save_session_cookie = "{{vars.vpn_cookie}}"`；`transport = "auto"` 的请求会在 WebVPN 模式下自动重写 URL |
| `online_devices = true` | `[endpoints.online_list]` | 在 `dashboard` 刷新时自动拉取；`output_map` 字段：`session_id`, `login_time`, `ip`, `mac`, `use_time_sec`, `down_flow_kb`, `up_flow_kb`, `host_name`, `terminal_type` |
| `kick_offline = true` | `[endpoints.kick_offline]` | `{{input.session_id}}` |
| （可选）登录历史 | `[endpoints.login_history]` | 无独立能力开关，配置后自动拉取；`output_map` 字段：`login_time_ms`, `logout_time_ms`, `ip`, `mac`, `duration_min`, `flow_mb`, `cost_money`, `host_name`, `terminal_type` |
| `yearly_bill = true` | `[endpoints.yearly_bill]` | `{{input.year}}`；支持 `summary`（`used_money`, `used_flow_mb`, `used_time_min`）与 `row_fields`（`start_time_ms`, `end_time_ms`, `user_type`, `base_money`, `used_money`, `used_time_min`, `used_flow_mb`） |
| `online_logs = true` | `[endpoints.online_logs]` | `{{input.start_date}}`、`{{input.end_date}}`；支持 `summary` 与 `row_fields`（详见 `providers/ustb.toml`） |
| `mac_management = true` | `[flows.fetch_macs]`、`[endpoints.unbind_mac]` | `fetch_macs` 若提取 `vars.csrf_token`，引擎会自动缓存供 `rename_mac` / `unbind_mac` 使用；`unbind_mac` 传入 `{{input.mac}}` |
| `mac_rename = true` | `[endpoints.rename_mac]` | `{{input.mac}}`、`{{input.alias}}` |
| `ammeter = true` | `[utilities.ammeter]` | `{{input.ammeter_number}}`；`extract` 必须提取 `var = "remain_kwh"` |
| `speed_test = true` | `[[utilities.speed_test]]` | 至少配置一项后，`summary()` 会自动将 `speed_test` 置为 `true` |
| `ip_geo = true` | `[utilities.ip_location]` | 配置后 `summary()` 自动置为 `true`；`{{input.ip}}` |
| （可选）公网 IP 探测 | `[utilities.ip_probe]` | 推荐使用有序数组 `ipv4_urls = [...]` / `ipv6_urls = [...]` |
| `webvpn_translator = true` | 依赖 `[transport.webvpn]` | 控制「工具」页 WebVPN 网址双向转换器显隐 |

> **说明**：若你的高校接口返回的是二维数组（例如 `[1700000000000, "10.0.0.1", ...]`），在 `output_map` 中设置 `row_type = "tuple_array"`，并用 `"$[0]"`、"`$[1]`" 按下标取值。

### 4.3 引擎当前支持的原语速查（以源码为准）

- **HTTP 管线行为**：默认 `User-Agent: CampNetLens/2.0`，默认超时 `8000ms`；**禁用系统代理（`no_proxy`）**以确保校内直连不受代理影响；支持 `GET` / `POST` / `PUT`，参数支持 `query`、`form`（URL-encoded）及原始 `body`。
- **重试策略**：`retry = { max_attempts = N, backoff_ms = M }` **位于 `[flows.<name>]` 顶层**（而非单个 step 内）。
- **步骤条件 `when`**：支持 `!` 取反、`is_ipv6(vars.x)`、`lhs == rhs`、`lhs != rhs` 以及非空判断（如 `vars.csrf_token`）。
- **模板函数白名单 `{{ ... }}`**：
  - 上下文变量：`{{service.base_url}}`、`{{account}}`、`{{password}}`、`{{input.*}}`、`{{vars.*}}`、`{{session.*}}`
  - 哈希与编码：`{{md5(x)}}`、`{{sha256(x)}}`、`{{base64(x)}}`、`{{url_encode(x)}}`
  - 工具函数：`{{random_f64()}}`、`{{timestamp_ms()}}`、`{{url_query(url, "key")}}`、`{{replace(src, "from", "to")}}`
- **提取器 `extract`（`from` 类型）**：`literal`、`cookie`（支持 `name`、`first_pair`）、`header`、`html_attr`（CSS `selector` + `attr`）、`regex`（`pattern` + `group`）、`json_path`（`path`）、`url_query`（`source` + `nth_value` 或 `param`）。
- **断言 `assert`**：`status_in`、`body_contains`、`body_not_contains`、`body_not_equals`，配合 `error_code` 与 `message` 返回标准错误码（如 `INVALID_CREDENTIALS`、`SESSION_EXPIRED`、`ALREADY_ONLINE`、`NOT_ON_CAMPUS`、`NO_DATA`、`NETWORK_ERROR`、`PARSE_ERROR`）。

> **Schema 提示**：当前 `crates/camp-net-core/src/provider.rs` 是校验的唯一权威来源（例如支持 `ipv4_urls` / `ipv6_urls`、`on_timeout_error`、`save_session_cookie_auto` 等），而 `providers/schema.json` 仅作编辑器辅助参考，部分新增字段可能略滞后于 Rust 结构体定义。

---

## 5. 验证与跑通流程

建议按以下 3 个层次逐级验证：

### 5.1 第一步：App 内热导入实测（最快，无需编译环境）

1. 打开 CampNetLens，进入 **设置 → 校园网配置（Providers）→ 导入高校配置**。
2. 点击 **选择文件** 导入 `<school_id>.toml`，或直接粘贴文本，点击 **校验并导入**。
3. 在「当前启用高校」下拉框中切换至新高校，回到 **概览** 页逐项实测已启用的能力：
   - 校内直连：Wi-Fi Portal 认证（若启用）、自助服务登录、余额/流量/套餐显示
   - 校外网络：WebVPN 隧道登录与数据刷新（若启用）
   - 「用量」页：年度账单、上下线流水、无数据区间提示、电费查询（若启用）
   - 「设备」页：MAC 列表加载、别名修改、解绑（**注意谨慎测试解绑**）
   - 「工具」页：校内测速站跳转、WebVPN 双向转换

### 5.2 第二步：Rust 静态校验与离线 Mock 测试（提交 PR 必做）

如果希望将高校配置提交为仓库内置高校，请使用 `tokio::net::TcpListener` 编写离线 Mock 测试（参考 `crates/camp-net-engine/src/lib.rs` 中的 `spawn_mock_server`），**测试中不要请求真实学校服务器**，也不引入额外第三方网络 mock 依赖。

至少覆盖：
- `ProviderConfig::from_toml_str` 解析与校验通过；
- 核心登录与查询流程（直连 / WebVPN / Portal 分支）在脱敏 Mock 响应下能正确提取字段并归一化为标准 DTO；
- 错误分支断言（密码错误返回 `INVALID_CREDENTIALS`、无数据返回 `NO_DATA`、已在线返回 `ALREADY_ONLINE` 等）；
- 若启用 WebVPN，验证 `encrypt_url` / `decrypt_url` 往返一致。

随后在仓库根目录执行完整检查：

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

> 若同时修改了前端 UI 或资源文件，还需执行 `nsh check`、`nsh build` 和 `nsh test`。

### 5.3 常见问题排查

| 现象 / 错误码 | 常见原因与排查建议 |
| :--- | :--- |
| `INVALID_CONFIG` | 检查 `meta.id` 字符集、`schema_version = 1`、URL 是否带 `http://` 或 `https://`，以及 `[capabilities]` 设为 `true` 的项是否漏写了对应区块（如 `mac_management` 缺 `[flows.fetch_macs]`）。 |
| `SESSION_EXPIRED` 或提取不到字段 | 检查登录响应 `Set-Cookie` 提取规则（多 Cookie 时是否需要去掉 `first_pair` 或指定 `name`）；检查 `html_attr` / `regex` 是否与实际页面一致；在正则中用单引号 `'...'` 包裹 TOML 字符串可避免反斜杠双重转义。 |
| `NOT_ON_CAMPUS` | 确认设备已连入校园网；检查 `race_urls` 或 `service.base_url` 在校园网内是否可直连访问（引擎默认绕过系统代理）。 |
| `ALREADY_ONLINE` | 探测地址未返回 `302`（可能已在线，或该校 Portal 正常未登录时返回的是 `200` JS 重定向页——后者需改用 `regex` 提取跳转地址）。 |
| `NO_DATA` | 检查 `online_logs` / `yearly_bill` 的日期参数格式及空响应断言；检查 `ammeter` 是否提取了 `var = "remain_kwh"`。 |
| WebVPN 登录失败或跳转异常 | 核对 `[transport.webvpn]` 的 `key`、`iv`、`zero_pad`（长度不得超过 16 字节）；确认 `login_steps` 均设为 `transport = "direct"`，且正确配置了 `save_session_cookie`。 |

---

## 6. 提交 Pull Request（PR）内置新高校

当你已在实机跑通且脱敏测试通过后，欢迎提交 PR 让更多校友开箱即用！

### 6.1 需要改动的文件清单

1. **新增配置文件**：`providers/<school_id>.toml`（必填）。
2. **注册为内置高校**：在 `crates/camp-net-engine/src/adapter.rs` 中参考 `BUILTIN_USTB_TOML`，通过 `include_str!` 引入新 TOML 并在 `ProviderRegistry::builtin_only()` 中注册。
3. **补充离线单元测试**：在 `crates/camp-net-engine/src/lib.rs`（或新建 `tests/` 文件）添加解析校验与 Mock 流程测试。
4. **（按需）检查其他文档**：如果为支持该校新增了通用能力原语或 `ProviderAdapter` 实现，同步更新 `providers/schema.json`、`doc/provider-spec.md` 与本指南。

### 6.2 隐私与安全红线

- **严禁提交**任何真实学号、密码、Cookie、CSRF Token、姓名、宿舍电表号、真实 MAC 或个人抓包日志文件。
- **严禁修改** Rust 核心逻辑以绕过 `ProviderConfig` 校验或塞入学校专属硬编码。
- 在 PR 说明中明确标注哪些能力已在真实校园网验证、哪些能力受限于环境未测（如校外 WebVPN、Windows/iOS/Android 端）。

### 6.3 PR 提交清单与说明模板

提交前逐项核对：

- [ ] `providers/<school_id>.toml` 已脱敏，且不包含任何个人账号或令牌
- [ ] `[capabilities]` 如实标注已实现与未实现功能
- [ ] `portal_login`（若有）不依赖读取本机硬件 MAC
- [ ] `cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`cargo test` 全部通过
- [ ] 若改动了 TSX 或 UI 资源，已通过 `nsh check`、`nsh build`、`nsh test`

PR 描述建议包含：

```markdown
## 新增高校：<学校全称> (<SHORT_NAME>)

- **Provider ID**: `<school_id>`
- **后台类型**: Dr.COM / ePortal / WRDVPN / 其他（简述）
- **已启用能力**: `portal_login`, `self_service`, `webvpn`, ...
- **未启用能力与原因**: 例如 `ammeter`（该校无公开 HTTP 电费接口）
- **验证情况**:
  - [x] `cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test`
  - [x] 校内直连实测（填写测试系统：macOS / Windows / iOS / Android）
  - [ ] 校外 WebVPN 实测（未测请说明原因）
```

> 若你的学校无法直接用纯 TOML 适配，或需要协助排查抓包，欢迎先到 [GitHub Issues](https://github.com/CakeAL/camp-net-lens/issues) 提交需求并附上**脱敏后**的后台类型与接口特征，维护者与社区会一起评估是否扩展引擎原语或 `ProviderAdapter`。
