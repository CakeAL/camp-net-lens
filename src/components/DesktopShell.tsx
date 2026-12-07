import { Image, View, Text, keymap, type JSX } from "nsh";
import {
  Menu,
  isAvailable as desktopAvailable,
  titleBar,
} from "nsh/desktop";
import {
  PRIMARY_NAV_ITEMS,
  activeProvider,
  activeRoute,
  appSettings,
  navigateTo,
  refreshDashboard,
  sessionSnapshot,
  updateSettings,
  type AppRoute,
} from "../store";
import { Badge, Button, Icon, TooltipBubble } from "../ui";

export interface ShellProps {
  renderPage: (route: AppRoute) => JSX.Element;
}

/**
 * Desktop shell for macOS, Windows, and Linux featuring a hidden system titlebar,
 * draggable header strip with platform window control clearance, collapsible sidebar,
 * global keyboard shortcuts, and optional translucent wallpaper backdrop.
 */
export function DesktopShell(props: ShellProps) {
  if (desktopAvailable) {
    Menu.setApplicationMenu([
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
            onSelect: () => {
              void updateSettings({ sidebarCollapsed: !appSettings().sidebarCollapsed });
            },
          },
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
    "mod+,": () => navigateTo("settings"),
    "mod+r": () => {
      void refreshDashboard();
    },
  });

  const collapsed = () => appSettings().sidebarCollapsed;
  const bar = () => titleBar();
  const snap = () => sessionSnapshot();
  const provider = () => activeProvider();

  return (
    <View class="flex-1 bg-background relative">
      <If when={Boolean(appSettings().backgroundImagePath)}>
        <Image
          src={appSettings().backgroundImagePath}
          class="absolute inset-0 object-cover"
          style={{ opacity: Math.max(0.05, Math.min(0.85, appSettings().backgroundOpacity)) }}
        />
      </If>

      <View class="flex-1 flex-row">
        {/* Left Navigation Sidebar */}
        <View
          class="bg-sidebar border-r border-sidebar-border justify-between py-2 transition-all motion-reduce:transition-none"
          style={{ width: collapsed() ? 68 : 232 }}
        >
          <View class="gap-2">
            {/* Titlebar drag zone matching macOS traffic lights / Windows controls */}
            <View
              desktop={{ windowDrag: true }}
              class="flex-row items-center justify-between px-3"
              style={{
                height: Math.max(40, bar().height || 40),
                paddingLeft: Math.max(12, bar().left),
              }}
            >
              <If when={!collapsed()}>
                <Text class="text-xs font-semibold text-sidebar-foreground tracking-tight">
                  Camp Net Lens
                </Text>
              </If>
            </View>

            {/* Primary Navigation Items */}
            <View class="px-2 gap-1">
              <Each of={[...PRIMARY_NAV_ITEMS]}>
                {(item) => (
                  <Button
                    variant="ghost"
                    selected={activeRoute() === item().id}
                    accessibilityLabel={item().label}
                    testID={`nav-${item().id}`}
                    tooltip={collapsed() ? <TooltipBubble text={item().label} /> : undefined}
                    onPress={() => navigateTo(item().id)}
                    class={`w-full justify-start px-2.5 h-9 rounded-(--radius) ${
                      activeRoute() === item().id
                        ? "bg-sidebar-accent border border-sidebar-border"
                        : "hover:bg-sidebar-accent/60"
                    }`}
                  >
                    <View class="flex-row items-center gap-2.5 flex-1">
                      <Icon
                        name={item().icon}
                        size={16}
                        tone={activeRoute() === item().id ? "primary" : "muted"}
                      />
                      <If when={!collapsed()}>
                        <Text
                          class={
                            activeRoute() === item().id
                              ? "text-sm font-medium text-sidebar-accent-foreground flex-1"
                              : "text-sm text-sidebar-foreground flex-1"
                          }
                        >
                          {item().label}
                        </Text>
                      </If>
                    </View>
                  </Button>
                )}
              </Each>
            </View>
          </View>

          {/* Footer: Provider pill + Collapse toggle */}
          <View class="px-2 gap-2">
            <If when={!collapsed() && Boolean(provider())}>
              <View class="px-2.5 py-2 rounded-(--radius) bg-card border border-border gap-1">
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
              onPress={() => void updateSettings({ sidebarCollapsed: !collapsed() })}
              class="w-full justify-start px-2.5"
            >
              <View class="flex-row items-center gap-2">
                <Icon name="menu" size={15} tone="muted" />
                <If when={!collapsed()}>
                  <Text class="text-xs text-muted-foreground">收起侧边栏</Text>
                </If>
              </View>
            </Button>
          </View>
        </View>

        {/* Main Content Workspace */}
        <View class="flex-1 bg-background/95">
          {/* Top Bar */}
          <View
            desktop={{ windowDrag: true }}
            class="border-b border-border px-4 flex-row items-center justify-between gap-3 bg-card/85"
            style={{
              height: Math.max(44, bar().height || 44),
              paddingRight: Math.max(16, bar().right),
            }}
          >
            <View class="flex-row items-center gap-2">
              <Text class="text-sm font-semibold text-foreground">
                {activeRoute() === "gallery"
                  ? "组件与主题画廊"
                  : (PRIMARY_NAV_ITEMS.find((i) => i.id === activeRoute())?.label ?? "总览")}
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

          <View class="flex-1">{props.renderPage(activeRoute())}</View>
        </View>
      </View>
    </View>
  );
}
