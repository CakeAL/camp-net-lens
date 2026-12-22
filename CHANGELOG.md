# Changelog

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 规范，版本号遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [2.0.1] - 2026-12-22

### 修复
- **关闭主窗口隐藏 Dock / 任务栏并释放内存**：桌面端启用托盘时改用 `Application.setQuitMode("explicit")` 并直接卸载主窗口 `<Window id="main">`，释放前端视图树内存并移除 Windows 任务栏占位按钮；macOS 通过主线程 `dispatch_async_f` 调用 `setActivationPolicy:` 隐藏/恢复 Dock 图标（右上角菜单栏与 Windows 右下角系统托盘图标保持常驻）。
- **托盘与后台会话过期自动重登**：`refreshDashboard()` 遇到 `SessionExpired` / `InvalidCredentials` / `ParseError` 时同步清除失效登录态，托盘刷新失败后自动使用已保存账号重新登录，并在直连失败且允许时自动回退 WebVPN 隧道。
- **Android 小部件后台刷新稳定性**：将刷新超时从 `20s` 放宽到 `45s`，复用“校内探测 → 直连失败自动回退 WebVPN”管道；修复已有旧数据时隐藏失败提示的问题，避免 `changed()` 误重置周期任务计时器，并在瞬时失败时向系统请求退避重试。

### 变更
- Release 工作流新增 `Swatinem/rust-cache@v2` 编译缓存，并在发布页「下载指南」表格中直接提供各平台安装包直链。

## [2.0.0] - 2026-12-21

### 新增
- **跨平台原生重构**：基于 `ustb-wifi-tools` Rust 核心与 **NSH (Native Shell) 0.10.1** 重构，支持 Windows、macOS、iOS 与 Android 四端原生运行与自适应布局。
- **声明式多高校配置**：支持通过 TOML 配置（`providers/*.toml`）扩展高校域名、认证步骤、WebVPN 参数与能力开关，默认内置北京科技大学（USTB）。
- **核心校园网能力**：一键认证校园网 Wi-Fi（支持可选关闭）、校内直连 / 校外 WebVPN 隧道自动识别、多账号快速切换、套餐余额/双栈流量概览、在线设备踢下线与近期登录记录。
- **用量与电费统计**：年度/月度账单汇总、上下线流水、热力日历、今日 IPv4/IPv6 用量拆分与宿舍电费余量/增量统计。
- **设备管理与工具箱**：已绑定 MAC 列表管理与改名解绑（桌面端自动匹配本机 MAC）、测速站点快捷入口、双栈公网 IP 探测、IP 归属地查询与 WebVPN 链接双向转换。
- **系统托盘与数据同步**：桌面端可配置系统托盘面板、每日自动检查 1 次更新、OneDrive 云端备份同步、旧版 `ustb-wifi-tools` `config.json` 一键迁移。
- **Android 桌面小部件**：支持 `2×2` 紧凑尺寸与横向/纵向自由缩放，浅色/深色主题自适应，显示剩余流量、百分比胶囊、圆角进度条与总量/更新时间，点击卡片直接打开应用。
- **Android 13+ 悬浮玻璃底栏**：采用 NSH 内置 `glassEffect: "clear interactive"`（低版本回退 `backdropFilter: blur(16px)`），支持底部安全区自适应滚动留白。
- **开源许可与文档**：新增 `README.md`、高校适配指南并采用 GPL-3.0-or-later 许可。

### 修复
- **Android HTTPS Panic**：修复主应用启动时未初始化 `rustls-platform-verifier` 导致的 `"Expect rustls-platform-verifier to be initialized"` 崩溃（与小部件共用 `OnceLock` 幂等初始化守卫）。
- **手机端窄屏排版溢出**：修复概览页 Hero 卡片中“退出”按钮在窄屏（约 369dp）下超出右边界的问题，并将手机端登录卡片、KPI 卡片、双线流量明细、在线终端行与快捷入口调整为紧凑自适应布局。
- **Android 玻璃底栏发灰发闷**：将 `glassEffect` 由混入 52.5% 白色的 `regular interactive` 切换为通透折射的 `clear interactive` 并移除多余半透明遮罩层。
- **Android 小部件交互与尺寸**：默认尺寸从 `2×3` 收紧至 `2×2`，移除认证按钮并启用 `horizontal|vertical` 缩放。

### 变更
- 升级至 NSH `0.10.1` 与最新 Rust 依赖；移除早期 iOS/macOS 小部件实验代码，保留轻量的 Android 桌面余量小部件。
- 新增无测试步骤的多平台 GitHub Actions Release 工作流（`.github/workflows/release.yml`）。
