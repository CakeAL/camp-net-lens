import { Text, View, keyboardFrame, safeArea, type JSX } from "nsh";
import { BackHandler, TabBar, isAvailable as mobileAvailable } from "nsh/mobile";
import {
  PRIMARY_NAV_ITEMS,
  activeRoute,
  navigateTo,
  refreshDashboard,
  sessionSnapshot,
  type AppRoute,
} from "../store";
import { Button, Icon, NavPage, NavStack, createNavStack } from "../ui";
import type { ShellProps } from "./DesktopShell";

/**
 * Mobile shell for iOS and Android featuring native `NavStack` / `NavPage` headers,
 * OS `TabBar`, Android hardware back handling, safe-area padding, and >= 44pt touch targets.
 */
export function MobileShell(props: ShellProps) {
  const nav = createNavStack<AppRoute>(["overview"]);

  const syncRoute = (route: AppRoute) => {
    navigateTo(route);
    if (route === "gallery" || route === "about") {
      nav.setRoutes(["settings", route]);
    } else {
      nav.setRoutes([route]);
    }
  };

  if (mobileAvailable) {
    BackHandler.on("press", () => {
      if (nav.routes().length > 1) {
        nav.pop();
        navigateTo("settings");
        return true;
      }
      if (activeRoute() !== "overview") {
        syncRoute("overview");
        return true;
      }
      return false;
    });
  }

  const selectedIndex = () => {
    const cur =
      activeRoute() === "gallery" || activeRoute() === "about" ? "settings" : activeRoute();
    const idx = PRIMARY_NAV_ITEMS.findIndex((i) => i.id === cur);
    return idx >= 0 ? idx : 0;
  };

  const insets = () => safeArea();
  const kbd = () => keyboardFrame();

  return (
    <View
      class="flex-1 bg-background"
      style={{
        paddingTop: mobileAvailable ? 0 : insets().top,
        paddingBottom: kbd().height > 0 ? kbd().height : 0,
      }}
    >
      <View class="flex-1">
        <NavStack
          state={nav}
          class="flex-1"
          onChange={(ev) => {
            const top = ev.routes[ev.routes.length - 1];
            if (top && top !== activeRoute()) {
              navigateTo(top);
            }
          }}
        >
          {(route) => (
            <NavPage
              title={
                route === "gallery"
                  ? "主题与组件画廊"
                  : route === "about"
                    ? "关于与使用技巧"
                    : (PRIMARY_NAV_ITEMS.find((i) => i.id === route)?.label ?? "Camp Net Lens")
              }
              headerClass="bg-card text-foreground"
              headerRight={
                <Button
                  variant="ghost"
                  size="icon"
                  accessibilityLabel="刷新数据"
                  busy={sessionSnapshot().loading}
                  onPress={() => void refreshDashboard()}
                  class="min-w-11 min-h-11"
                >
                  <Icon name="refresh-cw" size={18} tone="foreground" />
                </Button>
              }
              onDismiss={() => {
                if (route === "gallery" || route === "about") {
                  navigateTo("settings");
                }
              }}
            >
              <View class="flex-1 bg-background">{props.renderPage(route)}</View>
            </NavPage>
          )}
        </NavStack>
      </View>

      <If when={mobileAvailable}>
        <TabBar
          items={PRIMARY_NAV_ITEMS.map((item) => ({
            title: item.shortLabel,
            icon: item.iosSymbol,
          }))}
          selectedIndex={selectedIndex()}
          hidden={activeRoute() === "gallery" || activeRoute() === "about"}
          onChange={(ev) => {
            const chosen = PRIMARY_NAV_ITEMS[ev.index];
            if (chosen) {
              syncRoute(chosen.id);
            }
          }}
        />
      </If>

      {/* Fallback touch tab bar in non-native mobile/narrow test previews */}
      <If when={!mobileAvailable}>
        <View
          class="flex-row items-center justify-around border-t border-border bg-card px-2 py-1.5"
          style={{ paddingBottom: Math.max(8, insets().bottom) }}
        >
          <Each of={[...PRIMARY_NAV_ITEMS]}>
            {(item) => (
              <Button
                variant="ghost"
                accessibilityLabel={item().label}
                onPress={() => syncRoute(item().id)}
                class="min-w-12 min-h-11 px-2"
              >
                <View class="items-center gap-0.5">
                  <Icon
                    name={item().icon}
                    size={18}
                    tone={activeRoute() === item().id ? "primary" : "muted"}
                  />
                  <Text
                    class={
                      activeRoute() === item().id
                        ? "text-[11px] font-semibold text-primary"
                        : "text-[11px] text-muted-foreground"
                    }
                  >
                    {item().shortLabel}
                  </Text>
                </View>
              </Button>
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}

export function MobileHeaderFallback(): JSX.Element {
  return <View />;
}
