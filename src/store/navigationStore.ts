import { signal } from "nsh";
import type { IconName } from "../ui";

export type AppRoute =
  | "overview"
  | "analytics"
  | "devices"
  | "tools"
  | "settings"
  | "about"
  | "gallery";

export interface NavDestination {
  id: AppRoute;
  label: string;
  shortLabel: string;
  icon: IconName;
  shortcut: string;
  iosSymbol: string;
  androidDrawable?: string;
}

export const PRIMARY_NAV_ITEMS: readonly NavDestination[] = [
  {
    id: "overview",
    label: "总览仪表盘",
    shortLabel: "总览",
    icon: "layout-dashboard",
    shortcut: "mod+1",
    iosSymbol: "rectangle.grid.2x2",
    androidDrawable: "android:ic_menu_view",
  },
  {
    id: "analytics",
    label: "流量账单与电费",
    shortLabel: "统计",
    icon: "bar-chart-3",
    shortcut: "mod+2",
    iosSymbol: "chart.bar",
    androidDrawable: "android:ic_menu_agenda",
  },
  {
    id: "devices",
    label: "设备与 MAC",
    shortLabel: "设备",
    icon: "laptop",
    shortcut: "mod+3",
    iosSymbol: "laptopcomputer",
    androidDrawable: "android:ic_menu_slideshow",
  },
  {
    id: "tools",
    label: "网络工具箱",
    shortLabel: "工具",
    icon: "wrench",
    shortcut: "mod+4",
    iosSymbol: "wrench.and.screwdriver",
    androidDrawable: "android:ic_menu_manage",
  },
  {
    id: "settings",
    label: "配置与主题",
    shortLabel: "设置",
    icon: "settings",
    shortcut: "mod+5",
    iosSymbol: "gearshape",
    androidDrawable: "android:ic_menu_preferences",
  },
];

export const DESKTOP_NAV_ITEMS: readonly NavDestination[] = [
  ...PRIMARY_NAV_ITEMS,
  {
    id: "about",
    label: "关于与帮助",
    shortLabel: "关于",
    icon: "info",
    shortcut: "mod+6",
    iosSymbol: "info.circle",
  },
];

const routeSignal = signal<AppRoute>("overview");

export function activeRoute(): AppRoute {
  return routeSignal();
}

export function navigateTo(route: AppRoute): void {
  routeSignal.set(route);
}
