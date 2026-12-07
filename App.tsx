import { Text, View, mount, platform } from "nsh";
import { Window } from "nsh/desktop";
import { DesktopShell } from "./src/components/DesktopShell";
import { MobileShell } from "./src/components/MobileShell";
import { AnalyticsPage } from "./src/pages/AnalyticsPage";
import { DevicesPage } from "./src/pages/DevicesPage";
import { GalleryPage } from "./src/pages/GalleryPage";
import { OverviewPage } from "./src/pages/OverviewPage";
import { ToolsPage } from "./src/pages/ToolsPage";
import {
  activeProvider,
  activeRoute,
  bootstrapAppSettings,
  ensureSession,
  navigateTo,
  type AppRoute,
} from "./src/store";
import { AppToastViewport, Button, Card } from "./src/ui";

function PagePlaceholder(props: { title: string; route: AppRoute }) {
  return (
    <View class="flex-1 p-4">
      <Card
        title={props.title}
        description={`当前校园网配置：${activeProvider()?.name ?? "USTB"}`}
      >
        <Text class="text-sm text-muted-foreground">
          {`路由 [${props.route}] 已就绪，将在后续提交中加载完整业务视图。`}
        </Text>
        <View class="flex-row gap-2">
          <Button
            size="sm"
            variant="outline"
            label="预览组件与主题画廊"
            onPress={() => navigateTo("gallery")}
          />
        </View>
      </Card>
    </View>
  );
}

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
      return <PagePlaceholder title="配置与主题中心" route={route} />;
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
