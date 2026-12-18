import { View, appInfo, effect, mount, platform } from "nsh";
import { Application, Window, isAvailable as desktopAvailable, type Backdrop } from "nsh/desktop";
import { watchTray, trayEnabled } from "./src/components/TrayPanel";
import { DesktopShell } from "./src/components/DesktopShell";
import { MobileShell } from "./src/components/MobileShell";
import { AboutPage } from "./src/pages/AboutPage";
import { AnalyticsPage } from "./src/pages/AnalyticsPage";
import { DevicesPage } from "./src/pages/DevicesPage";
import { GalleryPage } from "./src/pages/GalleryPage";
import { OverviewPage } from "./src/pages/OverviewPage";
import { SettingsPage } from "./src/pages/SettingsPage";
import { ToolsPage } from "./src/pages/ToolsPage";
import {
  appSettings,
  bootstrapAppSettings,
  checkAppUpdate,
  watchElectricity,
  watchDailyUsage,
  ensureSession,
  type AppRoute,
} from "./src/store";
import { AppToastViewport } from "./src/ui";

function renderActiveRoute(route: AppRoute) {
  switch (route) {
    case "overview":
      return <OverviewPage />;
    case "analytics":
      return <AnalyticsPage />;
    case "devices":
      return <DevicesPage />;
    case "tools":
      return <ToolsPage />;
    case "settings":
      return <SettingsPage />;
    case "about":
      return <AboutPage />;
    case "gallery":
      return <GalleryPage />;
  }
}

const supportsNativeBackdrop = platform.os === "macos" || platform.os === "windows";
const translucencyEnabled = () => supportsNativeBackdrop && appSettings().windowVibrancy;
const windowBackdrop = (): Backdrop =>
  !translucencyEnabled() ? "none" : platform.os === "macos" ? "sidebar" : "window";

export function App() {
  watchTray();
  watchElectricity();
  watchDailyUsage();
  effect(() => {
    if (appInfo().development) return;
    queueMicrotask(() => void checkAppUpdate(true));
    // The persisted one-day throttle (`SettingsStore::record_update_check`) keeps this to one
    // actual check per day; the hourly tick just catches the due moment promptly.
    const timer = setInterval(() => void checkAppUpdate(true), 60 * 60 * 1000);
    return () => clearInterval(timer);
  });

  return (
    <View
      class={translucencyEnabled() ? "flex-1 bg-transparent" : "flex-1 bg-background"}
      testID="app-root"
    >
      <If
        when={platform.desktop}
        else={<MobileShell renderPage={(r) => renderActiveRoute(r)} />}
      >
        <DesktopShell renderPage={(r) => renderActiveRoute(r)} />
      </If>
      <AppToastViewport />
    </View>
  );
}

// Bootstrap once per loaded bundle, outside the component's reactive run. Session snapshots and
// settings mirror signals are written here before the first paint and after async loads.
ensureSession();
void bootstrapAppSettings();

if (desktopAvailable) {
  Application.setQuitMode("lastWindowClosed");
}

mount(() => (
  <Window
    id="main"
    closeOnPress={!trayEnabled()}
    onClosePress={() => {
      if (trayEnabled()) Window.get("main")?.hide();
    }}
    title="CampNetLens"
    titleBar={{
      style: "hidden",
      height: 44,
      controlsOffset: platform.os === "macos" ? { x: 15, y: 15 } : undefined,
    }}
    transparent={translucencyEnabled()}
    backdrop={windowBackdrop()}
    defaultSize={{ width: 1120, height: 740 }}
    minSize={{ width: 780, height: 520 }}
  >
    {App}
  </Window>
));
