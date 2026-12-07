import { Image, LayoutAnimation, View, Text, keymap, platform, reduceMotion, type JSX } from "nsh";
import {
  Menu,
  isAvailable as desktopAvailable,
  titleBar,
} from "nsh/desktop";
import {
  DESKTOP_NAV_ITEMS,
  activeProvider,
  activeRoute,
  appSettings,
  navigateTo,
  refreshDashboard,
  sessionSnapshot,
  updateSettings,
  wallpaperSource,
  type AppRoute,
} from "../store";
import { Badge, Button, Icon, TooltipBubble, type IconName } from "../ui";
import { MOTION } from "../theme/motion";
import { PageEntrance } from "./PageEntrance";

export interface ShellProps {
  renderPage: (route: AppRoute) => JSX.Element;
}

/**
 * Desktop shell for macOS, Windows, and Linux featuring a hidden system titlebar,
 * draggable header strip with platform window control clearance, collapsible sidebar,
 * global keyboard shortcuts, and optional translucent wallpaper backdrop.
 */
export function DesktopShell(props: ShellProps) {
  const collapsed = () => appSettings().sidebarCollapsed;
  const toggleSidebar = () => {
    if (!reduceMotion()) {
      LayoutAnimation.configureNext({
        duration: MOTION.base.duration,
        update: { type: "easeInEaseOut" },
      });
    }
    void updateSettings({ sidebarCollapsed: !collapsed() });
  };

  if (desktopAvailable) {
    Menu.setApplicationMenu([
      {
        label: "Camp Net Lens",
        submenu: [
          { label: "关于 Camp Net Lens", onSelect: () => navigateTo("about") },
          { type: "separator" },
          { role: "hide" },
          { role: "hideOthers" },
          { role: "showAll" },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      {
        label: "编辑",
        submenu: [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
      {
        label: "视图",
        submenu: [
          {
            label: "刷新仪表盘",
            shortcut: "mod+r",
            onSelect: () => {
              void refreshDashboard();
            },
          },
          {
            label: "折叠侧边栏",
            shortcut: "mod+\\",
            onSelect: toggleSidebar,
          },
        ],
      },
      {
        label: "窗口",
        submenu: [
          { role: "minimize" },
          { role: "zoom" },
          { role: "toggleFullScreen" },
          { type: "separator" },
          { role: "close" },
        ],
      },
    ]);
  }

  keymap.bind({
    "mod+1": () => navigateTo("overview"),
    "mod+2": () => navigateTo("analytics"),
    "mod+3": () => navigateTo("devices"),
    "mod+4": () => navigateTo("tools"),
    "mod+5": () => navigateTo("settings"),
    "mod+6": () => navigateTo("about"),
    "mod+,": () => navigateTo("settings"),
    "mod+r": () => {
      void refreshDashboard();
    },
  });

  const bar = () => titleBar();
  const snap = () => sessionSnapshot();
  const provider = () => activeProvider();
  const translucent = () =>
    (platform.os === "macos" || platform.os === "windows") && appSettings().windowVibrancy;
  const hasWallpaper = () => Boolean(wallpaperSource());
  const labelMotion = () => ({
    opacity: collapsed() ? 0 : 1,
    transitionProperty: reduceMotion() ? "none" : "opacity",
    transitionDuration: MOTION.fast.duration,
    transitionTimingFunction: "ease-out" as const,
  });
  const labelStyle = () => ({ ...labelMotion(), numberOfLines: 1 });
  const headerHeight = () => Math.max(44, bar().height || 44);
  const sidebarWidth = () =>
    collapsed()
      ? platform.os === "macos"
        ? Math.max(88, Math.ceil((bar().left || 72) + 12))
        : 68
      : 232;

  const renderSidebarLabel = (
    icon: IconName,
    label: string,
    selected = false,
    compactText = false,
  ) => (
    <View
      class="relative flex-row items-center"
      style={{ width: sidebarWidth() - 18 }}
    >
      <View class={collapsed() ? "flex-1 items-center" : "w-9 items-center"}>
        <Icon name={icon} size={16} tone={selected ? "primary" : "muted"} />
      </View>
      <Text
        class={`absolute left-9 ${selected
          ? "text-sm font-medium text-sidebar-accent-foreground"
          : compactText ? "text-xs text-muted-foreground" : "text-sm text-sidebar-foreground"}`}
        style={labelStyle()}
        accessibilityElementsHidden={collapsed()}
      >
        {label}
      </Text>
    </View>
  );

  return (
    <View class={translucent() ? "flex-1 bg-transparent relative" : "flex-1 bg-background relative"}>
      <If when={hasWallpaper()}>
        <Image
          src={wallpaperSource()}
          testID="desktop-wallpaper"
          accessible={false}
          blurRadius={appSettings().backgroundBlur}
          fadeDuration={0}
          class="absolute inset-0 object-cover"
          style={{ opacity: Math.max(0.05, Math.min(0.85, appSettings().backgroundOpacity)) }}
        />
      </If>

      <View class="flex-1 flex-row">
        {/* Left Navigation Sidebar */}
        <View
          class={`${
            translucent() ? "bg-sidebar/55" : hasWallpaper() ? "bg-sidebar/70" : "bg-sidebar"
          } shrink-0 overflow-hidden border-r border-sidebar-border justify-between pb-2`}
          style={{ width: sidebarWidth() }}
        >
          <View class="gap-2">
            {/* Titlebar drag zone matching macOS traffic lights / Windows controls */}
            <View
              desktop={{ windowDrag: true }}
              class="flex-row items-center justify-between pr-3 border-b border-sidebar-border/60"
              style={{
                height: headerHeight(),
                paddingLeft: Math.max(14, bar().left > 0 ? bar().left + 8 : 14),
              }}
            >
              <Text
                class="text-xs font-semibold text-sidebar-foreground tracking-tight shrink-0"
                style={labelStyle()}
                accessibilityElementsHidden={collapsed()}
              >
                Camp Net Lens
              </Text>
            </View>

            {/* Primary Navigation Items */}
            <View class="px-2 gap-1">
              <Each of={[...DESKTOP_NAV_ITEMS]}>
                {(item) => (
                  <Button
                    variant="ghost"
                    selected={activeRoute() === item().id}
                    accessibilityLabel={item().label}
                    testID={`nav-${item().id}`}
                    tooltip={collapsed() ? <TooltipBubble text={item().label} /> : undefined}
                    onPress={() => navigateTo(item().id)}
                    class={`w-full px-0 h-9 rounded-(--radius) ${
                      activeRoute() === item().id
                        ? "bg-sidebar-accent border border-sidebar-border"
                        : "hover:bg-sidebar-accent/60"
                    }`}
                  >
                    {renderSidebarLabel(item().icon, item().label, activeRoute() === item().id)}
                  </Button>
                )}
              </Each>
            </View>
          </View>

          {/* Footer: Provider pill + Collapse toggle */}
          <View class="px-2 gap-2">
            <If when={Boolean(provider())}>
              <View
                class="px-2.5 py-2 rounded-(--radius) bg-card border border-border gap-1 self-start"
                style={labelMotion()}
                accessibilityElementsHidden={collapsed()}
              >
                <Text class="text-xs font-medium text-foreground">{provider()?.name}</Text>
                <View class="flex-row items-center gap-1.5">
                  <Badge
                    label={snap().authenticated ? (snap().viaWebvpn ? "WebVPN" : "已登录") : "未认证"}
                    variant={snap().authenticated ? "success" : "outline"}
                  />
                  <Text class="text-[11px] text-muted-foreground">{provider()?.shortName}</Text>
                </View>
              </View>
            </If>

            <Button
              variant="ghost"
              size="sm"
              accessibilityLabel={collapsed() ? "展开侧边栏" : "收起侧边栏"}
              testID="sidebar-toggle"
              onPress={toggleSidebar}
              class="w-full px-0"
            >
              {renderSidebarLabel("menu", "收起侧边栏", false, true)}
            </Button>
          </View>
        </View>

        {/* Main Content Workspace */}
        <View class={hasWallpaper() ? "flex-1 bg-background/50" : translucent() ? "flex-1 bg-background/78" : "flex-1 bg-background"}>
          {/* Top Bar */}
          <View
            desktop={{ windowDrag: true }}
            class={`border-b border-border px-4 flex-row items-center justify-between gap-3 ${
              translucent() || hasWallpaper() ? "bg-card/70" : "bg-card"
            }`}
            style={{
              height: headerHeight(),
              paddingRight: Math.max(16, bar().right),
            }}
          >
            <View class="flex-row items-center gap-2">
              <Text class="text-sm font-semibold text-foreground">
                {activeRoute() === "gallery"
                  ? "组件与主题画廊"
                  : (DESKTOP_NAV_ITEMS.find((i) => i.id === activeRoute())?.label ?? "总览")}
              </Text>
              <If when={snap().viaWebvpn}>
                <Badge label="WebVPN 隧道" variant="primary" />
              </If>
            </View>

            <View class="flex-row items-center gap-2">
              <If when={activeRoute() === "gallery"}>
                <Button
                  size="sm"
                  variant="outline"
                  label="返回设置"
                  onPress={() => navigateTo("settings")}
                />
              </If>
              <Button
                size="sm"
                variant="outline"
                busy={snap().loading}
                accessibilityLabel="刷新仪表盘数据"
                onPress={() => void refreshDashboard()}
              >
                <Icon name="refresh-cw" size={14} tone="foreground" />
                <Text class="text-xs font-medium text-foreground">刷新</Text>
              </Button>
            </View>
          </View>

          <View class="flex-1 min-h-0">
            <Each of={[activeRoute()]}>
              {(route) => <PageEntrance>{props.renderPage(route())}</PageEntrance>}
            </Each>
          </View>
        </View>
      </View>
    </View>
  );
}
