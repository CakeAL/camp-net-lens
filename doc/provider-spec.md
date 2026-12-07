# 声明式校园网请求配置规范（`providers/*.toml`）

> 本文档定义如何将原 `ustb-wifi-tools` 中硬编码的校园网网络请求（`src-tauri/src/requests.rs`）和 WebVPN 转换逻辑（`src-tauri/src/utils/webvpn.rs`）完全抽离为可扩展的声明式配置文件，使 `camp-net-lens` 既能 100% 还原北科大全部功能，又能通过新增配置文件快速支持其他高校。

---

## 1. 抽离原则与双层扩展架构

原项目的 `requests.rs` 存在 **10 余处硬编码耦合**：
1. 直连与 WebVPN 两种模式下，几乎每个函数都重复写死 `https://zifuwu.ustb.edu.cn/...` 和 `https://elib.ustb.edu.cn/https/77726476...` 两套 URL。
2. 登录前必须先 GET 获取 `JSESSIONID` + `checkcode`、等待 10ms 请求 `randomCode?t=...` 激活 Cookie、再提交 `md5(password)`。
3. Portal 登录需并发竞速探测 IPv6 / IPv4 / 域名、处理 302 重定向参数、并执行最多 10 次重试。
4. 接口返回格式各异（HTML 内嵌 `window.user` JSON、HTML 内嵌 `ajaxCsrfToken`、标准 JSON、二维数组行数据等）。

为了彻底解耦并支持未来任意扩展，采用 **双层扩展架构**：

1. **第一层（覆盖 ~95% 高校）—— 声明式配置文件 + `ConfigDrivenAdapter` 引擎**：
   - 使用 **TOML** 作为首选编写格式（可读性强、支持注释、适合多行正则），同时完全 1:1 兼容 **JSON**（便于应用内动态导入导出和 `providers/schema.json` 校验）。
   - 引擎内建多步 HTTP 管线、安全模板求值、Cookie Jar（含显式 `Cookie` 头注入）、HTML/Regex/JSON 提取器、条件分支与重试机制、WebVPN 动态 URL 重写器。
2. **第二层（覆盖极少数特殊认证高校）—— Rust `ProviderAdapter` Trait**：
   - 若某高校需要非对称加密（如自定义 RSA 公钥分段加密、国密 SM2/SM4）或极复杂交互验证码，可实现 `camp_net_engine::ProviderAdapter` trait 并仅覆写对应接口，其余步骤仍委托给 `ConfigDrivenAdapter`。

---

## 2. 配置文件结构总览

一个完整的高校配置由以下 6 大区块组成：

| 区块 | 作用 |
| :--- | :--- |
| `[meta]` | 高校标识 ID、名称、域名、Schema 版本、维护者信息 |
| `[capabilities]` | 能力开关矩阵，决定前端 UI 动态展示或隐藏哪些功能卡片与 Tab |
| `[transport.webvpn]` | WebVPN 加密算法与登录流程；配置后所有 `transport = "auto"` 的接口自动支持校外隧道访问，**无需再手写两份 URL** |
| `[flows.*]` | 多步骤有状态的业务流（后台登录、Portal 认证、注销） |
| `[endpoints.*]` | 自助服务接口定义（仪表盘、在线列表、踢下线、账单、流水、MAC 列表/改名/解绑）及统一输出字段映射 `output_map` |
| `[utilities]` / `[links]` / `[guides]` | 宿舍电费接口、测速站点列表、公网 IP 探测、IP 归属地、外部常用链接与校园排查指南文案 |

---

## 3. 声明式原语与安全沙箱规范

为了保证第三方分享的配置文件安全可控（不在客户端执行任意脚本），引擎仅开放有限、确定性的原语：

### 3.1 管线步骤原语（`steps`）

每个步骤支持以下字段：

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | `string` | 步骤唯一标识 |
| `when` | `string?` | 简单条件表达式（如 `is_ipv6(vars.probe_param)` 或 `vars.csrf == ""`） |
| `method` | `"GET" \| "POST" \| "PUT"` | HTTP 方法 |
| `url` | `string?` | 目标 URL，支持 `{{...}}` 模板插值 |
| `race_urls` | `string[]?` | 并发竞速探测多个 URL（如先 IPv6、IPv4 再域名），取首个响应返回 |
| `transport` | `"direct" \| "webvpn" \| "auto"` | `auto` 表示校内直连、校外自动经由 `[transport.webvpn]` 加密重写 |
| `no_redirect` | `bool?` | 是否禁用自动重定向（Portal 检测必须为 `true` 以便读取 `302 Location`） |
| `timeout_ms` | `u64?` | 单次请求超时（默认 8000ms，Portal 探测可设 500ms） |
| `delay_before_ms` | `u64?` | 请求前延迟（如还原 `randomCode` 前后的 10ms 间隔） |
| `retry` | `{ max_attempts, backoff_ms }?` | 失败自动重试策略（如 Portal 认证 10 次 / 200ms 间隔） |
| `headers` | `map<string, string>?` | 请求头（如 `Referer`, `Origin`, `Cookie`） |
| `query` / `form` / `body` | `map \| string?` | 查询参数、表单（`application/x-www-form-urlencoded`）或原始请求体 |
| `extract` | `ExtractRule[]?` | 从响应状态/Header/Body 提取变量存入上下文 `vars.*` |
| `assert` | `AssertRule[]?` | 响应校验规则，失败时立即终止并映射为标准 `ErrorCode` |

### 3.2 提取器类型 (`extract`)

| `from` | 参数 | 示例说明 |
| :--- | :--- | :--- |
| `"cookie"` | `name` / `first_pair` | 从 `Set-Cookie` 响应头提取 Cookie 字符串或指定键值 |
| `"header"` | `name` | 读取 `Location` 等响应头 |
| `"html_attr"` | `selector`, `attr` | 基于 `scraper` CSS 选择器提取属性值（如 `input[name="checkcode"]` 的 `value`） |
| `"regex"` | `pattern`, `group` | 正则提取（支持单行/多行匹配，提取 `window.user` 或 `ajaxCsrfToken`） |
| `"json_path"` | `path` | 从 JSON 响应按点路径取值（如 `ServiceKey`） |
| `"url_query"` | `source`, `param`, `nth_segment` | 从重定向 URL 解析 Query 参数或片段 |

### 3.3 模板函数白名单 (`{{ ... }}`)

- 变量引用：`{{account}}`、`{{password}}`、`{{vars.check_code}}`、`{{session.cookie}}`、`{{session.csrf_token}}`、`{{input.year}}`
- 密码与编码：`{{md5(password)}}`、`{{sha256(x)}}`、`{{base64(x)}}`、`{{url_encode(x)}}`
- 工具函数：`{{random_f64()}}`、`{{timestamp_ms()}}`、`{{is_ipv6(x)}}`、`{{replace(x, "%2E", ".")}}`

### 3.4 统一输出映射 (`output_map`)

不同高校的后端返回字段名称迥异。通过 `output_map` 将原始 JSON / 二维数组归一化为 `camp-net-core` 的标准 DTO，使前端页面与图表代码**完全校园无关**：

- **对象字段映射**：如 `left_money = "$.leftMoney"`
- **二维数组行映射**（兼容 Dr.COM / 自助服务常见表格接口）：通过索引映射，如 `mac = "$[1]"`、`device_type = "$[2]"`、`alias = "$[6]"`。

---

## 4. 完整参考配置：`providers/ustb.toml`

以下配置 100% 等价覆盖 `ustb-wifi-tools` 的全部后端请求逻辑，并消除了所有重复的 WebVPN URL：

```toml
[meta]
id = "ustb"
name = "北京科技大学"
short_name = "USTB"
campus_domain = "ustb.edu.cn"
schema_version = 1
maintainers = ["CakeAL"]
tags = ["drcom", "self-service", "wrdvpn"]

[capabilities]
portal_login = true
self_service = true
webvpn = true
online_devices = true
kick_offline = true
mac_management = true
mac_rename = true
yearly_bill = true
online_logs = true
ammeter = true
speed_test = true
webvpn_translator = true

# ==========================================
# WebVPN 隧道配置（替代原 utils/webvpn.rs 与重复 URL）
# ==========================================
[transport.webvpn]
engine = "wrdvpn_aes_128_cfb"
host = "https://elib.ustb.edu.cn"
key = "wrdvpnisthebest!"
iv = "wrdvpnisthebest!"
zero_pad = true

[[transport.webvpn.login_steps]]
id = "fetch_vpn_login_page"
method = "GET"
url = "https://elib.ustb.edu.cn/login"
extract = [
  { var = "vpn_cookie", from = "cookie", first_pair = true, required = true, error_code = "NETWORK_ERROR" },
  { var = "captcha_id", from = "regex", pattern = 'name="captcha_id" value="([^"]*)"', group = 1, required = true }
]

[[transport.webvpn.login_steps]]
id = "submit_vpn_login"
method = "POST"
url = "https://elib.ustb.edu.cn/do-login"
headers = { Cookie = "{{vars.vpn_cookie}}", Referer = "https://elib.ustb.edu.cn/login", "Referrer-Policy" = "strict-origin-when-cross-origin" }
form = { auth_type = "local", username = "{{account}}", sms_code = "", password = "{{password}}", captcha = "", needCaptcha = "false", captcha_id = "{{vars.captcha_id}}" }
assert = [
  { body_not_contains = "用户名或密码错误", error_code = "INVALID_CREDENTIALS", message = "WebVPN 用户名或密码错误" }
]
# 成功后将 vpn_cookie 存入会话态，后续所有 transport = "auto" 的 WebVPN 请求自动携带该 Cookie
save_session_cookie = "{{vars.vpn_cookie}}"

# ==========================================
# 校园网自助服务后台登录与基础端点
# ==========================================
[service]
base_url = "https://zifuwu.ustb.edu.cn"

[[flows.self_service_login.steps]]
id = "get_login_page"
method = "GET"
url = "{{service.base_url}}/Self/login/"
transport = "auto"
extract = [
  { var = "self_cookie", from = "cookie", required = true, error_code = "NETWORK_ERROR" },
  { var = "check_code", from = "html_attr", selector = 'input[name="checkcode"]', attr = "value", required = true, error_code = "INVALID_CREDENTIALS" }
]

[[flows.self_service_login.steps]]
id = "activate_random_code"
method = "GET"
url = "{{service.base_url}}/Self/login/randomCode"
transport = "auto"
delay_before_ms = 10
query = { t = "{{random_f64()}}" }
headers = { Cookie = "{{vars.self_cookie}}", Accept = "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8" }

[[flows.self_service_login.steps]]
id = "verify_login"
method = "POST"
url = "{{service.base_url}}/Self/login/verify"
transport = "auto"
delay_before_ms = 10
headers = { Cookie = "{{vars.self_cookie}}", Origin = "https://zifuwu.ustb.edu.cn", Referer = "{{service.base_url}}/Self/login/", "Upgrade-Insecure-Requests" = "1", "Referrer-Policy" = "strict-origin-when-cross-origin" }
form = { account = "{{account}}", password = "{{md5(password)}}", code = "", checkcode = "{{vars.check_code}}" }
assert = [
  { body_not_contains = "账号或密码出现错误！", error_code = "INVALID_CREDENTIALS", message = "账号或密码出现错误！" },
  { body_not_contains = "登录密码不正确", error_code = "INVALID_CREDENTIALS", message = "登录密码不正确！" }
]
extract = [
  { var = "dashboard_json", from = "regex", pattern = 'window\.user = user \|\| \{\};\s*\}\)\((\{.*\})\);', group = 1 }
]

# 当处于 WebVPN 模式时，保留外层 vpn_cookie；直连模式保存 self_cookie
save_session_cookie_auto = true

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

[endpoints.online_list]
method = "GET"
url = "{{service.base_url}}/Self/dashboard/getOnlineList"
transport = "auto"
[endpoints.online_list.output_map]
root = "$"
fields = { session_id = "$.sessionId", login_time = "$.loginTime", ip = "$.ip", mac = "$.mac", use_time_sec = "$.useTime", down_flow_kb = "$.downFlow", up_flow_kb = "$.upFlow", host_name = "$.hostName", terminal_type = "$.terminalType" }

[endpoints.kick_offline]
method = "GET"
url = "{{service.base_url}}/Self/dashboard/tooffline"
transport = "auto"
query = { sessionid = "{{input.session_id}}" }

[endpoints.login_history]
method = "GET"
url = "{{service.base_url}}/Self/dashboard/getLoginHistory"
transport = "auto"
[endpoints.login_history.output_map]
root = "$"
row_type = "tuple_array"
fields = { login_time_ms = "$[0]", logout_time_ms = "$[1]", ip = "$[2]", mac = "$[3]", duration_min = "$[4]", flow_mb = "$[5]", cost_money = "$[7]", host_name = "$[8]", terminal_type = "$[9]" }

[endpoints.yearly_bill]
method = "GET"
url = "{{service.base_url}}/Self/bill/getMonthPay"
transport = "auto"
query = { pageSize = "12", sortName = "0", year = "{{input.year}}", sortOrder = "ASC" }
[endpoints.yearly_bill.output_map]
summary = { used_money = "$.summary.USEDMONEY", used_flow_mb = "$.summary.USEFLOW", used_time_min = "$.summary.USETIME" }
rows_root = "$.rows"
row_type = "tuple_array"
row_fields = { start_time_ms = "$[0]", end_time_ms = "$[1]", base_money = "$[3]", used_money = "$[4]", used_time_min = "$[5]", used_flow_mb = "$[6]" }

[endpoints.online_logs]
method = "GET"
url = "{{service.base_url}}/Self/bill/getUserOnlineLog"
transport = "auto"
query = { pageSize = "100000", sortName = "loginTime", sortOrder = "DESC", startTime = "{{input.start_date}}", endTime = "{{input.end_date}}" }
assert = [
  { body_not_equals = "NO DATA", error_code = "NO_DATA", message = "目前暂时没有该数据" }
]
[endpoints.online_logs.output_map]
summary = { count = "$.summary.COU", cost_money = "$.summary.COSTMONEY", time_min = "$.summary.TIME", total_flow_mb = "$.summary.FLOW", ipv4_down_mb = "$.summary.INTERNETDOWNFLOW", ipv4_up_mb = "$.summary.INTERNETUPFLOW", ipv6_down_mb = "$.summary.CHINANETDOWNFLOW", ipv6_up_mb = "$.summary.CHINANETUPFLOW" }
rows_root = "$.rows"
row_fields = { login_time_ms = "$.loginTime", logout_time_ms = "$.logoutTime", duration_min = "$.time", total_flow_mb = "$.flow", cost_money = "$.costMoney", ipv4_up_mb = "$.fldupflowIPV4", ipv4_down_mb = "$.flddownflowIPV4", ipv6_up_mb = "$.fldupflowIPV6", ipv6_down_mb = "$.flddownflowIPV6", ipv4_addr = "$.userIp", ipv6_addr = "$.flduserip1" }

[flows.fetch_macs]
[[flows.fetch_macs.steps]]
id = "get_csrf_page"
method = "GET"
url = "{{service.base_url}}/Self/service/myMac"
transport = "auto"
extract = [
  { var = "csrf_token", from = "regex", pattern = "ajaxCsrfToken: '(.*?)'", group = 1, required = true, error_code = "SESSION_EXPIRED" }
]

[[flows.fetch_macs.steps]]
id = "get_mac_list"
method = "GET"
url = "{{service.base_url}}/Self/service/getMacList"
transport = "auto"
[flows.fetch_macs.output_map]
rows_root = "$.rows"
row_type = "tuple_array"
row_fields = { is_online = "$[0]", mac = "$[1]", device_type = "$[2]", last_login = "$[3]", last_ip = "$[4]", is_dumb = "$[5]", alias = "$[6]" }

[endpoints.rename_mac]
method = "POST"
url = "{{service.base_url}}/Self/service/updateTerminalName"
transport = "auto"
form = { macAddress = "{{input.mac}}", terminalName = "{{input.alias}}", ajaxCsrfToken = "{{vars.csrf_token}}" }

[endpoints.unbind_mac]
method = "GET"
url = "{{service.base_url}}/Self/service/unbindmac"
transport = "auto"
query = { mac = "{{input.mac}}", ajaxCsrfToken = "{{vars.csrf_token}}" }

# ==========================================
# Portal 校园网 Wi-Fi 认证流（含竞速、IPv6 分支、10 次重试）
# ==========================================
[flows.portal_login]
retry = { max_attempts = 10, backoff_ms = 200 }

[[flows.portal_login.steps]]
id = "probe_portal_redirect"
method = "GET"
race_urls = [
  "http://[2001:da8:ad:3212::3]",
  "http://202.204.48.82:80",
  "http://login.ustb.edu.cn"
]
transport = "direct"
no_redirect = true
timeout_ms = 500
on_timeout_error = { code = "NOT_ON_CAMPUS", message = "可能没连上校园网，尝试重新连接 Wi-Fi" }
assert = [
  { status_in = [302], error_code = "ALREADY_ONLINE", message = "重定向失败，可能由于已登录校园网" }
]
extract = [
  { var = "redirect_location", from = "header", name = "Location", required = true },
  { var = "first_param", from = "url_query", source = "{{vars.redirect_location}}", nth_value = 0 }
]

[[flows.portal_login.steps]]
id = "resolve_v6_redirect"
when = "is_ipv6(vars.first_param)"
method = "GET"
url = "http://202.204.48.82/1.htm"
transport = "direct"
no_redirect = true
timeout_ms = 500
query = { mv6 = "{{vars.first_param}}", url = "" }
assert = [
  { status_in = [302], error_code = "ALREADY_ONLINE", message = "二次重定向失败，可能由于已登录" }
]
extract = [
  { var = "wlan_user_ipv6", value = "{{vars.first_param}}" },
  { var = "final_location", from = "header", name = "Location", required = true }
]

[[flows.portal_login.steps]]
id = "resolve_v4_fallback"
when = "!is_ipv6(vars.first_param)"
extract = [
  { var = "wlan_user_ipv6", value = "" },
  { var = "final_location", value = "{{vars.redirect_location}}" }
]

[[flows.portal_login.steps]]
id = "submit_eportal"
method = "GET"
url = "http://202.204.48.66:801/eportal/portal/login"
transport = "direct"
timeout_ms = 500
query = {
  callback = "dr1004",
  login_method = "1",
  user_account = "{{account}}",
  user_password = "{{password}}",
  wlan_user_ip = '{{url_query(vars.final_location, "wlanuserip")}}',
  wlan_user_ipv6 = "{{vars.wlan_user_ipv6}}",
  wlan_user_mac = "000000000000",
  wlan_ac_ip = '{{replace(url_query(vars.final_location, "nasip"), "%2E", ".")}}',
  wlan_ac_name = '{{url_query(vars.final_location, "wlanacname")}}',
  jsVersion = "4.1",
  terminal_type = "1",
  lang = "zh-cn",
  v = "2213"
}
assert = [
  { body_contains = "认证成功", error_code = "INVALID_CREDENTIALS", message = "认证失败，请检查学号与密码" }
]

# ==========================================
# 扩展工具、电费、测速站与学校文档链接
# ==========================================
[utilities.ammeter]
method = "POST"
url = "http://fspapp.ustb.edu.cn/app.GouDian/index.jsp?m=alipay&c=AliPay&a=getDbYe"
transport = "direct"
form = { DBNum = "{{input.ammeter_number}}" }
extract = [
  { var = "remain_kwh", from = "json_path", path = "$.ServiceKey", parse = "i32", required = true, error_code = "NO_DATA" }
]

[utilities.ip_probe]
ipv4_url = "https://4.ipw.cn/"
ipv6_url = "https://6.ipw.cn/"

[utilities.ip_location]
provider_name = "mir6"
provider_site = "https://api.mir6.com"
url = "https://api.mir6.com/api/ip_json"
query = { ip = "{{input.ip}}" }

[[utilities.speed_test]]
id = "ustb-intranet"
name = "北科内网"
url = "http://speed.ustb.edu.cn/"
network_type = "intranet"

[[utilities.speed_test]]
id = "ustc-v6"
name = "中科大 IPv6"
url = "https://test6.ustc.edu.cn/"
network_type = "ipv6"

[[utilities.speed_test]]
id = "neu-v6"
name = "东北大学 IPv6"
url = "https://speed.neu6.edu.cn/"
network_type = "ipv6"

[[utilities.speed_test]]
id = "nju-v6"
name = "南京大学 IPv6"
url = "https://test6.nju.edu.cn/"
network_type = "ipv6"

[[utilities.speed_test]]
id = "shu-v6"
name = "上海大学 IPv6"
url = "https://speedtest6.shu.edu.cn/"
network_type = "ipv6"

[[utilities.speed_test]]
id = "ujs-v6"
name = "江苏大学 IPv6"
url = "http://speed6.ujs.edu.cn/"
network_type = "ipv6"

[links]
change_password = "https://zifuwu.ustb.edu.cn/Self/setting/changePassword"
official_guide = "https://mp.weixin.qq.com/s/7HBNktUNzvEAPWowcV82Nw"
portal_login_page = "http://login.ustb.edu.cn/"
portal_logout_page = "http://202.204.48.66/"
v6_notice = "http://cipp.ustb.edu.cn/app.IAManage/index.jsp?m=iamanage&c=Notice&a=noticeInfo&id=22"

[guides]
billing_tip = "IPv6 上下行及 IPv4 上行均不计费，仅对超出套餐赠送额度的 IPv4 下行流量计费。"
mac_random_hint_video = "https://www.bilibili.com/video/av792486473/"
```

---

## 5. 如何扩展支持一所新高校（4 步接入流程）

1. **抓包整理接口**：记录新高校的 Portal 认证 URL/参数、自助服务系统接口（如城市热点 Dr.COM / 深澜 SRun / 锐捷 ePortal）及是否使用 WRDVPN。
2. **编写 `<school_id>.toml`**：
   - 填写 `[meta]` 与 `[capabilities]`（如果该校没有宿舍电费查询，直接设 `ammeter = false`，前端“电费统计”入口自动隐藏）。
   - 按照 `[flows.*]` 与 `[endpoints.*]` 填入请求步骤与 `output_map`。
3. **离线 Mock 测试**：在 `crates/camp-net-engine` 中使用 `wiremock` / `mockito` 注入抓包样本运行配置验证器，确认状态提取与 `output_map` 字段映射准确无误。
4. **导入启用**：将配置提交至 `providers/` 成为官方内置学校，或在 App「设置 -> 校园网配置 -> 导入配置…」中热加载本地 `.toml` / `.json` 文件即可立即生效。
