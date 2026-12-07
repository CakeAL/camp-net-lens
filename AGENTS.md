# AGENTS.md — `camp-net-lens` 开发与架构规范

> 本文件是面向人类工程师与 AI Coding Agents 的项目级强约束规则。编写任何代码前，必须先查阅对应架构文档与设计规范。

## 1. 核心文档索引

- 总体架构与四端适配：[doc/architecture.md](doc/architecture.md)
- 声明式校园网请求配置规范：[doc/provider-spec.md](doc/provider-spec.md)
- 多平台 UI 方案与设计系统：[doc/ui-proposals.md](doc/ui-proposals.md)
- 动效清单与视觉验收记录：`DESIGN.md`（每个页面编码前必须先在此写入 Motion Inventory）

---

## 2. 技术栈与分层边界（不可逾越）

本项目采用 **NSH (Native Shell) Mixed Mode**（TSX UI + Rust 原生核心），同时面向 **macOS、Windows、iOS、Android**。

```text
App.tsx ─▶ src/pages/ ─▶ src/components/ ─▶ src/ui/ ─▶ nsh/base ─▶ nsh
                │
                └─▶ src/store/ ─▶ camp-net-native (ext/camp-net-native)
                                        └─▶ crates/camp-net-{core,engine,sync}
```

### 硬性依赖规则
1. **核心 Rust Crates 零 UI 耦合**：`crates/camp-net-core`、`crates/camp-net-engine`、`crates/camp-net-sync` **严禁**引入任何 `nsh-*` 或 `tauri*` 依赖，必须能在纯 `cargo test` 下离线运行并测试通过。
2. **薄桥接层**：`ext/camp-net-native` 只负责 `#[native_module("camp-net-native")]` 导出、类型转换（`JsObject` / `PropEnum`）与异步任务派发，不写业务逻辑。
3. **禁止绕过 `src/ui/`**：`src/pages/` 与 `src/components/` **严禁**直接导入 `nsh/base` 的交互控件（`Button`, `Select`, `Tabs`, `Menu`, `Dialog`, `AlertDialog`, `Sheet`, `Popover`, `Toast`, `Input`, `Switch` 等），必须全部使用 `src/ui/` 中封装好的样式组件。若缺少某种样式，先在 `src/ui/` 增加变体，禁止在页面中覆写控件颜色或圆角。

---

## 3. 声明式请求配置铁律（防硬编码）

1. **禁止在 Rust 代码中硬编码任何高校信息**：不得在 `.rs` 文件中出现任何学校域名（如 `ustb.edu.cn`）、IP（如 `202.204.48.66`）、WebVPN 密文 URL、HTML 提取正则、表单字段名或测速站点列表。所有高校差异必须进入 `providers/<school>.toml`。
2. **输出必须归一化**：`camp-net-engine` 对上层暴露标准领域模型（`DashboardSummary`, `OnlineDevice`, `YearlyBill`, `OnlineLogPage`, `BoundMac` 等），严禁将学校原始 HTML 或未映射的二维字符串数组直接透传给 TSX。
3. **能力开关驱动 UI**：页面入口与功能卡片必须读取当前 `ProviderSummary.capabilities`，对未启用的能力（如某高校无 `ammeter` 或 `webvpn`）进行干净隐藏或禁用说明。

---

## 4. NSH 前端 (TSX) 强制规范

1. **组件只执行一次（Solid 模型）**：
   - 组件函数体只在挂载时运行一次；**严禁解构 `props`**。
   - 所有动态值必须在 JSX 绑定或闭包中调用信号/属性读取（例如 `{count()}`、`() => props.value`）。
   - 切勿直接把 Rust class 的普通属性放进 JSX 期望它自动刷新；必须通过 `onStateChange`（返回 `Stop`）同步到 TSX `signal`。
2. **状态单一所有权**：
   - 会话态、配置持久化、账号凭据、电费历史文件由 Rust 独占拥有；TSX 仅保留信号镜像与页面局部表单草稿/弹窗开关态，禁止两端同时修改同一份数据。
3. **绝对禁止裸颜色与假图标**：
   - 严禁在 TSX 中写任何 hex（`#fff`）、`rgb()`/`rgba()`、`hsl()` 或 Tailwind 色板类（如 `bg-blue-500`、`text-zinc-400`）。所有颜色与圆角必须来自 `nsh.json` `"theme"` 语义 Token（如 `bg-background`、`bg-card`、`text-primary`、`text-muted-foreground`、`rounded-(--radius)`）。
   - 图标统一经由 `src/ui/Icon` 使用 **Lucide SVG**；严禁使用文本字符（`▾ › ✕ ☰ ✓`）或 Emoji 充当 UI 图标。
4. **必须使用语义化控件，严禁手搓**：
   - 下拉选择用 `Select`（不用 `Popover` 拼装）；菜单嵌套用 `Menu` + `Submenu`（不用手风琴展开）；危险确认用 `AlertDialog`；打开外部网页才用 `role="link"` + `openUrl`，应用内跳转和命令一律用 `Button` 或 `NavStack`。
   - 需要同步决策的属性必须是预设 Prop（`popOnBack`, `closeOnEscape`, `disabled`），禁止用返回 boolean 的回调。
5. **长列表必须虚拟化**：
   - 连接流水（`OnlineLogPage`）、近期记录、账单明细、电费历史必须使用 `<List>`，并在数据层用稳定唯一 `id` 管理行状态；**严禁在 `<List>` 行渲染函数内部创建 `signal`**。
6. **四端平台适配**：
   - 桌面端（`platform.desktop`）：使用隐藏系统标题栏的自绘主题标题栏（`titleBar` + `windowDrag`），支持全局 `keymap` 快捷键、右键 `ContextMenu`、悬停 `hover:` 与完整 `focus-visible:` 键盘焦点环。
   - 移动端（`ios` / `android`）：遵守 `44×44pt` / `48×48dp` 最小触控热区，使用 `NavPage` 系统头部、底部 `Sheet`、Android `BackHandler` 与 `env(safe-area-inset-*)` / `env(keyboard-inset-height)`。
7. **无 DOM / 无 Node 幻觉**：
   - TSX 运行在 QuickJS / NSH 原生引擎上，无 `window`、`document`、`localStorage` 或第三方 npm DOM 图表库；一切可用 API 以 `.nsh/types/*.d.ts` 为准，禁止凭 React / React Native 经验猜测 Prop 名称。
8. **先写 Motion Inventory 再写页面代码**：
   - 在编写任何页面前，先在 `DESIGN.md` 记录该页所有状态变化的动效工具与 Motion Token，并确保全部实现支持 `reduceMotion()` / `motion-reduce:`。

---

## 5. Rust 后端强制规范

1. **文档注释驱动 TS 类型生成**：`ext/camp-net-native` 中所有 `#[component]`、`#[module]`、`#[class]` 及公开方法/字段/事件必须有 `///` 文档注释（`impl` 块上禁止写 `///`，Rust 内部说明放在 `# Rust` 标题下）。
2. **前向兼容结构体**：所有带公开字段的 `#[derive(JsObject)]` 或公开配置结构体必须标注 `#[non_exhaustive]` 并实现 `Default`。
3. **禁止阻塞引擎线程**：所有网络 I/O、文件读写、密码学哈希与多路探测均须为 `async fn` 或显式派发至后台任务，严禁在同步导出函数中做阻塞操作或调用 `signal()` / `theme()`。
4. **平台条件编译与优雅降级**：`if-addrs` / `mac_address` 等桌面专属 crate 必须用 `#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]` 隔离，并在 iOS / Android 返回结构化的 `PlatformUnsupported` 结果，确保四端均能无条件编译通过。

---

## 6. 标准验证闭环

每次提交或完成任务前，按顺序执行以下检查并将 `warn` 视同错误处理：

```sh
# 1. Rust 核心与桥接层检查
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test

# 2. NSH Mixed 静态检查、打包与无头测试
nsh check
nsh build
nsh test

# 3. 多端真机/模拟器可视与交互验证
nsh run --target macos
nsh run --target windows
nsh run --target ios
nsh run --target android
```

UI 变更交付时，必须在浅色与深色模式下逐项核对 `nsh-design-guides` 的 **Motion Inventory**、**Accessibility Checklist**（含纯键盘走查与屏幕阅读器语义）以及 **Finishing Checklist**，并如实报告哪些平台已实际验证、哪些受当前运行环境限制未验证。
