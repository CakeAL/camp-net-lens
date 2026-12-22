# CampNetLens

基于 `ustb-wifi-tools` 底层 Rust 架构、使用 **NSH (Native Shell)** 重构的跨平台校园网助手。

支持 **Windows · macOS · Linux · iOS · Android** 五端原生运行与自适应界面，通过声明式配置将校园网认证、流量查询、WebVPN 等逻辑与代码解耦——不仅完整服务北科大（USTB）用户，也能灵活扩展至其他使用类似校园网后台的高校。

---

## 界面预览

### 总览仪表盘（桌面端 / 移动端）
![CampNetLens 总览仪表盘](./assets/screenshots/overview.jpg)

### 流量账单与电费（桌面端 / 移动端）
![CampNetLens 流量账单与电费](./assets/screenshots/analytics.jpg)

---

## 核心功能

- **概览与一键认证**
  - 一键登录校园网 Wi-Fi（支持多地址竞速探测、IPv6 / IPv4 分支与自动重试）
  - 校内直连 / 校外 WebVPN 隧道自动切换，支持多账号快速切换
  - 套餐信息、账户余额、到期时间、剩余/已用流量与双栈用量一览
  - 在线设备管理与一键踢下线，近期登录记录查询
- **用量与电费统计**
  - 年度/月度扣费账单汇总与图表对比
  - 每日及自定义时间段上下线流量流水
  - 月度热力日历与多维度流量趋势
  - 宿舍电费余量查询与每日增量统计（随高校配置自动启用或隐藏）
- **设备与 MAC 管理**
  - 查看已绑定设备 MAC 列表、修改终端别名、一键解绑
  - 桌面端自动识别并高亮本机 MAC；移动端优雅降级为手动标记
- **实用网络工具**
  - 校内外测速站点快捷入口（支持内置 WebView 或系统浏览器打开）
  - 公网 IPv4 / IPv6 双栈出口探测与一键复制
  - IP 归属地查询
  - WebVPN 链接双向转换（内网地址 ↔ 校外 WebVPN 链接）
- **跨端体验与数据同步**
  - 桌面端系统托盘面板（可自选展示流量、余额、设备、电量，可选快捷认证 Wi-Fi）
  - Android 桌面小部件（`2×2` 紧凑卡片与自由缩放，定时刷新剩余流量，详见 [Android 小部件说明](./doc/widgets.md)）
  - 支持 **OneDrive** 云端备份同步与导入旧版 `ustb-wifi-tools` 的 `config.json`
  - 浅色 / 深色模式与系统强调色自适应；桌面端默认每天自动检查 1 次更新

---

## 多平台支持

CampNetLens 根据设备形态自动切换桌面与移动布局，提供原生控件与交互体验：

| 平台 | 界面与导航 | 特色与注意事项 |
| :--- | :--- | :--- |
| **macOS** | 侧边栏导航、主题标题栏与毛玻璃效果、快捷键 | 支持托盘面板、本机 MAC 自动匹配、应用内更新 |
| **Windows** | 侧边栏导航、主题标题栏与窗口材质、快捷键 | 支持托盘面板、本机 MAC 自动匹配、应用内更新 |
| **Linux** | 侧边栏导航、主题标题栏与 GTK 4 原生控件、快捷键 | 支持本机 MAC 自动匹配、应用内更新；需 GTK 4.14+ |
| **iOS** | 底部 Tab 导航、原生返回手势与底部抽屉 | 适配安全区与触控热区；受系统限制不读取本机硬件 MAC |
| **Android** | 悬浮玻璃底栏、系统返回键与底部抽屉 | 提供 `2×2` 剩余流量桌面小部件；Android 10+ 默认使用随机 MAC，认证不依赖本机 MAC |

---

## 快速上手

1. **下载安装**：前往 [GitHub Releases](https://github.com/CakeAL/camp-net-lens/releases) 获取对应平台的安装包。
2. **选择学校与登录**：首次打开默认内置 **北京科技大学（USTB）** 配置。在「概览」输入学号/校园网密码即可使用；校外网络可切换为 **WebVPN** 模式访问自助服务。
3. **从旧版 `ustb-wifi-tools` 迁移**：在「设置 → 校园网配置（Providers）→ 导入旧版 `config.json`」中一键迁移已保存的多账号、电表号与外观偏好。
4. **隐私与数据安全**：你的账号凭据、设置与电费历史仅保存在本机应用目录，或你主动授权连接的个人 **OneDrive** 账户中，不会上传至第三方服务器。
   - **提示**：若在 Android 上启用了桌面小部件，为支持后台刷新与快捷认证，应用会在私有目录（`0600` 权限）保存当前账号信息，请勿分享应用私有数据目录。

---

## 我是其他学校的学生，如何适配我的学校？

如果你的学校也使用类似校园网后台（如 **城市热点 Dr.COM / ePortal + Self 自助服务**、**WRDVPN 校园 WebVPN**，或其它基于常规 HTTP 表单 / Cookie 的认证系统），**无需修改代码、无需重新编译**，只需准备一份高校配置文件（`providers/<school_id>.toml`），即可在「设置 → 校园网配置（Providers）→ 导入高校配置」中热导入使用。

你可以直接使用 AI Agent 协助整理抓包、编写配置并完成验证，跑通后也欢迎提交 PR 纳入官方内置列表！

👉 **完整教程入口：[其他高校适配与 PR 指南（doc/school-adaptation.md）](./doc/school-adaptation.md)**

配套参考：
- 内置示例配置：[providers/ustb.toml](./providers/ustb.toml)
- 声明式配置原语说明：[doc/provider-spec.md](./doc/provider-spec.md)

---

## 常见问题

- **提示「可能没连上校园网」怎么办？**
  请确认设备已连接校园网 Wi-Fi 且未开启干扰内网直连的代理/VPN。若身处校外，查询余额与账单请切换至 WebVPN 模式。
- **为什么 iOS / Android 上无法自动识别本机 MAC？**
  iOS 与 Android 系统禁止普通应用读取硬件真实 MAC（Android 10+ 默认按 SSID 随机化 MAC）。这**不影响** Wi-Fi 认证，仅需在「设备」页按需手动辨认/管理已绑设备。
- **切换学校后某些功能不见了？**
  这是正常现象。CampNetLens 会根据当前高校配置声明的能力开关自动隐藏该校不支持的功能（例如未配置电费接口时隐藏电费统计）。
- **如何反馈问题或许愿新功能？**
  欢迎前往 [GitHub Issues](https://github.com/CakeAL/camp-net-lens/issues) 反馈，提交时请务必隐藏真实学号、密码、Cookie 等个人隐私信息。

---

## 开发者与文档索引

如果你希望从源码构建或参与开发：

- **技术架构与规范**：[doc/architecture.md](./doc/architecture.md) · [AGENTS.md](./AGENTS.md) · [DESIGN.md](./DESIGN.md)
- **配置规范与 UI 方案**：[doc/provider-spec.md](./doc/provider-spec.md) · [doc/ui-proposals.md](./doc/ui-proposals.md) · [doc/widgets.md](./doc/widgets.md)
- **常用校验命令**：

```sh
# Rust 核心与引擎离线测试
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test

# NSH 前端检查、构建与测试
nsh check
nsh build
nsh test
```

> Android 构建包含桌面小部件时，请先执行 `scripts/android-widget.sh`（详见 [doc/widgets.md](./doc/widgets.md)）。

---

## 开源许可

本项目遵循 **GPL-3.0-or-later**（GNU General Public License v3.0）协议，详见 [LICENSE](./LICENSE)。

Copyright © 2025-2026 CakeAL
