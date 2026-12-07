import { View, mount, platform } from "nsh";
import { Window } from "nsh/desktop";
import { DesktopShell } from "./src/components/DesktopShell";
import { MobileShell } from "./src/components/MobileShell";
import { AnalyticsPage } from "./src/pages/AnalyticsPage";
import { DevicesPage } from "./src/pages/DevicesPage";
import { GalleryPage } from "./src/pages/GalleryPage";
import { OverviewPage } from "./src/pages/OverviewPage";
import { SettingsPage } from "./src/pages/SettingsPage";
import { ToolsPage } from "./src/pages/ToolsPage";
import {
  bootstrapAppSettings,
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
    case "gallery":
      return <GalleryPage />;
  }
}

export function App() {
  ensureSession();
  void bootstrapAppSettings();

  return (
    <View class="flex-1 bg-background" testID="app-root">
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

mount(() => (
  <Window
    id="main"
    title="Camp Net Lens"
    titleBar={{ style: "hidden", height: 42 }}
    defaultSize={{ width: 1120, height: 740 }}
    minSize={{ width: 780, height: 520 }}
  >
    {App}
  </Window>
));
