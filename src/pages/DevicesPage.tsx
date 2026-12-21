import { Clipboard, Image, List, Scroll, Text, View, effect, platform, signal } from "nsh";
import type { JsBoundMac } from "camp-net-native";
import macOsIosGuideImg from "../../assets/guides/mac-macos-ios.png";
import androidGuideImg from "../../assets/guides/mac-android.png";
import windowsGuideImg from "../../assets/guides/mac-windows.png";
import { AuthRequiredBanner } from "../components/AuthRequiredBanner";
import {
  activeProvider,
  activeRoute,
  boundMacsState,
  isToolsLoading,
  loadBoundMacs,
  localMacsState,
  normalizeDateText,
  probeLocalNetworkMacs,
  renameBoundMac,
  sessionSnapshot,
  unbindBoundMac,
} from "../store";
import {
  Badge,
  Button,
  Card,
  Collapsible,
  Dialog,
  EmptyState,
  Icon,
  Input,
  confirmAlert,
  showToast,
  PageBottomInset,
} from "../ui";

function normalizeMacHex(mac: string): string {
  return mac.replace(/[:-]/g, "").trim().toUpperCase();
}

/**
 * Devices & MAC binding workspace handling auto-probed (default-collapsed) local NICs,
 * graceful mobile privacy fallback, bound MAC management, and illustrated OS guides.
 */
export function DevicesPage() {
  const bottomInset = PageBottomInset();
  const editingMac = signal<JsBoundMac | null>(null);
  const aliasInput = signal("");
  const localProbeOpen = signal(false);
  const guideMacOpen = signal(platform.os === "macos" || platform.os === "ios");
  const guideAndroidOpen = signal(platform.os === "android");
  const guideWindowsOpen = signal(platform.os === "windows");
  let loadedForAuth = false;

  const caps = () => activeProvider()?.capabilities;
  const authed = () => sessionSnapshot().authenticated;

  effect(() => {
    if (activeRoute() === "devices") {
      queueMicrotask(() => {
        if (activeRoute() === "devices") void probeLocalNetworkMacs();
      });
    }
  });

  effect(() => {
    if (activeRoute() !== "devices") {
      loadedForAuth = false;
      return;
    }
    const isAuthed = authed();
    if (isAuthed && !loadedForAuth) {
      loadedForAuth = true;
      if (caps()?.macManagement) {
        queueMicrotask(() => void loadBoundMacs());
      }
    } else if (!isAuthed) {
      loadedForAuth = false;
    }
  });

  const localMacSet = () => {
    const set = new Set<string>();
    for (const iface of localMacsState()?.interfaces ?? []) {
      const norm = normalizeMacHex(iface.mac);
      if (norm && norm !== "000000000000") {
        set.add(norm);
      }
    }
    return set;
  };

  const matchedCurrentMac = () => {
    const local = localMacSet();
    if (local.size === 0) {
      return null;
    }
    return boundMacsState().find((item) => local.has(normalizeMacHex(item.mac))) ?? null;
  };

  const isLocalMac = (mac: string) => localMacSet().has(normalizeMacHex(mac));
  const computerName = () => localMacsState()?.computerName ?? "";

  const copyMac = async (mac: string) => {
    await Clipboard.writeText(mac);
    showToast("已复制 MAC 地址", "success", mac);
  };

  const unbindCurrentDevice = async () => {
    const matched = matchedCurrentMac();
    if (!matched) {
      showToast(
        "未匹配到当前设备 MAC",
        "warning",
        "可能当前账号未在本机完成过无感知认证。",
      );
      return;
    }
    const ok = await confirmAlert({
      title: "一键解绑当前设备",
      description: `解绑 ${matched.mac} (${matched.alias || "当前设备"}) 会导致本机立即断网，确定继续吗？`,
    });
    if (ok) {
      await unbindBoundMac(matched.mac);
    }
  };

  return (
    <Scroll class="flex-1 bg-transparent" contentInset={{ bottom: bottomInset() }} testID="devices-page">
      <View class="p-4 gap-4 max-w-5xl w-full min-w-0 self-center">
        <If when={!authed()}>
          <AuthRequiredBanner scopeLabel="已绑定无感知认证设备与改名解绑" />
        </If>

        {/* Auto-probed Local Adapter Probe (Collapsed by default) */}
        <Collapsible
          open={localProbeOpen()}
          onOpenChange={(o) => localProbeOpen.set(o)}
          testID="collapsible-local-macs"
          title="当前设备 MAC 地址（仅供参考）"
          subtitle={
            localMacsState()?.supported === false
              ? "移动端系统限制读取硬件 MAC，请展开查看系统查询提示"
              : `已自动探测 ${localMacsState()?.interfaces.length ?? 0} 个本机网络接口（点击展开详情）`
          }
          headerRight={
            <View class="flex-row flex-wrap items-center gap-2">
              <If when={authed()}>
                <Badge
                  label={
                    matchedCurrentMac()
                      ? "当前设备已绑定"
                      : isToolsLoading()
                        ? "探测中"
                        : "当前设备未绑定"
                  }
                  variant={matchedCurrentMac() ? "success" : "outline"}
                />
              </If>
            </View>
          }
        >
          <If
            when={Boolean(localMacsState())}
            else={<Text class="text-xs text-muted-foreground">正在探测本机网络接口...</Text>}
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
                <Text class="text-xs text-muted-foreground">
                  提示：通常 macOS 上 "en0"、Windows 上 "WLAN" 为无线网卡。解绑当前在用网卡 MAC 将导致立即断网（相当于注销）。
                </Text>
                <Each of={localMacsState()?.interfaces ?? []}>
                  {(iface) => (
                    <View class="flex-row flex-wrap items-center justify-between gap-2 p-2.5 rounded-(--radius) border border-border bg-background/60">
                      <View class="flex-1 min-w-0 gap-0.5">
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
        </Collapsible>

        {/* Bound MAC Management */}
        <If when={Boolean(caps()?.macManagement)}>
          <Card
            title="已绑定无感知认证设备"
            description="与本机网卡 MAC 地址匹配的设备会高亮显示"
            headerRight={
              <View class="flex-row flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  label="一键解绑当前设备"
                  disabled={!authed()}
                  testID="btn-unbind-current"
                  onPress={() => void unbindCurrentDevice()}
                />
              </View>
            }
          >
            <If
              when={authed() && boundMacsState().length > 0}
              else={
                <EmptyState
                  icon="laptop"
                  title={authed() ? "暂无已绑定 MAC 设备" : "请先登录校园网自助服务"}
                  description={
                    authed()
                      ? "当前账号没有已绑定的无感知认证设备。"
                      : "登录后将自动拉取您名下所有已绑定的无感知认证设备。"
                  }
                />
              }
            >
              <If
                when={platform.desktop}
                else={
                  <View class="w-full min-w-0">
                    <Each of={boundMacsState()}>
                      {(item) => (
                        <View
                          class={`py-3 pr-2 border-b border-border flex-row flex-wrap items-center justify-between gap-2 ${
                            isLocalMac(item().mac) ? "bg-primary/15 border-l-4 border-l-primary pl-1" : "pl-2"
                          }`}
                        >
                          <View class="flex-1 min-w-0 gap-0.5">
                            <View class="flex-row flex-wrap items-center gap-2">
                              <Text class="text-sm font-medium text-foreground shrink min-w-0">
                                {item().alias || item().deviceType || item().mac}
                              </Text>
                              <Badge
                                label={item().online ? "在线" : "离线"}
                                variant={item().online ? "success" : "outline"}
                              />
                              <If when={isLocalMac(item().mac)}>
                                <Badge label="本机" variant="primary" />
                              </If>
                              <If when={item().isDumb}>
                                <Badge label="哑终端" variant="neutral" />
                              </If>
                            </View>
                            <Text class={isLocalMac(item().mac) ? "text-xs text-foreground" : "text-xs text-muted-foreground"}>
                              {`${item().mac} · 最近 IP ${item().lastIp || "--"} (${normalizeDateText(item().lastLogin) || "--"})`}
                            </Text>
                          </View>

                          <View class="flex-row items-center gap-1.5 shrink-0">
                            <If when={Boolean(caps()?.macRename)}>
                              <Button
                                size="sm"
                                variant="outline"
                                label="改名"
                                disabled={!authed()}
                                onPress={() => {
                                  const device = item();
                                  aliasInput.set(
                                    !device.alias.trim() && isLocalMac(device.mac) ? computerName() : device.alias,
                                  );
                                  editingMac.set(device);
                                }}
                              >
                                <Icon name="pencil" size={13} tone="foreground" />
                              </Button>
                            </If>
                            <Button
                              size="sm"
                              variant="ghost"
                              label="解绑"
                              disabled={!authed()}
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
                    </Each>
                  </View>
                }
              >
                <List
                  each={boundMacsState()}
                  keyExtractor={(item) => item.id}
                  class="h-72"
                >
                  {(item) => (
                    <View
                      class={`py-3 pr-2 border-b border-border flex-row flex-wrap items-center justify-between gap-2 ${
                        isLocalMac(item().mac) ? "bg-primary/15 border-l-4 border-l-primary pl-1" : "pl-2"
                      }`}
                    >
                      <View class="flex-1 min-w-52 max-w-full gap-0.5">
                        <View class="flex-row flex-wrap items-center gap-2">
                          <Text class="text-sm font-medium text-foreground">
                            {item().alias || item().deviceType || item().mac}
                          </Text>
                          <Badge
                            label={item().online ? "在线" : "离线"}
                            variant={item().online ? "success" : "outline"}
                          />
                          <If when={isLocalMac(item().mac)}>
                            <Badge label="本机" variant="primary" />
                          </If>
                          <If when={item().isDumb}>
                            <Badge label="哑终端" variant="neutral" />
                          </If>
                        </View>
                        <Text class={isLocalMac(item().mac) ? "text-xs text-foreground" : "text-xs text-muted-foreground"}>
                          {`${item().mac} · 最近 IP ${item().lastIp || "--"} (${normalizeDateText(item().lastLogin) || "--"})`}
                        </Text>
                      </View>

                      <View class="flex-row items-center gap-1.5">
                        <If when={Boolean(caps()?.macRename)}>
                          <Button
                            size="sm"
                            variant="outline"
                            label="改名"
                            disabled={!authed()}
                            onPress={() => {
                              const device = item();
                              aliasInput.set(
                                !device.alias.trim() && isLocalMac(device.mac) ? computerName() : device.alias,
                              );
                              editingMac.set(device);
                            }}
                          >
                            <Icon name="pencil" size={13} tone="foreground" />
                          </Button>
                        </If>
                        <Button
                          size="sm"
                          variant="ghost"
                          label="解绑"
                          disabled={!authed()}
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
            </If>
          </Card>
        </If>

        {/* Fixed MAC OS Guides with Illustrated Screenshots */}
        <Card
          title="各系统关闭随机 MAC 指南"
          description="开启随机/私有 MAC 会导致每次重连占用新的绑定名额甚至顶掉原有设备，建议对校园网 SSID 使用固定物理地址"
        >
          <View class="gap-2.5">
            <Collapsible
              open={guideMacOpen()}
              onOpenChange={(o) => guideMacOpen.set(o)}
              testID="guide-macos-ios"
              title="macOS / iOS 关闭私有 Wi-Fi 地址"
              subtitle="系统设置 → Wi-Fi → 校园网“详细信息…” → 将私有无线局域网地址设为“关闭”（或“固定”）"
            >
              <Image
                src={macOsIosGuideImg}
                class="w-full max-w-lg h-64 object-contain rounded-lg border border-border bg-muted/20"
              />
            </Collapsible>

            <Collapsible
              open={guideAndroidOpen()}
              onOpenChange={(o) => guideAndroidOpen.set(o)}
              testID="guide-android"
              title="安卓 / 鸿蒙设备固定 MAC 地址方法"
              subtitle="WLAN 详情 → 隐私 → 选择“使用设备 MAC 地址”而非随机 MAC"
            >
              <Image
                src={androidGuideImg}
                class="w-full max-w-sm h-72 object-contain rounded-lg border border-border bg-muted/20"
              />
            </Collapsible>

            <Collapsible
              open={guideWindowsOpen()}
              onOpenChange={(o) => guideWindowsOpen.set(o)}
              testID="guide-windows"
              title="Windows 设备固定 MAC 地址方法"
              subtitle="设置 → 网络和 Internet → WLAN → 校园网属性 → 随机硬件地址 → 关"
            >
              <Image
                src={windowsGuideImg}
                class="w-full max-w-lg h-64 object-contain rounded-lg border border-border bg-muted/20"
              />
            </Collapsible>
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
            <View class="flex-row flex-wrap gap-2">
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
          <If when={Boolean(computerName())}>
            <View class="flex-row flex-wrap items-center gap-2">
              <Text class="flex-1 min-w-32 text-xs text-muted-foreground">
                {aliasInput() === computerName() ? "已填入本机名称，保存后生效" : computerName()}
              </Text>
              <Button
                size="sm"
                variant="outline"
                label="使用本机名称"
                disabled={aliasInput() === computerName()}
                onPress={() => aliasInput.set(computerName())}
              />
            </View>
          </If>
        </Dialog>
      </View>
    </Scroll>
  );
}
