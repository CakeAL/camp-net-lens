import { View, effect, keyboardFrame, platform, reduceMotion, safeArea, signal, type JSX } from "nsh";
import { BackHandler, TabBar, isAvailable as mobileAvailable } from "nsh/mobile";
import {
  PRIMARY_NAV_ITEMS,
  activeRoute,
  navigateTo,
  type AppRoute,
} from "../store";
import { Button, Icon, NavPage, NavStack, PageBottomInset, Tabs, createNavStack } from "../ui";
import type { ShellProps } from "./DesktopShell";
import { PageEntrance } from "./PageEntrance";

const navigationItems = PRIMARY_NAV_ITEMS.map(({ id, label, shortLabel, icon }) => ({
  id,
  label: shortLabel,
  accessibilityLabel: label,
  icon,
}));

/**
 * Mobile shell for iOS and Android featuring native `NavStack` / `NavPage` headers,
 * OS `TabBar`, Android hardware back handling, safe-area padding, and >= 44pt touch targets.
 */
export function MobileShell(props: ShellProps) {
  const nav = createNavStack<AppRoute>(["overview"]);

  effect(() => {
    const route = activeRoute();
    const routes: AppRoute[] = route === "gallery" ? ["settings", route] : route === "about" ? ["overview", route] : [route];
    // NavStack owns reactive state; sync it outside the effect run (NSH 0.10 warns on writes inside effects).
    queueMicrotask(() => {
      if (activeRoute() !== route) return;
      const current = nav.routes();
      if (current.length === routes.length && current.every((item, index) => item === routes[index])) return;
      nav.setRoutes(routes);
    });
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
    const route = activeRoute();
    const idx = PRIMARY_NAV_ITEMS.findIndex((item) => item.id === route);
    return idx >= 0 ? idx : 0;
  };

  const insets = () => safeArea();
  const kbd = () => keyboardFrame();
  const nativeIosBar = mobileAvailable && platform.os === "ios";
  const floatingGlassBar = mobileAvailable && platform.os === "android";
  const showTabs = () => activeRoute() !== "gallery" && activeRoute() !== "about";
  const tabBarHeight = signal(0);
  const pageBottomInset = () => (nativeIosBar || floatingGlassBar) && showTabs() ? tabBarHeight() : 0;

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

      <If when={nativeIosBar && showTabs()}>
        <TabBar
          testID="mobile-tab-bar"
          class="absolute inset-x-0"
          style={{ bottom: kbd().height }}
          onLayout={({ bounds }) => tabBarHeight.set(bounds.size.height)}
          items={PRIMARY_NAV_ITEMS.map((item) => ({
            title: item.shortLabel,
            icon: item.iosSymbol,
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

      <If when={floatingGlassBar && showTabs()}>
        <View
          class="absolute inset-x-0 px-4"
          style={{ bottom: kbd().height > 0 ? kbd().height + 8 : insets().bottom + 12 }}
          onLayout={({ bounds }) => tabBarHeight.set(bounds.size.height + insets().bottom + 16)}
        >
          <Tabs
            variant="navigation"
            glass={true}
            testID="mobile-tab-bar"
            accessibilityLabel="主导航"
            items={navigationItems}
            value={activeRoute()}
            onChange={(id) => {
              const destination = PRIMARY_NAV_ITEMS.find((item) => item.id === id);
              if (destination) navigateTo(destination.id);
            }}
          />
        </View>
      </If>

      <If when={!nativeIosBar && !floatingGlassBar && showTabs()}>
        <View class="px-3 pt-1.5" style={{ paddingBottom: insets().bottom + 8 }}>
          <Tabs
            variant="navigation"
            testID="mobile-tab-bar"
            accessibilityLabel="主导航"
            items={navigationItems}
            value={activeRoute()}
            onChange={(id) => {
              const destination = PRIMARY_NAV_ITEMS.find((item) => item.id === id);
              if (destination) navigateTo(destination.id);
            }}
          />
        </View>
      </If>
    </View>
  );
}

export function MobileHeaderFallback(): JSX.Element {
  return <View />;
}
