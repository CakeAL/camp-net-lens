import { Scroll, Text, View, effect, platform, signal } from "nsh";
import { Application, Tray, Window, displays, isAvailable, type TrayClickEvent } from "nsh/desktop";
import {
  activeAccount, activeProvider, appSettings, authenticateCampusWifi, collectElectricityIfDue, dailyUsage,
  electricLedgerState, ensureSession, formatFlowMb, isPortalBusy, navigateTo, probeCampusNetwork,
  refreshDailyUsage, sessionSnapshot, todayLocalIso, updateSettings, usageStatus,
} from "../store";
import { syncTraySession } from "../store/traySession";
import { Button, Card, Icon, Switch } from "../ui";
import trayIcon from "../../.nsh/camp-net-tray.png";

const desktop = platform.os === "macos" || platform.os === "windows";
const popupId = "camp-usage";
const refreshing = signal(false);
const message = signal("");
export const trayEnabled = () => desktop && appSettings().trayEnabled;

const cards = [
  { id: "remaining", label: "剩余流量", capability: "selfService" },
  { id: "today", label: "今日已用", capability: "onlineLogs" },
  { id: "ipv4", label: "今日 IPv4", capability: "onlineLogs" },
  { id: "ipv6", label: "今日 IPv6", capability: "onlineLogs" },
  { id: "balance", label: "账户余额", capability: "selfService" },
  { id: "devices", label: "在线设备", capability: "onlineDevices" },
  { id: "electric", label: "剩余电量", capability: "ammeter" },
] as const;

function available() {
  return cards.filter(card => activeProvider()?.capabilities[card.capability]);
}

function selected() {
  return available().filter(card => appSettings().trayCards.includes(card.id));
}

function value(id: string) {
  if (id === "electric") {
    const row = electricLedgerState()?.readings.find(r => r.date === todayLocalIso());
    return row ? `${row.remainKwh.toFixed(1)} kWh` : appSettings().ammeterNumber ? "待采集" : "未设电表";
  }
  const s = sessionSnapshot();
  if (!s.authenticated || !s.dashboard) return "—";
  const d = s.dashboard;
  switch (id) {
    case "remaining": return formatFlowMb(d.leftFlowMb);
    case "balance": return `¥ ${d.leftMoney.toFixed(2)}`;
    case "devices": return `${d.onlineDevices.length} 台`;
    case "today": case "ipv4": case "ipv6": {
      const u = dailyUsage();
      return u ? formatFlowMb(id === "today" ? u.total : u[id]) : "—";
    }
    default: return "—";
  }
}

async function refreshTodayUsageIfHidden() {
  // The session watcher refreshes today’s usage on foreground dashboard updates.
  if (!Window.get("main")?.state()?.visible && selected().some(c => c.capability === "onlineLogs")) {
    await refreshDailyUsage();
  }
}

async function refresh() {
  collectElectricityIfDue();
  if (refreshing() || sessionSnapshot().loading) return;
  refreshing.set(true);
  try {
    const next = await syncTraySession({
      snapshot: sessionSnapshot,
      account: () => {
        const acc = activeAccount();
        return acc ? { username: acc.username, password: acc.password } : null;
      },
      capabilities: () => activeProvider()?.capabilities,
      useWebvpnFallback: () => appSettings().useWebvpnFallback,
      probeCampus: probeCampusNetwork,
      login: (username, password, viaWebvpn) => ensureSession().login(username, password, viaWebvpn),
      refreshDashboard: () => ensureSession().refreshDashboard(),
      afterDashboard: refreshTodayUsageIfHidden,
    });
    if (next) message.set(next);
  } finally {
    refreshing.set(false);
  }
}

async function authenticateWifi() {
  const acc = activeAccount();
  if (!acc?.username.trim() || !acc.password) {
    message.set("请先在主窗口保存账号");
    return;
  }
  if (isPortalBusy()) return;
  const outcome = await authenticateCampusWifi(acc.username, acc.password);
  if (!outcome.result?.success) {
    message.set(outcome.error
      ? `Wi-Fi 认证失败：${outcome.error}`
      : "Wi-Fi 认证未通过，请检查网络或账号");
    return;
  }
  const success = outcome.result.message || "校园网 Wi-Fi 认证成功";
  message.set(success);
  if (!sessionSnapshot().authenticated) {
    // Portal authentication succeeded but the self-service session is still missing:
    // try filling the cards with the same saved account now.
    await refresh();
    if (sessionSnapshot().authenticated) message.set("校园网 Wi-Fi 认证成功 · 已自动登录");
    else message.set(success);
  }
}

function showMain(settings = false) {
  Window.get(popupId)?.close();
  if (settings) navigateTo("settings");
  Window.get("main")?.focus();
}

function Panel() {
  void refresh();
  return (
    <View class="flex-1 bg-background p-3 gap-3" testID="tray-panel">
      <View class="flex-row items-center justify-between gap-2">
        <Text class="text-base font-semibold text-foreground">CampNetLens</Text>
        <Button label="设置" size="sm" variant="ghost" onPress={() => showMain(true)} />
      </View>
      <Scroll class="flex-1">
        <View class="flex-row flex-wrap gap-2">
          <Each of={selected()}>
            {(card) => (
              <View class="grow w-36 min-w-0 gap-1 bg-muted rounded-(--radius) p-3">
                <Text class="text-xs text-muted-foreground">{card().label}</Text>
                <Text class="text-lg font-semibold text-foreground">{value(card().id)}</Text>
              </View>
            )}
          </Each>
          <If when={selected().length === 0}>
            <Text class="text-sm text-muted-foreground">请在设置中选择卡片</Text>
          </If>
        </View>
      </Scroll>
      <Text class="text-xs text-muted-foreground">
        {refreshing() || sessionSnapshot().loading
          ? "正在更新…"
          : isPortalBusy()
            ? "正在认证校园网 Wi-Fi…"
            : message()}
      </Text>
      <If when={selected().some(c => c.capability === "onlineLogs") && Boolean(usageStatus())}>
        <Text class="text-xs text-muted-foreground">{usageStatus()}</Text>
      </If>
      <If when={Boolean(activeProvider()?.capabilities.portalLogin)}>
        <Button
          size="sm"
          variant="primary"
          label="认证校园网 Wi-Fi"
          busy={isPortalBusy()}
          accessibilityHint="使用当前保存的账号完成校园网 Portal 认证"
          testID="tray-portal-login"
          class="w-full"
          onPress={() => void authenticateWifi()}
        >
          <Icon name="wifi" size={14} tone="primary-foreground" />
        </Button>
      </If>
      <View class="flex-row items-center justify-between gap-2">
        <Button size="sm" variant="outline" label="打开主窗口" onPress={() => showMain()} />
        <Button size="sm" variant="ghost" label="退出应用" onPress={() => Application.quit()} />
      </View>
    </View>
  );
}

function toggle({ bounds }: TrayClickEvent) {
  const existing = Window.get(popupId);
  if (existing) { existing.close(); return; }
  const width = 360;
  const height = 220 + Math.max(1, Math.ceil(selected().length / 2)) * 86;
  let position: { x: number; y: number } | "center" = "center";
  if (bounds) {
    const { x, y } = bounds.origin;
    const area = displays().find(({ bounds: b }) =>
      x >= b.origin.x && x < b.origin.x + b.size.width &&
      y >= b.origin.y && y < b.origin.y + b.size.height)?.visibleBounds;
    if (area) {
      const left = area.origin.x;
      const top = area.origin.y;
      const below = y + bounds.size.height + 4;
      position = {
        x: Math.max(left, Math.min(left + area.size.width - width, x + bounds.size.width / 2 - width / 2)),
        y: Math.max(top, below + height <= top + area.size.height ? below : y - height - 4),
      };
    }
  }
  Window.open(Panel, {
    id: popupId, kind: "popup", title: "校园网概览", frame: "none",
    closeOnBlur: true, closeOnEscape: true, resizable: false, taskbar: false,
    focusable: true, activate: true, shadow: true, defaultPosition: position, defaultSize: { width, height },
  });
}

export function watchTray() {
  if (!isAvailable || !desktop) return;
  Application.on("reopen", () => showMain());
  effect(() => {
    if (!trayEnabled()) {
      Window.get(popupId)?.close();
      Tray.set(null);
      return;
    }
    Tray.set({
      icon: trayIcon,
      tooltip: "CampNetLens",
      onClick: toggle,
      menu: [
        { label: "打开主窗口", onSelect: () => showMain() },
        { label: "设置", onSelect: () => showMain(true) },
        { type: "separator" }, { role: "quit" },
      ],
    });
  });
}

export function TraySettings() {
  if (!desktop) return null;
  return (
    <Card title={platform.os === "macos" ? "菜单栏" : "系统托盘"}>
      <Switch
        label={platform.os === "macos" ? "在菜单栏显示" : "在系统托盘显示"}
        description="关闭主窗口后继续运行，点按图标刷新数据"
        testID="tray-enabled"
        checked={trayEnabled()}
        onChange={(trayEnabled) => void updateSettings({ trayEnabled })}
      />
      <If when={trayEnabled()}>
        <View class="gap-1">
          <Each of={available()}>
            {(card) => (
              <Switch label={card().label}
                checked={appSettings().trayCards.includes(card().id)}
                onChange={on => {
                  const ids = new Set(appSettings().trayCards);
                  if (on) ids.add(card().id); else ids.delete(card().id);
                  void updateSettings({ trayCards: [...ids] });
                }}
              />
            )}
          </Each>
          <Button label="预览面板" size="sm" variant="outline" testID="tray-preview" onPress={() => toggle({ bounds: null })} />
        </View>
      </If>
    </Card>
  );
}
