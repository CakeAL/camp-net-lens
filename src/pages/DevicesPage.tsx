import { Clipboard, List, Scroll, Text, View, openUrl, signal } from "nsh";
import type { JsBoundMac } from "camp-net-native";
import {
  activeProvider,
  boundMacsState,
  isAnalyticsLoading,
  isToolsLoading,
  loadBoundMacs,
  localMacsState,
  probeLocalNetworkMacs,
  renameBoundMac,
  sessionSnapshot,
  unbindBoundMac,
} from "../store";
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Icon,
  Input,
  SectionHeader,
  confirmAlert,
  showToast,
} from "../ui";

const OS_MAC_GUIDES = [
  {
    id: "macos",
    title: "macOS 关闭私有 Wi-Fi 地址",
    steps: "系统设置 → Wi-Fi → 校园网“详细信息…” → 私有 Wi-Fi 地址设为“固定”或“关闭”。",
  },
  {
    id: "windows",
    title: "Windows 固定无线网卡 MAC",
    steps: "设置 → 网络和 Internet → WLAN → 校园网属性 → 随机硬件地址设为“关”。",
  },
  {
    id: "ios",
    title: "iOS / iPadOS 关闭随机 MAC",
    steps: "设置 → 无线局域网 → 点击校园网右侧 (i) → 关闭“私有无线局域网地址”（或选“固定”）。",
  },
  {
    id: "android",
    title: "Android 切换为设备 MAC",
    steps: "系统设置 → WLAN → 校园网详情 → 隐私 → 选择“使用设备 MAC”而非随机 MAC。",
  },
] as const;

/**
 * Devices & MAC binding workspace handling desktop NIC MAC probing,
 * graceful mobile privacy fallback, alias renaming, and MAC unbinding.
 */
export function DevicesPage() {
  const editingMac = signal<JsBoundMac | null>(null);
  const aliasInput = signal("");

  const caps = () => activeProvider()?.capabilities;
  const authed = () => sessionSnapshot().authenticated;

  const copyMac = async (mac: string) => {
    await Clipboard.writeText(mac);
    showToast("已复制 MAC 地址", "success", mac);
  };

  return (
    <Scroll class="flex-1 bg-transparent" testID="devices-page">
      <View class="p-4 gap-4 max-w-5xl w-full self-center">
        <SectionHeader
          title="设备与 MAC 地址管理"
          subtitle="本机网卡硬件探测、自助服务已绑定终端维护与系统防随机 MAC 指南"
        />

        {/* Local Adapter Probe */}
        <Card
          title="本机网卡 MAC 探测"
          description="桌面端可直接枚举本机网络适配器；移动端受系统隐私策略保护提供手动指引"
          headerRight={
            <Button
              size="sm"
              variant="outline"
              label="探测本机网卡"
              busy={isToolsLoading()}
              testID="btn-probe-local-macs"
              onPress={() => void probeLocalNetworkMacs()}
            >
              <Icon name="search" size={14} tone="foreground" />
            </Button>
          }
        >
          <If
            when={Boolean(localMacsState())}
            else={
              <EmptyState
                icon="laptop"
                title="点击右上角探测本机物理地址"
                description="快速复制电脑有线或无线网卡 MAC，便于填写无感知认证绑定。"
              />
            }
          >
            <If
              when={Boolean(localMacsState()?.supported)}
              else={
                <View class="bg-muted/50 border border-border rounded-(--radius) p-3 gap-1">
                  <Text class="text-sm font-medium text-foreground">移动端无法直接读取本机 MAC</Text>
                  <Text class="text-xs text-muted-foreground">
                    {localMacsState()?.reason ?? "请在系统 Wi-Fi 详情页查看当前设备 MAC。"}
                  </Text>
                </View>
              }
            >
              <View class="gap-2">
                <Each of={localMacsState()?.interfaces ?? []}>
                  {(iface) => (
                    <View class="flex-row flex-wrap items-center justify-between gap-2 p-3 rounded-(--radius) border border-border bg-background/60">
                      <View class="flex-1 gap-0.5">
                        <Text class="text-sm font-medium text-foreground">{iface().name}</Text>
                        <Text class="text-xs text-muted-foreground">
                          {`MAC: ${iface().mac || "--"} · IP: ${iface().ips.join(", ") || "--"}`}
                        </Text>
                      </View>
                      <If when={Boolean(iface().mac)}>
                        <Button
                          size="sm"
                          variant="outline"
                          label="复制 MAC"
                          onPress={() => void copyMac(iface().mac)}
                        >
                          <Icon name="copy" size={14} tone="foreground" />
                        </Button>
                      </If>
                    </View>
                  )}
                </Each>
              </View>
            </If>
          </If>
        </Card>

        {/* Bound MAC Management */}
        <If when={Boolean(caps()?.macManagement)}>
          <Card
            title="已绑定无感知认证设备"
            description="支持修改终端备注与解绑失效的随机 MAC"
            headerRight={
              <Button
                size="sm"
                label="刷新列表"
                busy={isAnalyticsLoading()}
                disabled={!authed()}
                testID="btn-refresh-macs"
                onPress={() => void loadBoundMacs()}
              >
                <Icon name="refresh-cw" size={14} tone="primary-foreground" />
              </Button>
            }
          >
            <If
              when={boundMacsState().length > 0}
              else={
                <EmptyState
                  icon="laptop"
                  title={authed() ? "暂无已绑定 MAC 设备" : "请先登录校园网自助服务"}
                  description="点击右上角刷新列表以拉取自助服务后台已绑定的终端。"
                />
              }
            >
              <List
                each={boundMacsState()}
                keyExtractor={(item) => item.id}
                class="h-72"
              >
                {(item) => (
                  <View class="py-3 px-1 border-b border-border flex-row flex-wrap items-center justify-between gap-2">
                    <View class="flex-1 min-w-52 gap-0.5">
                      <View class="flex-row items-center gap-2">
                        <Text class="text-sm font-medium text-foreground">
                          {item().alias || item().deviceType || item().mac}
                        </Text>
                        <Badge
                          label={item().online ? "在线" : "离线"}
                          variant={item().online ? "success" : "outline"}
                        />
                        <If when={item().isDumb}>
                          <Badge label="哑终端" variant="neutral" />
                        </If>
                      </View>
                      <Text class="text-xs text-muted-foreground">
                        {`${item().mac} · 最近 IP ${item().lastIp || "--"} (${item().lastLogin || "--"})`}
                      </Text>
                    </View>

                    <View class="flex-row items-center gap-1.5">
                      <If when={Boolean(caps()?.macRename)}>
                        <Button
                          size="sm"
                          variant="outline"
                          label="改名"
                          onPress={() => {
                            editingMac.set(item());
                            aliasInput.set(item().alias);
                          }}
                        >
                          <Icon name="pencil" size={13} tone="foreground" />
                        </Button>
                      </If>
                      <Button
                        size="sm"
                        variant="ghost"
                        label="解绑"
                        onPress={async () => {
                          const ok = await confirmAlert({
                            title: "解绑设备 MAC",
                            description: `确定解绑 ${item().mac} (${item().alias || "未命名"}) 吗？`,
                          });
                          if (ok) {
                            await unbindBoundMac(item().mac);
                          }
                        }}
                      >
                        <Icon name="trash-2" size={13} tone="destructive" />
                      </Button>
                    </View>
                  </View>
                )}
              </List>
            </If>
          </Card>
        </If>

        {/* Fixed MAC OS Guides */}
        <Card
          title="各系统关闭随机 MAC 指南"
          description="开启随机/私有 MAC 会导致每次重连占用新的绑定名额，建议对校园网 SSID 使用固定物理地址"
          headerRight={
            <Button
              size="sm"
              variant="outline"
              label="常见教程"
              onPress={() => void openUrl("https://www.bilibili.com/video/av792486473/")}
            >
              <Icon name="external-link" size={14} tone="foreground" />
            </Button>
          }
        >
          <View class="gap-2.5">
            <Each of={[...OS_MAC_GUIDES]}>
              {(guide) => (
                <View class="p-3 rounded-(--radius) border border-border bg-muted/30 gap-1">
                  <Text class="text-sm font-medium text-foreground">{guide().title}</Text>
                  <Text class="text-xs text-muted-foreground">{guide().steps}</Text>
                </View>
              )}
            </Each>
          </View>
        </Card>

        <Dialog
          open={editingMac() !== null}
          title="修改设备别名"
          description={`MAC 地址：${editingMac()?.mac ?? ""}`}
          onOpenChange={(open) => {
            if (!open) {
              editingMac.set(null);
            }
          }}
          footer={
            <View class="flex-row gap-2">
              <Button variant="outline" label="取消" onPress={() => editingMac.set(null)} />
              <Button
                label="保存"
                onPress={async () => {
                  const target = editingMac();
                  if (!target) {
                    return;
                  }
                  const ok = await renameBoundMac(target.mac, aliasInput().trim());
                  if (ok) {
                    editingMac.set(null);
                  }
                }}
              />
            </View>
          }
        >
          <Input
            label="终端备注名称"
            placeholder="例如：主力 MacBook Pro"
            value={aliasInput()}
            onChangeText={(v) => aliasInput.set(v)}
          />
        </Dialog>
      </View>
    </Scroll>
  );
}
