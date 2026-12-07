import { Text, View, effect, keyboardFrame, platform, reduceMotion, safeArea, signal, untracked, type JSX } from "nsh";
import { BackHandler, TabBar, isAvailable as mobileAvailable } from "nsh/mobile";
import {
  PRIMARY_NAV_ITEMS,
  activeRoute,
  navigateTo,
  refreshDashboard,
  sessionSnapshot,
  type AppRoute,
} from "../store";
import { Button, Icon, NavPage, NavStack, PageBottomInset, createNavStack } from "../ui";
import type { ShellProps } from "./DesktopShell";
import { PageEntrance } from "./PageEntrance";

/**
 * Mobile shell for iOS and Android featuring native `NavStack` / `NavPage` headers,
 * OS `TabBar`, Android hardware back handling, safe-area padding, and >= 44pt touch targets.
 */
export function MobileShell(props: ShellProps) {
  const nav = createNavStack<AppRoute>(["overview"]);

  effect(() => {
    const route = activeRoute();
    untracked(() => nav.setRoutes(
      route === "gallery" ? ["settings", route] :
      route === "about" ? ["overview", route] : [route],
    ));
  });

  if (mobileAvailable) {
    BackHandler.on("press", () => {
      if (nav.routes().length > 1) {
        nav.pop();
        return true;
      }
      if (activeRoute() !== "overview") {
        navigateTo("overview");
        return true;
      }
      return false;
    });
  }

  const selectedIndex = () => {
    const cur = activeRoute() === "gallery" ? "settings" : activeRoute();
    const idx = PRIMARY_NAV_ITEMS.findIndex((i) => i.id === cur);
    return idx >= 0 ? idx : 0;
  };

  const insets = () => safeArea();
  const kbd = () => keyboardFrame();
  const nativeIosBar = mobileAvailable && platform.os === "ios";
  const showTabs = () => activeRoute() !== "gallery" && activeRoute() !== "about";
  const tabBarHeight = signal(0);
  const pageBottomInset = () => nativeIosBar && showTabs() ? tabBarHeight() : 0;

  return (
    <View
      class="relative flex-1 bg-background"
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
                    : (PRIMARY_NAV_ITEMS.find((i) => i.id === route)?.label ?? "CampNetLens")
              }
              headerClass="bg-card text-foreground"
              animation={reduceMotion() || (route !== "gallery" && route !== "about") ? "none" : undefined}
              ios={{
                headerLeftItems: route === "overview" ? [{
                  key: "mobile-about",
                  symbol: "info.circle",
                  label: "关于与帮助",
                  onPress: () => navigateTo("about"),
                }] : undefined,
                headerRightItems: [{
                  key: "mobile-refresh",
                  symbol: "arrow.clockwise",
                  label: "刷新数据",
                  disabled: sessionSnapshot().loading,
                  onPress: () => void refreshDashboard(),
                }],
              }}
              headerLeft={
                !nativeIosBar && route === "overview" ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    accessibilityLabel="关于与帮助"
                    testID="mobile-about"
                    onPress={() => navigateTo("about")}
                  >
                    <Icon name="info" size={18} tone="foreground" />
                  </Button>
                ) : undefined
              }
              headerRight={nativeIosBar ? undefined : (
                <Button
                  variant="ghost"
                  size="icon"
                  accessibilityLabel="刷新数据"
                  testID="mobile-refresh"
                  busy={sessionSnapshot().loading}
                  onPress={() => void refreshDashboard()}
                >
                  <Icon name="refresh-cw" size={18} tone="foreground" />
                </Button>
              )}
            >
              <View
                class="flex-1 min-w-0 bg-background"
                style={{ paddingLeft: insets().left, paddingRight: insets().right }}
              >
                <PageBottomInset.Provider value={pageBottomInset}>
                  {route === "about" || route === "gallery" ? props.renderPage(route) :
                    <PageEntrance>{props.renderPage(route)}</PageEntrance>}
                </PageBottomInset.Provider>
              </View>
            </NavPage>
          )}
        </NavStack>
      </View>

      <If when={mobileAvailable && showTabs()}>
        <TabBar
          testID="mobile-tab-bar"
          class={nativeIosBar ? "absolute inset-x-0" : undefined}
          style={nativeIosBar ? { bottom: kbd().height } : undefined}
          onLayout={nativeIosBar ? ({ bounds }) => tabBarHeight.set(bounds.size.height) : undefined}
          items={PRIMARY_NAV_ITEMS.map((item) => ({
            title: item.shortLabel,
            icon: platform.os === "android" ? item.androidDrawable : item.iosSymbol,
          }))}
          selectedIndex={selectedIndex()}
          onChange={(ev) => {
            const chosen = PRIMARY_NAV_ITEMS[ev.index];
            if (chosen) {
              navigateTo(chosen.id);
            }
          }}
        />
      </If>

      {/* Fallback touch tab bar in non-native mobile/narrow test previews */}
      <If when={!mobileAvailable && showTabs()}>
        <View
          class="flex-row items-center justify-around border-t border-border bg-card px-2 py-1.5"
          style={{ paddingBottom: Math.max(8, insets().bottom) }}
        >
          <Each of={[...PRIMARY_NAV_ITEMS]}>
            {(item) => (
              <Button
                variant="ghost"
                accessibilityLabel={item().label}
                onPress={() => navigateTo(item().id)}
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
