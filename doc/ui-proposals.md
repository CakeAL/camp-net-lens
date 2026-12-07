# 多平台 NSH 页面方案与 Figma 设计蓝图

> 本文档定义 `camp-net-lens` 的信息架构重组、NSH 设计规范约束，并提供 **三套风格鲜明、原生适配 macOS / Windows / iOS / Android 的 UI 方案**，供你在 Figma 中对比选择后直接进入组件库建设与编码阶段。

---

## 1. 信息架构重构（10 页 -> 5 大核心域）

原版 `ustb-wifi-tools` 将 10 个路由平铺在左侧导航栏，既不适合移动端底部 Tab Bar（通常上限为 5 个），也容易让高频操作（连网、看流量、切账号）被淹没。重构后收敛为 **5 大核心域**：

1. **概览 (`Overview`)**：校园网一键登录 / 切号、自助服务登录（直连 / WebVPN）、账号余额/套餐/到期日、IPv4/IPv6 流量环形进度、当前在线设备列表（支持强制踢下线）及近期记录预览。
2. **用量 (`Analytics`)**：顶部 Segmented Tabs 切换四大分析视图——**年度账单**（柱状/折线图 + 月度表）、**每日流水**（单日/日期区间切换 + 虚拟化明细表）、**月度日历**（9 维度热力日历 + 折线图）、**电费统计**（自动每日电量追踪曲线 + 表格 + 电表号管理）。
3. **设备 (`Devices`)**：本机网卡 MAC 检测与匹配高亮（桌面自动读取 / 移动手动标记“本机”）、已绑定 MAC 终端列表、失焦保存别名、单条/一键解绑（注销）、各系统关闭随机 MAC 图文指南 Sheet。
4. **工具 (`Tools`)**：内网/IPv6 测速站点启动器（含内嵌 WebView 测速与外部打开）、公网 IPv4/IPv6 探测与一键复制、IP 归属地查询、WebVPN 链接双向加密/解密转换器。
5. **设置 (`Settings`)**：高校配置文件管理（切换 / 导入 / 导出 `*.toml`）、多账号列表管理、OneDrive 云端同步、外观设置（浅色/深色/跟随系统、自定义壁纸与透明度/模糊度）、检查更新、Radius 超时/省流 Tips 与关于信息。

---

## 2. NSH 设计体系与多端硬性约束（三套方案共用）

无论最终选用哪套方案，编码与设计都必须遵守以下 NSH Design Guides 基线：

- **纯语义化 Token**：所有颜色、圆角、字号、间距、动效时长全部在 `nsh.json` `"theme"` 与 `src/theme/` 中定义为语义角色（如 `background`、`surface-card`、`primary`、`success`、`warning`、`destructive`、`border`），**严禁**在页面或组件中使用裸 hex 或 `bg-blue-500` 类。
- **自建 `src/ui/` 样式层**：先基于 `nsh/base` 实现全套标准控件（`Button`、`IconButton`、`Input`、`Select`、`Switch`、`Tabs`、`Menu`、`Dialog`、`AlertDialog`、`Sheet`、`Popover`、`Toast`、`DataTable`、`ListItem`、`Icon`），业务页面严禁直接拼装可点击 `View` 伪造按钮或下拉框。
- **统一 SVG 图标系统**：全部使用 **Lucide** SVG 图标经由 `<Icon />` 渲染，禁用文本符号（`▾`、`✕`）或 Emoji 作为界面图标。
- **双家族交互与尺寸规范**：
  - **桌面与 Web（macOS / Windows）**：隐藏系统标题栏，自绘融入侧边栏/内容区背景的主题标题栏（通过 `titleBar()` 为 macOS 左侧红绿灯 / Windows 右侧按钮保留原生安全区）；控件默认高度 `28–32pt`、行高 `32pt`；支持悬停微洗色（`120ms ease-out`）、完整键盘焦点环（`focus-visible:`）与全局快捷键。
  - **移动端（iOS / Android）**：采用系统原生 `NavPage` 顶部标题与返回手势/Android `BackHandler`；底部 5-Tab 导航栏；触控热区最低 `44×44pt`（iOS）/ `48×48dp`（Android）；选择器、菜单和图文说明全部转为底部 `Sheet` 与系统 `AlertDialog`；严格避让 `env(safe-area-inset-*)` 与软件盘 `env(keyboard-inset-height)`。

---

## 3. 三套可选多平台 UI 页面方案

### 方案 A：Native Quiet Bento（原生静谧卡片 · 推荐默认）

- **设计灵感**：Apple HIG + NSH Design Guides 典型范式——克制、清晰、高信噪比，用大字号统计与 1px 细线边框代替重阴影，视觉重心永远落在“连接状态”与“剩余流量”上。
- **典型适用人群**：追求长期耐看、接近 macOS / iOS 原生系统设置与网络工具质感的用户。

#### 语义化色彩 Token 建议（Light / Dark）

| Token 角色 | Light 值 | Dark 值 | 用途 |
| :--- | :--- | :--- | :--- |
| `background` | `#F6F7F9` | `#0E1116` | 主画布底色 |
| `sidebar` | `#EEF1F5` | `#131720` | 桌面左侧持久化导航底色 |
| `card` | `#FFFFFF` | `#161B22` | 内容卡片与列表容器表面 |
| `foreground` | `#111827` | `#F3F4F6` | 主标题与正文 |
| `muted-foreground` | `#6B7280` | `#9CA3AF` | 辅助标签、单位、时间 |
| `primary` | `#0F62FE` | `#4589FF` | 唯一主按钮、激活态选中、剩余流量主弧 |
| `primary-foreground` | `#FFFFFF` | `#FFFFFF` | 主按钮文字 |
| `success` | `#0E9F6E` | `#31C48D` | 已连通状态、流量充沛（>75%） |
| `warning` | `#D97706` | `#FBBF24` | 流量预警（25%–50%）、WebVPN 隧道提示 |
| `destructive` | `#DC2626` | `#F87171` | 踢下线、解绑、流量告急（<25%） |
| `border` | `#E5E7EB` | `#262C36` | 1px 细线分隔与卡片边界 |
| `radius` / `radius-lg` | `8pt` / `12pt` | `8pt` / `12pt` | 控件圆角 / Bento 卡片圆角（同心圆角：`12 - 4 = 8pt`） |

#### 双端布局结构

- **Desktop (1200×800)**：左侧 `216pt` 可折叠侧边栏（顶部带高校徽章切换器，底部为当前学号 + WebVPN 状态胶囊），右侧主区域顶部集成主题标题栏（含页面标题 + 快速刷新/连接按钮）。`概览` 页采用 12 列非对称 Bento 栅格：左上 7 列为「校园网连接与切号操作卡 + 剩余流量弧形进度」，右上 5 列为「余额 / 套餐 / 到期时间统计卡」，下方全宽为「当前在线设备表」。
- **Mobile (390×844)**：系统原生 `NavPage` 导航头，首屏为垂直优先栈：顶部「校园网状态大卡（连接/切号按钮 48pt 高）」 -> 「双列 2×2 关键指标（剩余流量、余额、IPv4 已用、IPv6 已用）」 -> 「在线设备精简卡片列表（右滑或点击触发操作 `Sheet`）」。底部固定 5 项系统风格 Tab Bar。

---

### 方案 B：Telemetry Console（精密网络遥测工作台）

- **设计灵感**：Linear + Tailscale + Cloudflare Dashboard——精密工程感、超高信息效率、等宽数字对齐（`tabular-nums`），将校园网与代理工具变成一台看得见的“网络控制台”。
- **典型适用人群**：喜欢极客感、高密度数据对比、键盘快捷键驱动的理工科与开发者用户。

#### 语义化色彩 Token 建议（Light / Dark）

| Token 角色 | Light 值 | Dark 值 | 用途 |
| :--- | :--- | :--- | :--- |
| `background` | `#FAFAFA` | `#09090B` | 极简纯正中性画布 |
| `sidebar` | `#F4F4F5` | `#111114` | 桌面细长 Icon Rail（56pt 折叠 / 196pt 展开） |
| `card` | `#FFFFFF` | `#141418` | 扁平数据面板（无阴影，纯 1px 边框 + 内嵌微分隔线） |
| `foreground` | `#09090B` | `#FAFAFA` | 高对比度主文本与等宽数字 |
| `muted-foreground` | `#71717A` | `#A1A1AA` | 字段键名、表头、次要遥测指标 |
| `primary` | `#059669` | `#10B981` | 信号绿为主轴（呼应网络连通与北科校网特征色） |
| `accent` | `#E4E4E7` | `#27272A` | 表格悬停行洗色、Segmented 滑块底 |
| `warning` | `#EA580C` | `#FB923C` | WebVPN 中转状态、随机 MAC 风险提示 |
| `destructive` | `#E11D48` | `#FB7185` | 强制注销、解绑、认证超时错误 |
| `border` | `#E4E4E7` | `#27272A` | 严格贯穿整页的对齐脊线 Hairline |
| `radius` / `radius-lg` | `6pt` / `8pt` | `6pt` / `8pt` | 锐利精密的工程圆角 |

#### 双端布局结构

- **Desktop (1200×800)**：顶部增加贯穿内容区的 **36pt 实时遥测状态条**（显示：`● USTB · 校内直连 | IPv4 10.24.x.x | IPv6 2001:da8:: | [一键联网] [⌘K]`）。下方为紧凑分段数据面板：三栏对齐的关键数值 KPI（每栏带微趋势条/百分比）、高密度带排序的在线设备与近期日志双栏视图；月度日历采用 GitHub Contribution 风格热力矩阵，支持键盘方向键逐日巡检。
- **Mobile (390×844)**：顶部系统导航栏下方紧贴一条紧凑的横向「实时网络胶囊条（IPv4/IPv6/WebVPN 状态）」，主列表采用接近 iOS Settings / Tailscale 的单行高扫描率分组列表（左侧等宽字段名、右侧 `tabular-nums` 右对齐数值），点击操作触发底部 `Sheet`。

---

### 方案 C：Campus Glass & Soft Fluid（通透玻璃轻盈校园风）

- **设计灵感**：继承并现代化升级原版 `ustb-wifi-tools` 最受用户喜爱的 **透明毛玻璃 / Mica + 自定义背景壁纸** 特色，结合 Apple Liquid Glass 与柔和校园色彩，强调轻松友好、零压力的日常使用体验。
- **典型适用人群**：喜欢个性化背景图片、毛玻璃通透质感、偏向消费级轻应用审美的用户。

#### 语义化色彩 Token 建议（Light / Dark）

| Token 角色 | Light 值 | Dark 值 | 用途 |
| :--- | :--- | :--- | :--- |
| `background` | `#EEF4F2` | `#0B1315` | 基底画布（叠加自定义壁纸 + 可调模糊/透明度层） |
| `card` | `rgba(255,255,255,0.72)` | `rgba(22,30,36,0.68)` | 浮层感半透明玻璃卡片（带细高光边框保证文字可读性） |
| `popover` | `rgba(255,255,255,0.92)` | `rgba(24,33,40,0.94)` | 高不透明度弹出菜单与 Dialog，防止背景干扰 |
| `foreground` | `#102A2E` | `#EDF6F5` | 保证在壁纸透色下依然达到 WCAG AA 对比度 |
| `muted-foreground` | `#4E6B70` | `#8EAAB0` | 辅助说明与标签 |
| `primary` | `#0D9488` | `#2DD4BF` | 校园青翠主色（致敬原版绿青色系并提升质感） |
| `secondary` | `#6366F1` | `#818CF8` | 次级辅助（如 WebVPN 隧道徽章、IPv6 系列色） |
| `warning` | `#F59E0B` | `#FBBF24` | 警告提示 |
| `destructive` | `#EF4444` | `#F87171` | 危险操作 |
| `border` | `rgba(16,42,46,0.10)` | `rgba(255,255,255,0.12)` | 玻璃边缘微弱描边 |
| `radius` / `radius-lg` | `10pt` / `16pt` | `10pt` / `16pt` | 温润柔和的大圆角体系 |

#### 双端布局结构

- **Desktop (1200×800)**：支持系统级 Mica / NSVisualEffectView 材质与用户自定义壁纸（内置暗角遮罩自动保障前景字对比度）；左侧漂浮圆角玻璃侧边栏，主视图中央以大尺寸「双环流量仪表盘（IPv4 剩余 + IPv6 用量）」为核心视觉锚点，底部横向卡片快捷触发「联网」、「切号」、「测速」。
- **Mobile (390×844)**：顶部沉浸式 Hero 卡片展示连接状态与大号流量圆环，操作按钮采用更饱满的 `52pt` 高度圆角胶囊，底部使用适配安全区的悬浮感 Tab 栏，设置页提供直观的壁纸预览滑块（实时调节模糊度与透明度）。

---

## 4. 三套方案横向对比

| 评估维度 | **方案 A · Native Quiet Bento** | **方案 B · Telemetry Console** | **方案 C · Campus Glass & Fluid** |
| :--- | :--- | :--- | :--- |
| **整体调性** | 原生静谧、克制均衡 | 极客精密、工程仪表盘 | 轻盈通透、个性化校园风 |
| **桌面信息密度** | 中等（最易阅读与扫视） | 高（同屏数据最多） | 偏舒展（强调留白与呼吸感） |
| **原版壁纸特色延续** | 可选（设置中低饱和微透） | 不推荐（纯色底最佳） | **核心亮点（全界面围绕壁纸与毛玻璃打造）** |
| **四端原生融合度** | **最高**（最贴合 HIG / Win11 / Material） | 高（类似专业开发者客户端） | 中高（视觉个性更强，需严格控制文字对比度） |
| **动效重点** | 卡片入场微波浪 + 滑动 Tab 选中底 | 等宽数值滚动 + 实时脉冲状态灯 | 弹簧按压 + 流量圆环平滑插值 + 玻璃渐显 |
| **推荐度** | **首选推荐**（最稳妥耐看） | 次选推荐（适合效率工具控） | 个性之选（延续原版用户记忆点） |

---

## 5. Figma 设计交付物（已生成）

- **Figma 在线设计文件**：[Camp Net Lens · 多平台 NSH UI 方案对比](https://www.figma.com/design/9AeT2mLBXNXPkTBubtffIN)

文件包含 3 个完整方案页面（适配 Figma Starter 3 页上限，每页均内置该方案的桌面端 `1200×800` × 2、移动端 `390×844` × 2 及 Light/Dark 语义 Tokens 与核心控件）：
- **Page 1 · `01 · 方案 A — NSH Official Neutral（shadcn-nsh 官网风 · 推荐）`**：贴近 NSH 官网与 `shadcn-nsh` 默认中性黑白灰基调，含 Desktop 概览 + Desktop 用量与电费 + Mobile iOS 概览（Light）+ Mobile iOS 设备与工具（Dark）+ `src/ui/` 组件规范
- **Page 2 · `02 · 方案 B — Telemetry Console`**：Desktop 遥测工作台（Dark）+ Desktop 年度账单与热力矩阵（Light）+ Mobile 遥测概览（Dark）+ Mobile 网络工具箱（Light）
- **Page 3 · `03 · 方案 C — Campus Glass & Soft Fluid`**：Desktop 玻璃概览（Light）+ Desktop 设置与壁纸调节（Dark）+ Mobile 玻璃首页（Light）+ Mobile 宿舍电费与用量（Dark）
