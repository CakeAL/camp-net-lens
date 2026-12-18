# CampNetLens 架构重构方案（`ustb-wifi-tools` -> NSH 跨平台架构）

> 本文档定义 `camp-net-lens` 的总体技术架构、分层边界、Bridge 契约、多端（macOS / Windows / iOS / Android）适配矩阵及分阶段实施路线图。  
> 配套文档：[声明式请求配置规范](./provider-spec.md) · [多平台 UI 页面方案与 Figma 蓝图](./ui-proposals.md) · [开发规范 AGENTS.md](../AGENTS.md)

---

## 1. 重构背景与目标

原项目 `ustb-wifi-tools` 基于 **Tauri 2 + Vue 3 + Naive UI** 构建，已具备校园网认证、自助服务查询、流量账单、MAC 管理、电费统计、测速工具、WebVPN 链接转换与 OneDrive 同步等完整功能，但存在以下结构性瓶颈：

1. **前后端强耦合于 Tauri**：Rust 侧大量调用 `tauri::AppHandle`、`WebviewWindow` 与 `tauri_plugin_*`，无法在不依赖 Tauri 运行时的情况下独立编译、单元测试或迁移到其他端。
2. **网络请求与页面解析硬编码**：`src-tauri/src/requests.rs` 与 `utils/webvpn.rs` 将 USTB 域名、WebVPN 密文 URL、正则、HTML 选择器及表单参数直接写死在 Rust 函数中，新增其他高校或调整校园网接口必须改代码重新发版。
3. **前端跨平台一致性不足**：Vue 3 + Naive UI 面向 Web/桌面端设计，直接适配 iOS / Android 时在触控热区、原生导航栈、安全区、软件盘避让和系统浮层交互上难以做到四端原生体验。

**重构核心目标：**

- **统一技术栈**：采用 **NSH (Native Shell) Mixed Mode**（TSX UI + Rust 原生引擎扩展），一套代码原生运行于 **macOS、Windows、iOS、Android**。
- **核心抽离与配置化**：保持后端全部使用 **Rust**，剥离 Tauri 依赖，将校园网请求流、WebVPN 隧道重写、电费查询、测速站等全部抽离至声明式配置引擎（`providers/*.toml`）。
- **100% 功能继承**：完整保留 `ustb-wifi-tools` 的全部 10 个页面核心能力，并重构为更符合桌面与移动双端习惯的 5 大域信息架构。

---

## 2. 技术选型：为什么选择 NSH Mixed Mode

NSH 提供三种开发模式：`TSX`、`TSX with Rust (Mixed)`、`Rust`。结合本项目特性对比如下：

| 维度 | 纯 TSX | **TSX + Rust (Mixed Mode · 推荐)** | 纯 Rust UI |
| :--- | :--- | :--- | :--- |
| **网络/加密/解析能力** | 受限于 JS 运行时与沙箱 | **原生 `reqwest`、`scraper`、`aes`、`cfb-mode`、`md5`、`tokio` 全量复用** | 同左 |
| **开发迭代速度** | ~120ms TSX 热更新 | **UI 层 TSX ~120ms 热更新**；Rust 核心修改自动重编重启 | 全量 Rust 重编译 |
| **动态下发与热修复** | 支持 `nsh publish` 签名包 | **支持 TSX 页面与配置规则独立热更**（Rust 宿主内置引擎不变） | 不支持 |
| **多端原生渲染** | 原生控件（AppKit/WinUI/UIKit/Android View） | **四端完全原生控件渲染** | 同左 |
| **可测试性** | `nsh test` | **`cargo test`（纯核心离线测试）+ `nsh test`（无头 UI 测试）** | `cargo test` |

**结论：** 本项目需要复用/重构大量 Rust 加密（AES-128-CFB、MD5、SHA256）、HTML 解析（`scraper`）、多线程并发探测（`login_ustb_wifi` 并发探测与 10 次重试）和本地磁盘/账本管理，同时又希望 UI 迭代迅速并支持桌面与移动端差异化界面，因此 **NSH Mixed Mode** 是最优架构选择。

---

## 3. 总体目录结构设计

```text
camp-net-lens/
├── nsh.json                      # NSH 清单：name, id, theme 语义 tokens, capabilities, updater, ext 依赖
├── Cargo.toml                    # Cargo Workspace（统一管理 crates/* 与 ext/camp-net-native）
├── App.tsx                       # NSH 应用入口：mount()、根 Window / NavStack、主题与全局快捷键
├── DESIGN.md                     # 视觉标准、Motion Inventory 与验收记录（编码前先写）
├── AGENTS.md                     # AI 与工程师开发铁律
├── doc/
│   ├── architecture.md           # 本文档：总体架构与技术决策
│   ├── provider-spec.md          # 声明式校园网请求配置规范与 ustb.toml 全量参考
│   └── ui-proposals.md           # 三套多平台 NSH 页面方案与 Figma 设计蓝图
├── providers/                    # 声明式高校校园网配置目录
│   ├── schema.json               # JSON Schema（用于编辑器校验与文档生成）
│   └── ustb.toml                 # 北京科技大学完整配置（从原 requests.rs + webvpn.rs 抽离）
├── crates/                       # 纯 Rust 业务核心（零 UI / 零 NSH / 零 Tauri 依赖）
│   ├── camp-net-core/            # 领域模型 DTO、统一错误码、Provider 配置 Schema、Storage trait
│   ├── camp-net-engine/          # 声明式 HTTP 管线执行器、模板求值、WebVPN 重写器、ProviderAdapter trait
│   └── camp-net-sync/            # 电费每日增量账本 (ElectricLedger) & OneDrive PKCE 同步客户端
├── ext/
│   └── camp-net-native/          # NSH 原生桥接 Crate：#[native_module("camp-net-native")]
│       ├── Cargo.toml
│       └── src/
│           ├── lib.rs            # 注册 CampusSession / ProviderStore / NetTools / SyncTools
│           ├── session.rs        # #[class] CampusSession（生命周期、登录态、异步查询、事件订阅）
│           ├── providers.rs      # #[module] ProviderStore（加载/校验/切换高校配置）
│           ├── tools.rs          # #[module] NetTools（本机 MAC、公网 IP、IP 归属地、WebVPN 转换）
│           └── sync.rs           # #[module] SyncTools（OneDrive OAuth URL/回调、电费账本、旧配置导入）
└── src/
    ├── theme/                    # 运动时长/缓动 Token、图表语义色映射
    ├── ui/                       # 基于 nsh/base 封装的应用级样式组件库（唯一允许直接导入 nsh/base 的层）
    │   ├── Icon.tsx              # 统一 Lucide SVG 图标组件
    │   ├── Button.tsx
    │   ├── Input.tsx
    │   ├── Select.tsx
    │   ├── Switch.tsx
    │   ├── Tabs.tsx
    │   ├── Menu.tsx
    │   ├── Dialog.tsx
    │   ├── AlertDialog.tsx
    │   ├── Sheet.tsx
    │   ├── Popover.tsx
    │   ├── Toast.tsx
    │   ├── Surface.tsx
    │   ├── Badge.tsx
    │   ├── DataTable.tsx
    │   ├── ListItem.tsx
    │   └── Chart.tsx             # 折线图 / 柱状图 / 月度热力日历（基于 Canvas/GPUView 或原生视图）
    ├── store/                    # 前端状态镜像（私有信号 + 导出只读访问器与动作方法）
    │   ├── sessionStore.ts       # 账号、登录状态、Dashboard 镜像、Provider 切换
    │   ├── analyticsStore.ts     # 月度/年度账单、日流水、电费账本缓存
    │   ├── toolsStore.ts         # 公网 IP、IP 归属地、WebVPN 转换草稿
    │   └── settingsStore.ts      # 本地偏好、外观（背景图/模糊/透明度）、同步状态
    ├── components/               # 跨页面复用业务组件（如 AccountSwitcher, FlowRing, MacRow, GuideSheet）
    └── pages/                    # 5 大核心业务域页面
        ├── OverviewPage.tsx      # 概览：快速连接/切换账号、流量仪表盘、在线设备踢下线、近期记录
        ├── AnalyticsPage.tsx     # 用量：年度扣费账单、每日在线详情、月度热力日历、宿舍电费统计
        ├── DevicesPage.tsx       # 设备：MAC 列表、别名编辑、本机匹配高亮、一键解绑、固定 MAC 教程
        ├── ToolsPage.tsx         # 工具：校内外测速、公网 IP/归属地查询、WebVPN 双向转换、快捷入口
        ├── SettingsPage.tsx      # 设置：高校配置管理、OneDrive 同步、外观和本地配置目录
        └── GalleryPage.tsx       # 开发态 UI 组件画廊（展示 src/ui/ 全量变体与 Light/Dark 状态）
```

---

## 4. 分层依赖与状态所有权边界

### 4.1 单向依赖原则

```text
App.tsx (壳层)
  └──▶ src/pages/ (页面组合与导航)
         ├──▶ src/components/ (领域复用组件) ──▶ src/ui/ ──▶ nsh/base ──▶ nsh
         └──▶ src/store/ (前端镜像与命令调度)
                └──▶ camp-net-native (ext/camp-net-native)
                       ├──▶ crates/camp-net-engine
                       ├──▶ crates/camp-net-sync
                       └──▶ crates/camp-net-core
```

**强约束：**
- `crates/*` 与 `ext/camp-net-native` **绝不**反向依赖 TSX 或 UI 布局概念。
- `src/pages/` 与 `src/components/` **绝不**直接导入 `nsh/base` 控件或编写原始色值，必须通过 `src/ui/` 消费语义组件与 Theme Tokens。

### 4.2 状态单一所有权（Single Source of Truth）

严格遵循 NSH Mixed Mode 的状态边界：

| 状态类型 | 唯一所有者 | 另一端如何交互 |
| :--- | :--- | :--- |
| 会话 Cookie、当前 `UserType`（直连 / WebVPN）、认证令牌 | **Rust (`CampusSession`)** | TSX 通过 `onStateChange` (`Stop`) 监听并镜像到只读 `signal` |
| 高校配置文件列表与当前激活 `ProviderConfig` | **Rust (`ProviderStore`)** | TSX 读取 `ProviderMeta` 摘要与 `capabilities` 布尔标志位渲染 UI |
| 账号凭据列表、电表号、电费历史 JSON 账本、外观设置 | **Rust (`SyncTools` / 本地存储)** | TSX 调用异步方法读写，成功后更新前端镜像信号 |
| 页面表单草稿（输入中的学号/密码/电表号/IP）、弹窗 `open`、当前 Tab、筛选条件 | **TSX (`pages/` 或 `store/`)** | 提交时作为参数传给 Rust，不回写 Rust 状态 |

> **关键防错法则**：JSX 绝不直接读取 Rust class 的普通 getter 属性（NSH 响应式图无法追踪 Rust 内部变量），所有要在界面随状态更新的值必须通过监听器更新到 TSX 的 `signal`。

---

## 5. `camp-net-native` Bridge 契约设计

`ext/camp-net-native/src/lib.rs` 仅暴露四个高度内聚的入口，所有返回值使用 `#[derive(JsObject)]` 强类型结构体和 `#[derive(PropEnum)]` 字符串联合，避免原版 `ustb-wifi-tools` 中前后端靠大段裸 JSON 字符串传输导致的字段漂移问题。

### 5.1 导出拓扑

```rust
#[native_module("camp-net-native")]
fn native(registry: &mut Registry) {
    registry
        .class::<CampusSession>()
        .module::<ProviderStore>()
        .module::<NetTools>()
        .module::<SyncTools>();
}
```

### 5.2 核心接口定义

| 导出单元 | 核心方法（TSX 视角） | 运行模型 | 说明 |
| :--- | :--- | :--- | :--- |
| **`CampusSession`** (`#[class]`) | `new(providerId: string)` | 同步构造 | 创建独立会话实例（支持测试多实例隔离，无全局隐式状态） |
| | `onStateChange(cb): () => void` | 返回 `Stop` | 监听会话状态变化（`loggedOut` / `authenticating` / `authenticated` / `expired`） |
| | `loginSelfService(account, password, viaVpn): Promise<DashboardSummary>` | `async fn` | 登录校园网自助服务（支持直连与 WebVPN），返回结构化仪表盘数据 |
| | `logoutSelfService(): Promise<void>` | `async fn` | 清空会话态并通知监听器 |
| | `loginCampusWifi(account, password): Promise<void>` | `async fn` | 执行 Portal 登录（含多地址竞速探测、IPv6 判定、最多 10 次重试） |
| | `switchCampusWifi(targetAccount, targetPassword): Promise<void>` | `async fn` | 桌面端自动匹配本机 MAC 解绑当前账号后登录目标账号 |
| | `fetchDashboard(): Promise<DashboardSummary>` | `async fn` | 刷新账户余额、套餐、已用/剩余流量 |
| | `fetchOnlineDevices(): Promise<OnlineDevice[]>` | `async fn` | 获取当前在线设备列表 |
| | `kickOffline(sessionId: string): Promise<void>` | `async fn` | 强制下线指定会话 |
| | `fetchLoginHistory(): Promise<SessionRecord[]>` | `async fn` | 获取近期连接记录 |
| | `fetchYearlyBill(year: number): Promise<YearlyBill>` | `async fn` | 获取年度账单汇总及逐月明细 |
| | `fetchOnlineLogs(startEpochSec, endEpochSec): Promise<OnlineLogPage>` | `async fn` | 获取指定日期区间的详细上下线流水与汇总 |
| | `fetchBoundMacs(): Promise<BoundMacResult>` | `async fn` | 获取已绑定 MAC 列表及 CSRF Token（引擎内部托管 CSRF，无需泄露给 UI） |
| | `renameBoundMac(mac: string, alias: string): Promise<void>` | `async fn` | 修改绑定终端自定义别名 |
| | `unbindMac(mac: string): Promise<void>` | `async fn` | 解绑指定 MAC 地址 |
| **`ProviderStore`** (`#[module]`) | `listProviders(): Promise<ProviderSummary[]>` | `async fn` | 列出内置及用户导入的高校配置清单与 `capabilities` |
| | `importProviderToml(tomlContent: string): Promise<ProviderSummary>` | `async fn` | 解析、Schema 校验并持久化新高校配置 |
| | `exportProviderToml(providerId: string): Promise<string>` | `async fn` | 导出配置供分享 |
| **`NetTools`** (`#[module]`) | `getLocalMacAddresses(): LocalMacProbeResult` | 同步平台查询 | 桌面返回 `{ supported: true, interfaces: [...] }`；iOS/Android 返回 `{ supported: false, reason }` |
| | `probePublicIps(): Promise<PublicIpStatus>` | `async fn` | 并发探测公网 IPv4 / IPv6 地址 |
| | `queryIpLocation(ip: string): Promise<IpLocationInfo>` | `async fn` | 校验 IP 格式并调用配置中的归属地接口 |
| | `translateWebVpnUrl(providerId, rawUrl): string` | 同步纯计算 | 原始 URL -> WebVPN URL |
| | `restoreWebVpnUrl(providerId, vpnUrl): string` | 同步纯计算 | WebVPN URL -> 原始 URL |
| **`SyncTools`** (`#[module]`) | `loadSettings(): Promise<AppSettings>` | `async fn` | 加载本地设置及安全存储中的已保存账号摘要 |
| | `saveSettings(patch: AppSettingsPatch): Promise<AppSettings>` | `async fn` | 更新并持久化设置（含导入旧版 `ustb-wifi-tools` 配置） |
| | `queryAndRecordAmmeter(providerId, ammeterNo): Promise<ElectricLedgerResult>` | `async fn` | 查询宿舍当前电量并按日期增量写入 `<ammeterNo>.json` 账本 |
| | `buildOneDriveAuthUrl(): OneDriveAuthSession` | 同步生成 | 生成 PKCE `code_verifier` / `code_challenge` 与授权 URL |
| | `exchangeAndSyncOneDrive(code, verifier, direction): Promise<SyncOutcome>` | `async fn` | 用授权码换取 Token 并执行配置文件上传或下载覆盖 |

### 5.3 统一错误码契约

所有 Rust 异步失败均返回结构化错误（包含机器可读 `code` 与中文可读 `message`），TSX 据此展示对应恢复引导：

- `INVALID_CREDENTIALS`：学号或密码错误（或需验证码）
- `NOT_ON_CAMPUS`：未连接到校园网且未开启 WebVPN 模式
- `ALREADY_ONLINE`：Portal 探测非 302 重定向，可能已经处于在线状态
- `SESSION_EXPIRED`：Cookie/Ticket 过期，需重新登录后台
- `NO_DATA`：所选日期区间无使用数据
- `MAC_NOT_MATCHED`：一键切换时无法精确匹配当前设备 MAC
- `PLATFORM_UNSUPPORTED`：当前系统不允许该硬件探测（如移动端本机 MAC 读取）
- `INVALID_CONFIG`：高校 TOML/JSON 配置文件校验失败（附带字段路径）
- `NETWORK_ERROR`：超时、DNS 或 TLS 连接失败

---

## 6. 四端（macOS / Windows / iOS / Android）能力适配矩阵

| 能力模块 | macOS (`macos`) | Windows (`windows`) | iOS (`ios`) | Android (`android`) |
| :--- | :--- | :--- | :--- | :--- |
| **窗口与标题栏** | 隐藏系统标题栏，自绘主题标题栏，左侧通过 `titleBar()` 为红绿灯留空；`transparent` + `sidebar` 毛玻璃 | 隐藏系统标题栏，自绘主题标题栏，右侧通过 `titleBar()` 为控制按钮留空；仅用 `backdrop: "window"`（Mica），**不设 `transparent`**，以保留 DWM 窗口阴影、圆角与原生最小化/最大化/关闭按钮 | 系统原生 `NavPage` 导航栏 + `statusBar` 自适应 | 系统原生 `NavPage` 顶部栏 + Material 状态栏适配 |
| **主导航形态** | 可折叠左侧边栏（64pt / 216pt）+ 快捷键 `⌘1~⌘5`、`⌘R` | 可折叠左侧边栏 + 快捷键 `Ctrl+1~5`、`F5` | 底部 5-Tab 导航栏 + 边缘右滑返回 `NavStack` | 底部 5-Tab 导航栏 + 系统返回键 / 预测性返回 `BackHandler` |
| **浮层与弹窗** | 锚定 Triggers 的 `Menu` / `Popover`、居中 `Dialog` / `AlertDialog` | 同 macOS | 底部 `Sheet`、系统原生 `AlertDialog` / Action Sheet | 底部 `Sheet`、Material `AlertDialog` |
| **触控与指针密度** | 紧凑桌面密度（按钮 28–32pt、行高 32pt）、`hover:` 态、Tooltip | 同 macOS | 最小触控目标 `44×44pt`、无悬停依赖、适配 `safe-area-inset-*` | 最小触控目标 `48×48dp`、`android={{ ripple }}`、键盘避让 |
| **本机 MAC 获取** | `if-addrs` + `mac_address` 正常读取（如 `en0`） | `if-addrs` + `mac_address` 正常读取（如 `WLAN`） | 系统沙箱禁止获取真实 MAC -> 优雅降级为手动选定“标记为本机” | Android 6+ `WifiInfo` 返回占位值，Android 10+ 默认按 SSID 随机化 MAC -> 同左优雅降级 |
| **一键切换账号** | 全自动（比对本机 MAC 解绑后重登） | 全自动（比对本机 MAC 解绑后重登） | 支持“手动指定本机已绑 MAC”后一键解绑并重登 | 同 iOS |
| **测速与 OAuth WebView** | NSH 内置 `WebView` 子页/窗口或外部浏览器 | 同 macOS | NSH `WebView` 模态页 + `onNavigation` 拦截微软回调 | 同 iOS |
| **应用更新** | `nsh/updater` 检查、下载、安装并重启 | `nsh/updater` 检查、下载、安装并重启 | `nsh/updater` 检查后 `openUrl` 跳转下载/TestFlight/商店 | `nsh/updater` 检查后 `openUrl` 跳转 GitHub Release APK |
| **自定义背景壁纸** | `picker` 选图 + 透明度/模糊调节（可选增强） | 同 macOS | 从系统相册选图（适配安全区遮罩） | 同 iOS |
| **本地凭据存储** | Keychain（推荐）+ 兼容读取旧 `config.json` | Windows Credential Manager + 兼容配置 | iOS Keychain | Android Keystore / Encrypted Storage |

> **Capabilities 沙箱声明 (`nsh.json`)**：必须显式声明 `network.hosts`（含当前配置的高校域名、`4.ipw.cn`、`6.ipw.cn`、`api.mir6.com`、`login.microsoftonline.com`、`graph.microsoft.com` 等；若支持用户自定义导入新高校配置，则按需申请更宽的 `network` 权限并在 UI 中明确提示）、`webview`、`clipboard`、`picker`、`statusBar`、`openUrl`。

### 6.1 Android 的 MAC 地址与 Portal 认证

- **不能把“读取本机 MAC”当作 Android Portal 认证的前置条件。** Android 6.0 起，`WifiInfo.getMacAddress()` 对普通应用返回 `02:00:00:00:00:00`；Android 10 起系统默认按 Wi-Fi 网络生成随机 MAC（每个 SSID 不同，可选固定随机 MAC），出厂 MAC 只对持有 `LOCAL_MAC_ADDRESS` 等特权权限的系统应用可见。当前 `NetTools.probeLocalMacs()` 在 iOS/Android 返回结构化的 `supported: false`，设备页只把它用于“匹配本机已绑 MAC”的参考提示，不参与任何登录流程。
- **USTB Portal 流不依赖客户端上报真实 MAC。** `providers/ustb.toml` 的 `wlan_user_mac` 沿用全 0 占位值，认证以重定向参数中的 `wlanuserip` 关联当前设备；即使设备使用按 SSID 随机化的 MAC，也可以完成认证。因此安卓主窗口、菜单栏与桌面小部件都直接复用同一条 `portal_login` 流程，不在认证前探测本机 MAC。
- **验证方式。** 在 Android API 37 模拟器上实测：`ip addr show wlan0` 展示的是本地管理位（`02:` 开头）的随机地址；`shell` 与 `run-as` 读取 `/sys/class/net/wlan0/address` 都被拒绝。`camp-net-widget` 的回归测试断言 Portal 提交请求只带 `wlan_user_mac=000000000000` 与 `wlan_user_ip`，不出现对 `probeLocalMacs` 的依赖。

---

## 7. 原版 `ustb-wifi-tools` 功能 100% 映射对照表

原版 10 个页面合并为 5 个一级模块，所有功能均完整保留并优化交互路径：

| 原版页面 / 功能 | 新归属模块 | 改进点 |
| :--- | :--- | :--- |
| `Login.vue`：校园网后台登录（直连 / WebVPN 切换） | **概览 (`OverviewPage`)** | 首屏即达；多账号下拉直接选定，清晰状态徽章区分“校内直连 / WebVPN 隧道” |
| `Login.vue`：一键登录校园网（10 次重试解决 Radius 超时） | **概览 (`OverviewPage`)** | 作为核心主操作按钮；展示实时探测步骤与失败原因（未连校园网 / 密码错 / 已在线） |
| `Login.vue`：一键切换校园网账号 | **概览 (`OverviewPage`)** | 打开 `Dialog`（桌面）/ `Sheet`（移动）选择目标账号并展示对比卡片与一键切换进度 |
| `UserInfo.vue`：套餐信息、余额、到期时间、IPv4/IPv6 流量环形图、计费说明 | **概览 (`OverviewPage`)** | 采用大数字排版 + SVG 进度环/条，Tooltip 展示精确 MB 数值 |
| `UserInfo.vue`：当前在线设备列表 + 强制下线 | **概览 / 设备** | 支持一键踢下线，确认动作使用非阻塞反馈或二次确认 |
| `UserInfo.vue`：近期上线/下线记录 | **概览 / 用量** | 虚拟化 `<List>` 展示，移动端自动折叠次要列至详情抽屉 |
| `MonthPay.vue`：年度扣费账单 + 柱状/折线图表 + 表格 | **用量 (`AnalyticsPage` - 年度子 Tab)** | 统一切换“流量(GB)/花费(元)/时长(h)”，年份选择器原生适配双端 |
| `UserOnlineLog.vue`：每日/区间在线流水 + 汇总表 | **用量 (`AnalyticsPage` - 流水子 Tab)** | 单日/范围切换使用 `Switch` + `DatePicker`，大列表采用虚拟化渲染 |
| `MonthlyUserLog.vue`：9 维度月度热力日历 + 月度折线图 | **用量 (`AnalyticsPage` - 月历子 Tab)** | 保留全部 9 个数据维度；桌面悬停 Popover，移动端点击弹出日详情 Sheet |
| `ElectricBill.vue` & `OtherTools.vue`：电表号绑定、每日电量增量曲线与表格 | **用量 (`AnalyticsPage` - 电费子 Tab)** | 合入“用量”域下，自动记录每日电量并计算日均耗电；支持在“设置/工具”快速修改电表号 |
| `UnbindMacs.vue`：MAC 列表、别名编辑、本机 MAC 高亮、一键解绑、固定 MAC 图文教程 | **设备 (`DevicesPage`)** | 行内别名编辑保留失焦保存与乐观状态提示；教程改为内置 `Sheet`/`Dialog` 分平台指南 |
| `SpeedTest.vue`：6 个测速站点 + 公网 IPv4/IPv6 探测与复制 + IP 归属地查询 | **工具 (`ToolsPage`)** | 卡片内直接发起测速（内置 WebView 或外部打开）、一键复制 IP、输入框防抖/回车查询归属地 |
| `OtherTools.vue`：WebVPN 链接双向转换 | **工具 (`ToolsPage`)** | 支持自动识别输入方向或双栏实时双向转换 + 一键复制 |
| `Login.vue`：OneDrive 云端同步、壁纸与不透明度、打开配置目录 | **设置 (`SettingsPage`)** | 桌面壁纸存放在本机配置目录，系统毛玻璃与壁纸独立 |
| `About.vue` & `Login.vue`：更改密码、使用指南、Radius 排查、省流 Tips、关于与版本更新 | **关于与帮助 (`AboutPage`)** | 启动时及运行期间按距上次检查满七天执行自动检查，手动检查与发布记录使用当前仓库 |

---

## 8. 分阶段实施路线图

| 阶段 | 核心交付物 | 验收标准 |
| :--- | :--- | :--- |
| **Phase 0 · 基建与设计定稿** | 确认三套 UI 方案之一；产出 `DESIGN.md`（含全页 Motion Inventory）；完成 `nsh init --template mixed` 与 Cargo Workspace 骨架 | `nsh check` 与 `cargo check` 通过；`nsh.json` 语义 Theme Tokens 就位 |
| **Phase 1 · Rust 核心与声明式引擎** | 实现 `camp-net-core`、`camp-net-engine`、`camp-net-sync` 与完整 `providers/ustb.toml`；实现 `ext/camp-net-native` 桥接 | 使用 mock HTTP 服务覆盖所有 USTB 流程与 WebVPN 加解密单元测试，`cargo test` 全绿 |
| **Phase 2 · NSH `src/ui/` 组件库** | 封装全套基于 `nsh/base` 的样式组件与 Lucide `Icon`、`Chart`、热力日历；建立 `GalleryPage` | 在 Light / Dark 下于桌面与移动端尺寸检查所有控件状态与焦点环 |
| **Phase 3 · 业务页面与动效联调** | 实现 `Overview`、`Analytics`、`Devices`、`Tools`、`Settings` 五大页面与 `store/` | 所有 `nsh test` 无头交互测试通过；逐条核对 `DESIGN.md` Motion Inventory |
| **Phase 4 · 四端验证与发布** | 在 macOS、Windows、iOS Simulator/真机、Android 模拟器/真机上完整回归核心流程与打包 | 完成 Design Guides 的 Accessibility Checklist 与 Finishing Checklist 并记录各端验证结果 |
