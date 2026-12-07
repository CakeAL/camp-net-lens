import { Image, Scroll, Text, View, appInfo, openUrl, platform, signal } from "nsh";
import { BridgeInfo } from "camp-net-native";
import wechatRewardImg from "../../assets/qr_code/wechat_reward_code.jpg";
import rednoteImg from "../../assets/qr_code/rednote.jpg";
import bilibiliImg from "../../assets/qr_code/bilibili.jpg";
import frequentDisconnectImg from "../../assets/guides/frequent-disconnect.jpg";
import {
  PROJECT_RELEASES,
  PROJECT_REPOSITORY,
  activeProvider,
  availableUpdate,
  checkAppUpdate,
  downloadAndInstallAppUpdate,
  navigateTo,
  updateChecking,
  updaterStatusText,
} from "../store";
import { Button, Card, Collapsible, Icon, SectionHeader } from "../ui";

const LINK_LABELS: Record<string, string> = {
  change_password: "修改校园网密码",
  official_guide: "官方使用说明",
  portal_login_page: "校园网登录页 (login.ustb.edu.cn)",
  portal_logout_page: "校园网注销页 (202.204.48.66)",
  v6_notice: "USTB-V6 接入说明",
};

/**
 * About, sponsorship QR codes, social platforms, and campus troubleshooting tips page
 * combining Lumen Frame's clean layout with full `ustb-wifi-tools` guide content.
 */
export function AboutPage() {
  const wechatOpen = signal(false);
  const rednoteOpen = signal(false);
  const bilibiliOpen = signal(false);
  const disconnectTipOpen = signal(false);

  const info = appInfo();
  const provider = () => activeProvider();

  return (
    <Scroll
      class="flex-1 min-w-0 bg-transparent"
      testID="about-page"
      horizontal={false}
      zoomable={false}
      bounces={platform.desktop}
    >
      <View class="p-4 gap-4 max-w-4xl w-full min-w-0 self-center">
        <SectionHeader
          title="关于 CampNetLens"
          subtitle={`版本 ${info.version ?? "2.0.0"} · 原生桥接 v${BridgeInfo.version()} · NSH 跨平台重构版`}
        />

        {/* App Overview & Updater */}
        <Card
          title="CampNetLens"
          description="更方便地获取 USTB 及多高校校园网每日使用统计、查询双栈流量、管理设备 MAC 与校外 WebVPN 接入，数据仅在本地或您授权的 OneDrive 存储。"
        >
          <View class="gap-2">
            <Button
              variant="outline"
              label="检查更新"
              testID="btn-about-check-update"
              busy={updateChecking()}
              class="w-full"
              onPress={() => void checkAppUpdate()}
            >
              <Icon name="refresh-cw" size={14} tone="foreground" />
            </Button>
            <Text class="text-xs text-muted-foreground">默认每 7 天自动检查更新。</Text>

            <If when={Boolean(updaterStatusText())}>
              <View class="flex-row flex-wrap items-center justify-between gap-2 px-1">
                <Text class="max-w-full text-xs text-muted-foreground" accessibilityLiveRegion="polite">
                  {updaterStatusText()}
                </Text>
                <If when={Boolean(availableUpdate())}>
                  <Button
                    size="sm"
                    label={availableUpdate()?.canInstall ? "下载并安装" : "查看发布页"}
                    onPress={() => void downloadAndInstallAppUpdate()}
                  />
                </If>
              </View>
            </If>
          </View>
        </Card>

        {/* Wishlist & Open Source */}
        <Card
          title="许愿池与开源仓库"
          description="许愿新功能或反馈 Bug，欢迎前往 GitHub 提交 Issue、Star 或 Pull Request"
        >
          <View class="flex-row flex-wrap gap-2">
            <Button
              variant="outline"
              label="前往 GitHub Issues"
              class={platform.desktop ? "flex-1 min-w-44" : "w-full"}
              onPress={() => void openUrl(`${PROJECT_REPOSITORY}/issues`)}
            >
              <Icon name="external-link" size={14} tone="foreground" />
            </Button>
            <Button
              variant="outline"
              label="查看源代码仓库"
              class={platform.desktop ? "flex-1 min-w-44" : "w-full"}
              onPress={() => void openUrl(PROJECT_REPOSITORY)}
            >
              <Icon name="github" size={14} tone="foreground" />
            </Button>
          </View>
        </Card>

        {/* Sponsor QR (Collapsed by default matching Lumen Frame reference) */}
        <Card
          title="赞助"
          description="如果觉得这个软件帮助了您许多，可以请作者喝杯咖啡："
        >
          <Collapsible
            variant="button"
            open={wechatOpen()}
            onOpenChange={(o) => wechatOpen.set(o)}
            testID="collapsible-qr-wechat"
            title="WeChat 赞赏码"
          >
            <View class="items-center gap-2 pt-1">
              <Image
                src={wechatRewardImg}
                class="w-56 h-56 max-w-full object-contain rounded-lg border border-border bg-card"
              />
            </View>
          </Collapsible>
        </Card>

        {/* Social Platforms & Author Info (Collapsed by default) */}
        <Card
          title="关注我的社交平台"
          description="作者：CakeAL — 一个来自 USTB 计院物联网工程的老东西"
        >
          <View class="flex-row flex-wrap gap-2 pb-1">
            <Button
              size="sm"
              variant="outline"
              label="Bilibili 主页"
              onPress={() => void openUrl("https://space.bilibili.com/13161874")}
            >
              <Icon name="external-link" size={13} tone="foreground" />
            </Button>
          </View>

          <Collapsible
            variant="button"
            open={rednoteOpen()}
            onOpenChange={(o) => rednoteOpen.set(o)}
            testID="collapsible-qr-rednote"
            title="小红书"
          >
            <View class="items-center gap-2 pt-1">
              <Image
                src={rednoteImg}
                class="w-56 h-64 max-w-full object-contain rounded-lg border border-border bg-card"
              />
            </View>
          </Collapsible>

          <Collapsible
            variant="button"
            open={bilibiliOpen()}
            onOpenChange={(o) => bilibiliOpen.set(o)}
            testID="collapsible-qr-bilibili"
            title="Bilibili"
          >
            <View class="items-center gap-2 pt-1">
              <Image
                src={bilibiliImg}
                class="w-56 h-64 max-w-full object-contain rounded-lg border border-border bg-card"
              />
            </View>
          </Collapsible>
        </Card>

        {/* Campus Tips & Troubleshooting */}
        <Card title="学校给你的 TIPS">
          <Collapsible
            open={disconnectTipOpen()}
            onOpenChange={(o) => disconnectTipOpen.set(o)}
            testID="collapsible-disconnect-tip"
            title="校园网老是要重新登录 / 频繁掉线？"
            subtitle="通常由设备启用了随机/私有 Wi-Fi MAC 地址导致，展开查看官方说明与排查入口"
          >
            <View class="gap-2 pt-1">
              <Image
                src={frequentDisconnectImg}
                class="w-full max-w-lg h-64 object-contain rounded-lg border border-border bg-muted/20"
              />
              <View class="flex-row flex-wrap items-center justify-between gap-2">
                <Text class="max-w-full text-xs text-muted-foreground">
                  参考“设备与 MAC”页中的各系统关闭随机 MAC 图文指南。
                </Text>
                <Button
                  size="sm"
                  variant="outline"
                  label="前往设备与 MAC 页"
                  onPress={() => navigateTo("devices")}
                />
              </View>
            </View>
          </Collapsible>

          <If when={(provider()?.links.length ?? 0) > 0}>
            <View class="flex-row flex-wrap gap-2 pt-1">
              <Each of={provider()?.links ?? []}>
                {(link) => (
                  <Button
                    size="sm"
                    variant="outline"
                    label={LINK_LABELS[link().key] ?? link().key}
                    onPress={() => void openUrl(link().url)}
                  >
                    <Icon name="external-link" size={12} tone="foreground" />
                  </Button>
                )}
              </Each>
            </View>
          </If>
        </Card>

        {/* Radius Timeout Troubleshooting */}
        <Card title="校园网 Radius 超时可能解决方法">
          <View class="gap-1.5">
            <Text class="text-xs text-muted-foreground">
              0. 点击总览页的“一键认证校园网 Wi-Fi”功能，或尝试手动打开 login.ustb.edu.cn 登录。
            </Text>
            <Text class="text-xs text-muted-foreground">
              1. 不要在注销页直接重新登录，请先在系统 Wi-Fi 中“忽略此网络”，关闭再重开 Wi-Fi 后重新连接以弹出认证页。
            </Text>
            <Text class="text-xs text-muted-foreground">
              2. 暂时关闭系统代理或 VPN 软件后，再重新执行上述步骤。
            </Text>
            <Text class="text-xs text-muted-foreground">
              3. 如仍持续超时，可尝试重启设备网络服务或重启电脑（提示：Portal 页面上显示的学号本身也可点击查看详情）。
            </Text>
          </View>
          <View class="flex-row flex-wrap gap-2 pt-1">
            <Button
              size="sm"
              variant="outline"
              label="打开校园网注销页"
              onPress={() => void openUrl("http://202.204.48.66/")}
            >
              <Icon name="external-link" size={12} tone="foreground" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              label="打开校园网认证页"
              onPress={() => void openUrl("http://login.ustb.edu.cn/")}
            >
              <Icon name="external-link" size={12} tone="foreground" />
            </Button>
          </View>
        </Card>

        {/* IPv6 Data-Saving Tips */}
        <Card title="给校园网省流方法（偏向使用 IPv6）">
          <View class="gap-1.5">
            <Text class="text-xs text-muted-foreground">
              1. 设置支持 IPv6 的 DNS 服务器，确保 ipv6-test 通过（一般现代浏览器默认优先走 IPv6）。
            </Text>
            <Text class="text-xs text-muted-foreground">
              2. Steam 下载可结合社区 IPv6 代理工具优先分流至 IPv6 通道。
            </Text>
            <Text class="text-xs text-muted-foreground">
              3. 软件源与系统镜像尽量选用支持双栈/IPv6 的高校镜像站（如清华大学开源镜像站 mirrors6）。
            </Text>
            <Text class="text-xs text-muted-foreground">
              4. 大型安装包与科研工具优先使用支持 IPv6 的高校校内/教育网分发节点。
            </Text>
            <Text class="text-xs text-muted-foreground">
              5. 有条件时可优先借助支持 IPv6 出口的自建服务降低 IPv4 计费下行消耗。
            </Text>
          </View>
        </Card>

        {/* Version History & Copyright */}
        <Card title="软件版本与版权声明">
          <View class={platform.desktop ? "flex-row flex-wrap items-center justify-between gap-2" : "items-start gap-2"}>
            <Text class="max-w-full text-xs text-muted-foreground">
              {`当前版本 v${info.version ?? "2.0.0"} · Copyright © 2025-2026 CakeAL All Rights Reserved`}
            </Text>
            <Button
              size="sm"
              variant="ghost"
              label="历史更新记录 (CHANGELOG)"
              onPress={() =>
                void openUrl(PROJECT_RELEASES)
              }
            >
              <Icon name="external-link" size={12} tone="muted" />
            </Button>
          </View>
        </Card>
      </View>
    </Scroll>
  );
}
