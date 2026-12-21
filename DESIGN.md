# DESIGN.md — `camp-net-lens` 设计规范与动效清单

> 采用 **方案 A：NSH Official Neutral（贴近 `nsh.dev` 官网与 `shadcn-nsh` 默认中性基调）**，并扩展 **系统主题色自适应（System Accent Adaptation）**，同时适配 **macOS、Windows、iOS、Android** 四端。

---

## 1. 视觉基调与语义化 Tokens

### 1.1 中性表面与语义角色（`nsh.json` `"theme"`）

| Token 角色 | Light | Dark | 用途 |
| :--- | :--- | :--- | :--- |
| `background` | `#FFFFFF` | `#09090B` | 主画布背景 |
| `foreground` | `#09090B` | `#FAFAFA` | 主标题、正文与核心数值 |
| `sidebar` | `#F4F4F5` | `#111113` | 桌面左侧持久化导航栏背景 |
| `card` | `#FFFFFF` | `#18181B` | Bento 卡片与内容块表面 |
| `popover` | `#FFFFFF` | `#18181B` | 浮层、Menu、Select、Popover 统一表面 |
| `muted` | `#F4F4F5` | `#27272A` | 表头、次级徽章、Segmented 轨道、禁用填充 |
| `muted-foreground` | `#71717A` | `#A1A1AA` | 辅助标签、单位、时间戳 |
| `primary` | `#047857`（翠绿） | `#34D399`（翠绿） | 主按钮、开关激活轨道、选中焦点、主环形进度 |
| `primary-foreground` | `#FAFAFA` | `#09090B` | `primary` 表面上自动保证 WCAG AA 对比度的前景文字 |
| `secondary` | `#F4F4F5` | `#27272A` | 次级填充按钮 |
| `accent` | `#F4F4F5` | `#27272A` | 悬停/聚焦行洗色 |
| `border` / `input` | `#E4E4E7` | `#27272A` | 1px 细线分隔与输入框边框 |
| `ring` | `#047857` | `#34D399` | `focus-visible:` 外圈键盘焦点环 |
| `success` | `#16A34A` | `#22C55E` | 校园网在线、流量充沛、电费正常 |
| `warning` | `#D97706` | `#FBBF24` | 流量预警、WebVPN 隧道提醒、移动 MAC 限制提示 |
| `destructive` | `#DC2626` | `#F87171` | 踢下线、解绑 MAC、认证失败提示 |
| `chart-1` .. `chart-5` | `#047857` / `#2563EB` / `#16A34A` / `#D97706` / `#7C3AED` | `#34D399` / `#60A5FA` / `#34D399` / `#FBBF24` / `#A78BFA` | 流量、账单、电费数据系列色 |
| `radius` / `radius-lg` | `6px` (`0.375rem`) / `8px` (`0.5rem`) | `6px` / `8px` | 控件圆角与卡片容器圆角 |

### 1.2 系统主题色自适应规范（System Accent Adaptation）

保持 `background` / `card` / `sidebar` / `border` 的克制中性灰不变，仅动态映射 `primary`、`primary-foreground`、`ring` 与 `chart-1`：

1. **三档模式**：
   - `neutral`：NSH Official Neutral 黑白灰方案。
   - `system`：通过 `NetTools.getSystemAccentColor()` 读取系统强调色：
     - **macOS**：读取 `defaults read -g AppleAccentColor`（-1 石墨灰、0 红、1 橙、2 黄、3 绿、4 蓝、5 紫、6 粉；未设置默认 macOS Blue `#007AFF`）。
     - **Windows**：读取注册表 `HKCU\Software\Microsoft\Windows\DWM\AccentColor`（ABGR -> RGB Hex）。
     - **iOS / Android**：由系统桥接或返回平台标准强调色回退，用户可无缝切换预设色。
   - `preset`：提供 5 个克制且满足对比度校验的精选预设：`ustb-blue` (`#0F62FE`)、`emerald`（默认，`#047857` / `#34D399`）、`indigo` (`#4F46E5`)、`amber` (`#D97706`)、`rose` (`#E11D48`)。
2. **自动对比度（WCAG AA）**：根据相对亮度公式计算 `primary` 在 Light/Dark 下的明度微调，并自动选择 `#FFFFFF` 或 `#09090B` 作为 `primary-foreground`，确保按钮文字对比度 >= 4.5:1。

---

## 2. 布局、尺寸与平台规范

- **桌面端（macOS / Windows）**：
  - 隐藏系统标题栏（`titleBar: { style: "hidden" }`），自绘 `48px` 主题标题栏；左侧/右侧按钮安全区由 NSH `titleBar()` API 自动预留。
  - 可折叠左侧边栏（展开 `216px` / 折叠 `64px`），底部保留折叠按钮。
  - 控件紧凑密度：按钮 `30–32pt`、表格行 `34–38pt`、圆角 `6px/8px`、Icon `14–16px`（统一使用 **Lucide SVG**）。
- **移动端（iOS / Android）**：
  - 系统原生 `NavPage` 头部 + 底部 5-Tab 导航（`概览 / 用量 / 设备 / 工具 / 设置`）。
  - iOS 顶栏使用 UIKit 原生图标按钮，由导航栏居中绘制玻璃按钮内的图标。Android 顶栏使用应用图标。
  - iOS 底部玻璃栏浮在主页面内容上方。滚动视图按底栏实测高度增加底部滚动余量。
  - Android 13+ 底栏采用与 iOS 一致的悬浮胶囊玻璃材质（`glassEffect: "regular interactive"`，低版本回退 `backdropFilter: blur(24px)`），语义化 Tabs 和与桌面一致的 Lucide 图标，选中项采用当前强调色胶囊高亮，滚动视图按底栏实测高度增加底部滚动余量。
  - 窄屏卡片标题与操作区上下排列。按钮组换行，页面内容限制在横向安全区内。
  - 所有可点击热区 >= `44×44pt`（iOS）/ `48×48dp`（Android），适配 `env(safe-area-inset-*)` 与软件盘避让 `env(keyboard-inset-height)`。
  - 次级选择器、切号确认、MAC 固定指南优先使用底部 `Sheet` 与系统 `AlertDialog`。

---

## 3. Motion Tokens

| Token | 时长 | 曲线 / 用途 |
| :--- | :--- | :--- |
| `instant` | `120ms` | 悬停洗色（`hover:`）、边框颜色渐变（`ease-out`） |
| `fast` | `180ms` | 按钮按压缩放 `0.97`（IconButton `0.95`）、Switch 滑块切换、Toast 滑入 |
| `panel` | `220ms` | 页面内容由下往上移动并淡入（`ease-out`） |
| `base` | `240ms` | 导航选中项滑动背景、Segmented Tab 指示器切换、弹窗退出（`ease-in-out`） |
| `slow` | `360ms` | Dialog / Sheet 展开（从 `scale(0.97)` + `translateY(8pt)` 淡入） |
| `slower` | `500ms` | 页面卡片波浪式进场（capped stagger）与进度环平滑插值 |

> **Reduced Motion 强制策略**：所有动效均绑定 `reduceMotion()` / `motion-reduce:`；开启减弱动态效果后，按压缩放保持 `1.0`，切换与弹窗即时呈现，进度环直接定位到目标值。

---

## 4. 全页面 Motion Inventory（编码前定义）

一级页面由窗口标题栏或 NavPage 标注名称，内容区直接显示功能卡片。移除重复页首不新增动效，沿用页面切换与减弱动态效果设置。

### 4.1 全局壳层（`App.tsx` & `src/ui/`）

| 状态变化 | 动效工具 | Motion Token / 参数 | 减弱动态效果 (`reduceMotion`) |
| :--- | :--- | :--- | :--- |
| 按钮/行悬停 | `transition-colors` | `instant` (`120ms ease-out`)，浅色 `bg-accent` 洗色 | 颜色即时切换 |
| 按钮按下 | `transition-transform` | `active:scale-[0.97]`（IconButton `0.95`），`fast` (`180ms`) | `motion-reduce:active:scale-100` |
| Switch 开关 | `transition-transform` + `transition-colors` | 轨道颜色与滑块位移 `fast` (`180ms`) | 即时跳转 |
| macOS 红绿灯定位 | `Window.titleBar.controlsOffset` | 距窗框左缘与上缘各 15pt，折叠与展开时定位保持一致 | 无动效 |
| 桌面侧边栏折叠/展开 | `LayoutAnimation` | `base` (`240ms ease-in-out`) 连续调整侧栏与正文的宽度，图标移到收起后宽度中线，文字随收放淡出、淡入 | 宽度、图标与文字即时切换 |
| 一级页面切换 | `createMotion` 进入过渡 | `panel` (`220ms ease-out`)，新页面从下方 12pt 上移并淡入，移动端二级页面沿用 NavStack 动画 | 即时切换 |
| 移动端横竖屏和卡片换行（总览、统计、设备、工具、设置、关于、画廊） | 原生 Flex / Grid 重排 | 即时换行，无额外位移动画 | 即时重排 |
| iOS 顶栏按钮按下 | UIKit 原生导航栏按钮 | 系统反馈，图标位置保持不变 | 跟随系统 |
| iOS 正文滚入玻璃底栏后方 | 原生滚动与 TabBar 材质合成 | 底栏位置固定，内容随手势在其后滚动 | 跟随系统 |
| Android 底栏切换选中项 | `Tabs` 原生指示器 + `glassEffect` | Android 13+ 启用悬浮胶囊 `regular interactive` 玻璃材质（低版本 `blur(24px)` 回退）；按压由系统着色器响应，指示器随选中项弹簧移动，图标及文字立即切换强调色 | 指示器即时换位 |
| Dialog / AlertDialog / Sheet | `entering` / `exiting` 或 `*StartingStyle` | 入场 `slow` (`360ms ease-out`, `scale 0.97 -> 1`, `y 8 -> 0`)；退场 `base` (`240ms ease-in`) | 即时开关 |
| Toast 通知 | `Motion` | 从边缘滑入 `fast` (`180ms ease-out`)，退场 `120ms` | 即时显隐 |

### 4.2 概览页（`OverviewPage.tsx`）

| 状态变化 | 动效工具 | Motion Token / 参数 | 减弱动态效果 |
| :--- | :--- | :--- | :--- |
| 剩余流量环形图数值变化 | `Animated` timing | `slower` (`500ms ease-out`) 平滑插值 | 直接显示目标百分比 |
| 登录中 / 连接校园网状态指示 | Spinner / 状态图标交换 | 图标淡出缩入 `base` (`240ms`) | 即时切换图标与文字 |
| 在线设备踢下线移除行 | `LayoutAnimation` | `base` (`240ms`) 列表项顺滑收起 | 直接移除 |
| 切换账号弹层打开/关闭 | Dialog / Sheet 过渡 | `slow` (`360ms`) 入场，`base` (`240ms`) 退场 | 即时显隐 |
| 删除已保存账号 | 按钮与系统 AlertDialog | 沿用全局按钮反馈和确认弹窗；列表即时更新 | 即时更新 |

### 4.3 用量页（`AnalyticsPage.tsx`）

| 状态变化 | 动效工具 | Motion Token / 参数 | 减弱动态效果 |
| :--- | :--- | :--- | :--- |
| 4 维度 Segmented Tabs 切换 | 滑块指示器 `Animated` | `base` (`240ms ease-in-out`) 平移至选中 Tab | 即时移动 |
| 年度柱状图 / 电费柱状图更新 | 柱高度过渡 | `base` (`240ms ease-out`)，切换年份或指标时平滑伸缩 | 直接渲染新高度 |
| 热力日历单元格选择与详情 | 语义按钮选中态；桌面 `HoverCard`，移动端 `Sheet` | 选中环即时切换；悬浮卡片 `fast` 淡入淡出，移出后关闭 | 选中与浮层即时切换 |
| 进入用量页或切换子页加载数据 | 原有加载状态与内容更新 | 不额外引入动画；保留现有图表过渡 | 内容即时更新 |
| 数据加载占位 | Skeleton 脉动 | 温和透明度呼吸（静止状态可暂停） | 静态灰块 |

### 4.4 设备页（`DevicesPage.tsx`）

| 状态变化 | 动效工具 | Motion Token / 参数 | 减弱动态效果 |
| :--- | :--- | :--- | :--- |
| 本机 MAC 列表折叠面板 | `LayoutAnimation` | `base` (`240ms`) 展开/收起 | 即时展开/收起 |
| 绑定行匹配或失去本机 MAC | 响应式行样式与“本机”徽章 | 主题色底、左侧色条和徽章同步切换，不移动行内容 | 即时切换 |
| 修改设备别名 | Dialog、Input 与 Button | 本机空备注即时预填，手动采用电脑名称即时替换草稿，仅点击保存后提交 | 即时更新 |
| 固定 MAC 分平台指南折叠 | `LayoutAnimation` | `base` (`240ms`) | 即时展开/收起 |

### 4.5 工具页（`ToolsPage.tsx`）

| 状态变化 | 动效工具 | Motion Token / 参数 | 减弱动态效果 |
| :--- | :--- | :--- | :--- |
| 公网 IP 探测完成 | 文本淡入微升 | `fast` (`180ms`), `y 4pt -> 0` | 直接显示 |
| 复制按钮确认态 | 图标交换 (`Copy` <-> `Check`) | `base` (`240ms`) 缩放交叉切换 | 即时切换图标 |
| WebVPN 双向链接实时转换 | 无动效（输入即时同步） | 无额外动画，保证输入零延迟 | 无动效 |

### 4.6 设置页与关于页（`SettingsPage.tsx` & `AboutPage.tsx`）

| 状态变化 | 动效工具 | Motion Token / 参数 | 减弱动态效果 |
| :--- | :--- | :--- | :--- |
| 主题色 / 浅深色实时预览切换 | NSH 原生主题重绘 | `instant` (`120ms`) 色彩原生过渡 | 即时切换 |
| 窗口半透明材质切换 | NSH `<Window backdrop>`（仅 macOS 额外 `transparent`） | 即时原生材质切换（macOS `sidebar` / Windows `window`）；Windows 不用 `transparent`，保留系统窗口边框、DWM 阴影与原生最小化/最大化/关闭按钮 | 无动效 |
| 选择、清除壁纸与调整不透明度 | Image 与语义表面同步重绘 | 即时更新，保持与系统材质开关独立 | 无动效 |
| 打开配置文件夹 | 系统文件管理器 | 系统窗口切换，失败沿用全局 Toast | 应用内无动效 |
| 检查更新的进度与结果 | Button 忙碌状态、行内状态、Toast | 进度文字即时刷新，新版本通知沿用全局 Toast | 状态即时显示 |
| 手机关于页滚动 | `Scroll` 纵向手势 | 内容受视口宽度约束，移动端边缘滚动不回弹 | 跟随系统滚动设置 |
| 导入高校配置结果横幅 | `Motion` | `fast` (`180ms`) 滑入 | 即时显示 |
| 排查 Tips / 赞助与社交二维码折叠 | `nsh/base` `Collapsible` `reveal` | `Collapsible` 原生高度弹簧展开（180ms 临界阻尼） | `reveal={!reduceMotion()}` 即时展开 |
| 日期与范围选择弹窗 | `nsh/base` `DatePicker` | 桌面端悬浮日历、移动端底部 Sheet 原生过渡 | 即时开关 |

### 每日自动采集 Motion Inventory

电量补采完成后原位更新读数和历史列表，无主动弹窗、无位移动画。减弱动态效果时同样即时更新。

### 今日流量 Motion Inventory

登录、网络切换和跨日时按账号和日期更新今日流量。数值原位替换，不移动月度卡片，不重播进场动效。减弱动态效果时同样即时更新。

### 桌面菜单栏 Motion Inventory

| 状态 | 实现 | 常规 | 减弱动态效果 |
| --- | --- | --- | --- |
| 菜单栏启用、卡片选择 | 设置页 Switch | fast，沿用控件反馈 | 即时 |
| 菜单栏面板显示 / 隐藏 | NSH popup 窗口 | 从托盘图标旁打开，Esc 或失焦关闭；系统窗口材质与位置立即生效，不叠加自定义动画 | 跟随系统设置 |
| 菜单栏面板材质与圆角 | 透明窗口内的原生玻璃表面；Windows 使用窗口级 Mica | 静态材质，不播放动画；macOS 渐变玻璃与 Windows Mica 都由系统绘制 | 无动画 |
| 设置按钮、认证按钮、主窗口与退出按钮 | `ui/Button` 的 hover/active/busy | 悬停 wash `instant`，按压 scale 0.95 `fast`；busy 时尺寸不变且禁用 | `motion-reduce` 禁用缩放 |
| 菜单栏认证按钮开关、数据卡片选择 | 设置页 Switch；面板下次打开时读取配置 | 控件沿用 Switch `fast`；面板只渲染启用项，不为显隐新增布局动画 | 控件与面板均即时切换 |
| 打开面板且尚未登录 | 自动登录，状态文字原位显示“正在更新…”→登录结果 | 状态文字与指标原位更新，保留已有结果，不引入位移动画 | 即时更新 |
| 刷新、失败、数据到达 | 状态文字与指标卡片 | 数值原位替换，卡片尺寸固定，不重播进场动效 | 即时更新 |
| 打开主窗口或退出 | Button、系统菜单 | instant 悬停与 fast 按压 | 无缩放 |

### Android 剩余流量小部件 · Motion Inventory
- 设置中的刷新间隔沿用 Select 的焦点和菜单过渡，使用组件内置 motion-reduce。切换账号或间隔不做额外动画。
- 系统小部件直接替换余量、更新时间和失败提示，无循环动效。浅深色跟随系统，数值与提示均有可读文本，进度不单独承载信息。
- 认证校园网 Wi-Fi：RemoteViews 动作使用系统 ripple 作为按压反馈（无自定义时长，跟随系统减弱动态效果）；点击后状态文字换为“正在认证…”，完成后原位换为成功或失败原因，按钮文案恢复为“认证校园网 Wi-Fi”。不做旋转或循环动画。

### macOS Dock 与菜单栏图标 · Motion Inventory
- Dock 使用带透明安全区的连续圆角底，菜单栏使用同一标志的半透明白色剪影。静态资源，无动效，沿用原有菜单栏交互与辅助说明。
