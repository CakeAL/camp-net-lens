import { List, Scroll, Text, View, effect, platform, signal, untracked } from "nsh";
import { AccountSwitchModal } from "../components/AccountSwitchModal";
import { LoginCard } from "../components/LoginCard";
import {
  activeAccount,
  activeProvider,
  dailyUsage,
  usageStatus,
  activeRoute,
  formatLocalDateTime,
  isPortalBusy,
  kickOnlineDevice,
  loginCampusPortal,
  logoutSession,
  navigateTo,
  normalizeDateText,
  refreshDashboard,
  sessionSnapshot,
} from "../store";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  ProgressRing,
  confirmAlert,
  PageBottomInset,
} from "../ui";

import { formatFlowMb } from "../store/dailyUsage";

function formatDurationSec(sec: number): string {
  const mins = Math.floor(sec / 60);
  const hours = Math.floor(mins / 60);
  if (hours > 0) {
    return `${hours}h ${mins % 60}m`;
  }
  return `${mins}m`;
}

function formatTimestampMs(ms: number): string {
  return formatLocalDateTime(ms);
}

/**
 * Primary overview dashboard displaying quota progress, currency balance, dual-stack breakdown,
 * active online devices with kick confirmation, and virtualized recent session history.
 */
export function OverviewPage() {
  const bottomInset = PageBottomInset();
  const switcherOpen = signal(false);

  const snap = () => sessionSnapshot();
  const dash = () => snap().dashboard;
  const caps = () => activeProvider()?.capabilities;

  effect(() => {
    if (activeRoute() === "overview") {
      const shouldRefresh = untracked(() => snap().authenticated && !snap().loading);
      if (shouldRefresh) {
        queueMicrotask(() => {
          if (activeRoute() === "overview") void refreshDashboard();
        });
      }
    }
  });

  const remainingRatio = () => {
    const d = dash();
    if (!d || d.totalFlowMb <= 0) {
      return 0;
    }
    return Math.max(0, Math.min(1, d.leftFlowMb / d.totalFlowMb));
  };

  const quickPortalAuth = async () => {
    const acc = activeAccount();
    if (!acc) {
      switcherOpen.set(true);
      return;
    }
    await loginCampusPortal(acc.username, acc.password);
  };

  return (
    <Scroll class="flex-1 bg-transparent" contentInset={{ bottom: bottomInset() }} testID="overview-page">
      <View class="p-4 gap-4 max-w-5xl w-full min-w-0 self-center">
        <If when={snap().authenticated && Boolean(dash())} else={<LoginCard />}>
          <View class="gap-4">
            {/* Hero Status Bar */}
            <Card>
              <View class={platform.desktop ? "flex-row flex-wrap items-center justify-between gap-3" : "gap-3 w-full min-w-0"}>
                <View class="w-full max-w-full min-w-0 gap-1">
                  <View class="flex-row flex-wrap items-center gap-2">
                    <Text class="text-base font-semibold text-foreground shrink min-w-0">
                      {`${dash()?.userName ?? ""} (${dash()?.account ?? ""})`}
                    </Text>
                    <Badge
                      label={dash()?.viaWebvpn ? "WebVPN 隧道" : "校内直连"}
                      variant={dash()?.viaWebvpn ? "primary" : "success"}
                    />
                  </View>
                  <Text class="text-xs text-muted-foreground">
                    {`${dash()?.packageName || "默认套餐"}${dash()?.flowRateLabel ? ` · 速率策略 ${dash()?.flowRateLabel}` : ""}`}
                  </Text>
                </View>

                <If
                  when={platform.desktop}
                  else={
                    <View class="w-full min-w-0 gap-2">
                      <If when={Boolean(caps()?.portalLogin)}>
                        <Button
                          size="md"
                          variant="primary"
                          class="w-full"
                          label="一键认证 Wi-Fi"
                          busy={isPortalBusy()}
                          onPress={() => void quickPortalAuth()}
                        >
                          <Icon name="wifi" size={15} tone="primary-foreground" />
                        </Button>
                      </If>
                      <View class="flex-row items-center gap-2 w-full min-w-0">
                        <Button
                          size="sm"
                          variant="outline"
                          class="flex-1 min-w-0"
                          label="切换账号"
                          testID="btn-open-switcher"
                          onPress={() => switcherOpen.set(true)}
                        >
                          <Icon name="users" size={14} tone="foreground" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          class="flex-1 min-w-0"
                          label="退出"
                          testID="btn-logout"
                          onPress={() => void logoutSession()}
                        >
                          <Icon name="log-out" size={14} tone="muted" />
                        </Button>
                      </View>
                    </View>
                  }
                >
                  <View class="flex-row flex-wrap items-center gap-2">
                    <If when={Boolean(caps()?.portalLogin)}>
                      <Button
                        size="sm"
                        variant="primary"
                        label="一键认证 Wi-Fi"
                        busy={isPortalBusy()}
                        onPress={() => void quickPortalAuth()}
                      >
                        <Icon name="wifi" size={14} tone="primary-foreground" />
                      </Button>
                    </If>
                    <Button
                      size="sm"
                      variant="outline"
                      label="切换账号"
                      testID="btn-open-switcher"
                      onPress={() => switcherOpen.set(true)}
                    >
                      <Icon name="users" size={14} tone="foreground" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      label="退出"
                      testID="btn-logout"
                      onPress={() => void logoutSession()}
                    >
                      <Icon name="log-out" size={14} tone="muted" />
                    </Button>
                  </View>
                </If>
              </View>
            </Card>

            {/* 3-Card KPI Row */}
            <View class={platform.desktop ? "flex-row flex-wrap gap-3" : "gap-3 w-full"}>
              <Card class={platform.desktop ? "flex-1 min-w-56" : "w-full"} title="剩余套餐流量">
                <View class="flex-row flex-wrap items-center gap-4">
                  <ProgressRing
                    progress={remainingRatio()}
                    label={`${Math.round(remainingRatio() * 100)}%`}
                    sublabel="剩余"
                    tone={remainingRatio() < 0.15 ? "warning" : "primary"}
                  />
                  <View class="flex-1 gap-1">
                    <Text class="text-xl font-bold text-foreground">
                      {formatFlowMb(dash()?.leftFlowMb ?? 0)}
                    </Text>
                    <Text class="text-xs text-muted-foreground">
                      {`已用 ${formatFlowMb(dash()?.usedFlowMb ?? 0)} / 共 ${formatFlowMb(dash()?.totalFlowMb ?? 0)}`}
                    </Text>
                  </View>
                </View>
              </Card>

              <Card class={platform.desktop ? "flex-1 min-w-56" : "w-full"} title="账户余额与有效期">
                <View class="gap-1.5">
                  <Text class="text-2xl font-bold text-foreground">
                    {`¥ ${(dash()?.leftMoney ?? 0).toFixed(2)}`}
                  </Text>
                  <Text class="text-xs text-muted-foreground">
                    {`套餐截止: ${dash()?.invalidDateLabel ? normalizeDateText(dash()!.invalidDateLabel) : "长期有效"}`}
                  </Text>
                  <If when={Boolean(activeProvider()?.billingTip)}>
                    <Text class="text-[11px] text-muted-foreground">
                      {activeProvider()?.billingTip}
                    </Text>
                  </If>
                </View>
              </Card>

              <Card
                class={platform.desktop ? "flex-1 min-w-56" : "w-full"}
                title="当前在线设备"
                headerRight={
                  <Button
                    size="sm"
                    variant="ghost"
                    label="MAC 管理"
                    onPress={() => navigateTo("devices")}
                  />
                }
              >
                <View class="gap-1.5">
                  <Text class="text-2xl font-bold text-foreground">
                    {`${dash()?.onlineDevices.length ?? 0} 台`}
                  </Text>
                  <Text class="text-xs text-muted-foreground">
                    支持在下方或设备页管理当前在线会话
                  </Text>
                </View>
              </Card>
            </View>

            <If when={Boolean(caps()?.onlineLogs)}>
              <Card title="今日已用流量">
                <View class="flex-row flex-wrap items-center gap-4">
                  <Text class="text-xl font-semibold text-foreground">
                    {dailyUsage() ? formatFlowMb(dailyUsage()!.total) : "—"}
                  </Text>
                  <Text class="text-sm text-muted-foreground">
                    {dailyUsage() ? `IPv4  ${formatFlowMb(dailyUsage()!.ipv4)}` : "IPv4  —"}
                  </Text>
                  <Text class="text-sm text-muted-foreground">
                    {dailyUsage() ? `IPv6  ${formatFlowMb(dailyUsage()!.ipv6)}` : "IPv6  —"}
                  </Text>
                </View>
                <Text class="text-xs text-muted-foreground">{usageStatus() || "按今日校园网连接流水统计"}</Text>
              </Card>
            </If>

            {/* Dual-Line Traffic Breakdown */}
            <Card title="本月双线流量明细">
              <View class={platform.desktop ? "flex-row flex-wrap gap-4" : "flex-row gap-2.5 w-full min-w-0"}>
                <View class={platform.desktop ? "flex-1 min-w-48 bg-muted/40 rounded-(--radius) p-3 gap-1" : "flex-1 min-w-0 bg-muted/40 rounded-(--radius) p-3 gap-1"}>
                  <Text class="text-xs font-medium text-muted-foreground">校内 / IPv4 流量</Text>
                  <Text class="text-sm font-semibold text-foreground">
                    {`下行 ${formatFlowMb(dash()?.internetDownMb ?? 0)}`}
                  </Text>
                  <Text class="text-xs text-muted-foreground">
                    {`上行 ${formatFlowMb(dash()?.internetUpMb ?? 0)}`}
                  </Text>
                </View>
                <View class={platform.desktop ? "flex-1 min-w-48 bg-muted/40 rounded-(--radius) p-3 gap-1" : "flex-1 min-w-0 bg-muted/40 rounded-(--radius) p-3 gap-1"}>
                  <Text class="text-xs font-medium text-muted-foreground">公网 / IPv6 流量</Text>
                  <Text class="text-sm font-semibold text-foreground">
                    {`下行 ${formatFlowMb(dash()?.chinanetDownMb ?? 0)}`}
                  </Text>
                  <Text class="text-xs text-muted-foreground">
                    {`上行 ${formatFlowMb(dash()?.chinanetUpMb ?? 0)}`}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Online Devices */}
            <If when={Boolean(caps()?.onlineDevices)}>
              <Card title="当前在线终端">
                <If
                  when={(dash()?.onlineDevices.length ?? 0) > 0}
                  else={
                    <EmptyState
                      icon="laptop"
                      title="暂无在线终端"
                      description="当前账号下没有活跃的在线会话。"
                    />
                  }
                >
                  <View class="gap-2">
                    <Each of={dash()?.onlineDevices ?? []}>
                      {(dev) => (
                        <View class="flex-row items-center justify-between gap-2 p-3 rounded-(--radius) border border-border bg-background/60 min-w-0">
                          <View class="flex-1 min-w-0 gap-0.5">
                            <View class="flex-row flex-wrap items-center gap-2">
                              <Text class="text-sm font-medium text-foreground shrink min-w-0">
                                {dev().hostName || dev().deviceType || dev().ip}
                              </Text>
                              <If when={Boolean(dev().deviceType)}>
                                <Badge label={dev().deviceType} variant="outline" />
                              </If>
                            </View>
                            <Text class="text-xs text-muted-foreground">
                              {`IP: ${dev().ip} · MAC: ${dev().mac || "--"} · 在线 ${formatDurationSec(dev().useTimeSec)}`}
                            </Text>
                          </View>

                          <If when={Boolean(caps()?.kickOffline)}>
                            <Button
                              size="sm"
                              variant="outline"
                              class="shrink-0"
                              label="踢下线"
                              onPress={async () => {
                                const ok = await confirmAlert({
                                  title: "踢出在线设备",
                                  description: `确定将设备 ${dev().ip} (${dev().mac || dev().sessionId}) 强制下线吗？`,
                                });
                                if (ok) {
                                  await kickOnlineDevice(dev().sessionId);
                                }
                              }}
                            />
                          </If>
                        </View>
                      )}
                    </Each>
                  </View>
                </If>
              </Card>
            </If>

            {/* Virtualized Recent Login History */}
            <Card title="近期登录记录">
              <If
                when={(dash()?.recentHistory.length ?? 0) > 0}
                else={
                  <EmptyState
                    icon="activity"
                    title="暂无近期登录记录"
                    description="自助服务未返回最近会话记录。"
                  />
                }
              >
                <If
                  when={platform.desktop}
                  else={
                    <View class="w-full min-w-0">
                      <Each of={dash()?.recentHistory ?? []}>
                        {(item) => (
                          <View class="py-2.5 px-1 border-b border-border flex-row items-center justify-between gap-3">
                            <View class="flex-1 min-w-0 gap-0.5">
                              <Text class="text-xs font-medium text-foreground">
                                {`${formatTimestampMs(item().loginTimeMs)} · ${item().ip}`}
                              </Text>
                              <Text class="text-[11px] text-muted-foreground">
                                {`${item().deviceType || "终端"} · MAC ${item().mac || "--"}`}
                              </Text>
                            </View>
                            <View class="items-end gap-0.5 shrink-0">
                              <Text class="text-xs font-semibold text-foreground">
                                {formatFlowMb(item().usedFlowMb)}
                              </Text>
                              <Text class="text-[11px] text-muted-foreground">
                                {`${item().durationMin.toFixed(0)} 分钟 · ¥${item().costMoney.toFixed(2)}`}
                              </Text>
                            </View>
                          </View>
                        )}
                      </Each>
                    </View>
                  }
                >
                  <List
                    each={dash()?.recentHistory ?? []}
                    keyExtractor={(item) => item.id}
                    class="h-64"
                  >
                    {(item) => (
                      <View class="py-2.5 px-1 border-b border-border flex-row items-center justify-between gap-3">
                        <View class="flex-1 min-w-0 gap-0.5">
                          <Text class="text-xs font-medium text-foreground">
                            {`${formatTimestampMs(item().loginTimeMs)} · ${item().ip}`}
                          </Text>
                          <Text class="text-[11px] text-muted-foreground">
                            {`${item().deviceType || "终端"} · MAC ${item().mac || "--"}`}
                          </Text>
                        </View>
                        <View class="items-end gap-0.5">
                          <Text class="text-xs font-semibold text-foreground">
                            {formatFlowMb(item().usedFlowMb)}
                          </Text>
                          <Text class="text-[11px] text-muted-foreground">
                            {`${item().durationMin.toFixed(0)} 分钟 · ¥${item().costMoney.toFixed(2)}`}
                          </Text>
                        </View>
                      </View>
                    )}
                  </List>
                </If>
              </If>
            </Card>
          </View>
        </If>

        <View class={platform.desktop ? "flex-row flex-wrap gap-2" : "flex-row gap-2 w-full min-w-0"}>
          <Button
            size="sm"
            variant="outline"
            class={platform.desktop ? "" : "flex-1 min-w-0"}
            label="查看账单统计"
            onPress={() => navigateTo("analytics")}
          />
          <Button
            size="sm"
            variant="outline"
            class={platform.desktop ? "" : "flex-1 min-w-0"}
            label="网络工具箱"
            onPress={() => navigateTo("tools")}
          />
        </View>

        <AccountSwitchModal
          open={switcherOpen()}
          onOpenChange={(open) => switcherOpen.set(open)}
        />
      </View>
    </Scroll>
  );
}
