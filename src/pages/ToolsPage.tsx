import { Clipboard, Scroll, Text, View, WebView, openUrl, platform, signal } from "nsh";
import {
  activeProvider,
  convertFromWebVpnUrl,
  convertToWebVpnUrl,
  ipLocationState,
  isToolsLoading,
  lookupIpGeo,
  probePublicIps,
  publicIpState,
  webvpnResultState,
} from "../store";
import { Badge, Button, Card, EmptyState, Icon, Input, PageBottomInset, SectionHeader, showToast } from "../ui";

/**
 * Network diagnostic & utility toolbox covering campus Speedtest targets,
 * dual-stack public IP probing, IP geolocation lookup, and WebVPN URL translation.
 */
export function ToolsPage() {
  const bottomInset = PageBottomInset();
  const provider = () => activeProvider();
  const caps = () => provider()?.capabilities;

  const selectedSiteUrl = signal(provider()?.speedtestSites[0]?.url ?? "");
  const showWebView = signal(false);
  const webViewCapable = signal(false);
  const geoIpInput = signal("");
  const vpnUrlInput = signal("");

  void WebView.available()
    .then((ok) => webViewCapable.set(ok))
    .catch(() => webViewCapable.set(false));

  // Automatically probe dual-stack public IPv4/IPv6 when entering ToolsPage.
  if (!publicIpState().ipv4 && !publicIpState().ipv6 && !isToolsLoading()) {
    void probePublicIps();
  }

  const copyText = async (value: string, label: string) => {
    if (!value) {
      return;
    }
    await Clipboard.writeText(value);
    showToast(`已复制${label}`, "success", value);
  };

  const sites = () => provider()?.speedtestSites ?? [];
  const activeSiteUrl = () => selectedSiteUrl() || sites()[0]?.url || "";

  return (
    <Scroll class="flex-1 bg-transparent" contentInset={{ bottom: bottomInset() }} testID="tools-page">
      <View class="p-4 gap-4 max-w-5xl w-full min-w-0 self-center">
        <SectionHeader
          title="网络工具箱"
          subtitle="校园测速站、双栈公网 IP 探测、归属地查询与 WebVPN 网址双向转换"
        />

        {/* Dual-Stack IP & Geolocation */}
        <View class={platform.desktop ? "flex-row flex-wrap gap-4" : "gap-4"}>
          <Card
            class={platform.desktop ? "flex-1 min-w-72" : "w-full"}
            title="双栈公网 IP 探测"
            description="同步检测当前网络出口的 IPv4 与 IPv6 地址"
            headerRight={
              <Button
                size="sm"
                label="立即探测"
                busy={isToolsLoading()}
                testID="btn-probe-ip"
                onPress={() => void probePublicIps()}
              >
                <Icon name="globe" size={14} tone="primary-foreground" />
              </Button>
            }
          >
            <View class="gap-2.5">
              <View
                role="button"
                focusable={Boolean(publicIpState().ipv4)}
                onPress={() => void copyText(publicIpState().ipv4, " IPv4")}
                class="p-3 rounded-(--radius) border border-border bg-muted/30 flex-row flex-wrap items-center justify-between gap-2 hover:bg-accent/50"
              >
                <View class="flex-1 min-w-0 gap-0.5">
                  <Text class="text-xs text-muted-foreground">公网 IPv4（点击复制）</Text>
                  <Text class="text-sm font-medium text-foreground">
                    {publicIpState().ipv4 || (isToolsLoading() ? "正在探测..." : "未探测到 IPv4 出口")}
                  </Text>
                </View>
                <If when={Boolean(publicIpState().ipv4)}>
                  <View class="flex-row gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      accessibilityLabel="复制 IPv4"
                      onPress={() => void copyText(publicIpState().ipv4, " IPv4")}
                    >
                      <Icon name="copy" size={14} tone="muted" />
                    </Button>
                    <If when={Boolean(caps()?.ipGeo)}>
                      <Button
                        size="sm"
                        variant="outline"
                        label="查归属"
                        onPress={() => {
                          geoIpInput.set(publicIpState().ipv4);
                          void lookupIpGeo(publicIpState().ipv4);
                        }}
                      />
                    </If>
                  </View>
                </If>
              </View>

              <View
                role="button"
                focusable={Boolean(publicIpState().ipv6)}
                onPress={() => void copyText(publicIpState().ipv6, " IPv6")}
                class="p-3 rounded-(--radius) border border-border bg-muted/30 flex-row flex-wrap items-center justify-between gap-2 hover:bg-accent/50"
              >
                <View class="flex-1 min-w-0 gap-0.5">
                  <Text class="text-xs text-muted-foreground">公网 IPv6（点击复制）</Text>
                  <Text class="text-sm font-medium text-foreground">
                    {publicIpState().ipv6 || (isToolsLoading() ? "正在探测..." : "未探测到 IPv6 出口")}
                  </Text>
                </View>
                <If when={Boolean(publicIpState().ipv6)}>
                  <View class="flex-row gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      accessibilityLabel="复制 IPv6"
                      onPress={() => void copyText(publicIpState().ipv6, " IPv6")}
                    >
                      <Icon name="copy" size={14} tone="muted" />
                    </Button>
                    <If when={Boolean(caps()?.ipGeo)}>
                      <Button
                        size="sm"
                        variant="outline"
                        label="查归属"
                        onPress={() => {
                          geoIpInput.set(publicIpState().ipv6);
                          void lookupIpGeo(publicIpState().ipv6);
                        }}
                      />
                    </If>
                  </View>
                </If>
              </View>
            </View>
          </Card>

          <If when={Boolean(caps()?.ipGeo)}>
            <Card
              class={platform.desktop ? "flex-1 min-w-72" : "w-full"}
              title="IP 归属地查询"
              description="查询任意 IPv4 / IPv6 所属国家、地区与运营商"
            >
              <View class="flex-row items-end gap-2">
                <Input
                  label="目标 IP"
                  placeholder="例如 202.112.0.1 或公网地址"
                  value={geoIpInput()}
                  onChangeText={(v) => geoIpInput.set(v)}
                  onSubmitEditing={() => void lookupIpGeo(geoIpInput())}
                  class="flex-1 min-w-0"
                />
                <Button
                  label="查询"
                  busy={isToolsLoading()}
                  onPress={() => void lookupIpGeo(geoIpInput())}
                >
                  <Icon name="search" size={14} tone="primary-foreground" />
                </Button>
              </View>

              <If
                when={Boolean(ipLocationState())}
                else={
                  <EmptyState
                    icon="globe"
                    title="等待查询"
                    description="输入 IP 或从左侧探测结果点击“查归属”。"
                  />
                }
              >
                <View class="p-3 rounded-(--radius) border border-border bg-muted/30 gap-1">
                  <Text class="text-xs font-medium text-foreground">
                    {ipLocationState()?.summary ?? ""}
                  </Text>
                  <Text class="text-[11px] text-muted-foreground">
                    {`IP: ${ipLocationState()?.ip || geoIpInput()} · 运营商: ${ipLocationState()?.isp || "--"}`}
                  </Text>
                </View>
              </If>
            </Card>
          </If>
        </View>

        {/* WebVPN Bi-directional Translator */}
        <If when={Boolean(caps()?.webvpnTranslator)}>
          <Card
            title="WebVPN 网址双向转换器"
            description="支持校内内网链接加密为校外 WebVPN 链接，或将 WebVPN 密文链接还原为原始地址"
          >
            <Input
              label="原始 URL / WebVPN URL"
              placeholder="输入 http://... 或 WebVPN 密文 URL"
              value={vpnUrlInput()}
              testID="input-webvpn-url"
              onChangeText={(v) => vpnUrlInput.set(v)}
            />

            <View class="flex-row flex-wrap gap-2">
              <Button
                label="编码为 WebVPN 链接"
                testID="btn-webvpn-encode"
                onPress={() => convertToWebVpnUrl(vpnUrlInput())}
              >
                <Icon name="lock" size={14} tone="primary-foreground" />
              </Button>
              <Button
                variant="outline"
                label="还原为校内原址"
                testID="btn-webvpn-decode"
                onPress={() => convertFromWebVpnUrl(vpnUrlInput())}
              >
                <Icon name="unlock" size={14} tone="foreground" />
              </Button>
            </View>

            <If when={Boolean(webvpnResultState())}>
              <View class="p-3 rounded-(--radius) border border-border bg-muted/40 gap-2">
                <Text class="text-xs font-medium text-muted-foreground">转换结果</Text>
                <Text class="text-xs text-foreground" testID="webvpn-output">
                  {webvpnResultState()}
                </Text>
                <View class="flex-row flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    label="复制结果"
                    onPress={() => void copyText(webvpnResultState(), "转换链接")}
                  >
                    <Icon name="copy" size={13} tone="foreground" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    label="打开链接"
                    onPress={() => void openUrl(webvpnResultState())}
                  >
                    <Icon name="external-link" size={13} tone="foreground" />
                  </Button>
                </View>
              </View>
            </If>
          </Card>
        </If>

        {/* Speedtest Center */}
        <If when={Boolean(caps()?.speedTest) && sites().length > 0}>
          <Card
            title="高校网络测速站点"
            description="选择内置高校测速点：支持原生内嵌浏览器测速或跳转系统默认浏览器"
            headerRight={
              <View class="flex-row flex-wrap gap-2">
                <If when={webViewCapable()}>
                  <Button
                    size="sm"
                    variant={showWebView() ? "secondary" : "outline"}
                    label={showWebView() ? "隐藏内嵌视图" : "内嵌测速"}
                    onPress={() => showWebView.set(!showWebView())}
                  />
                </If>
                <Button
                  size="sm"
                  label="浏览器打开"
                  onPress={() => void openUrl(activeSiteUrl())}
                >
                  <Icon name="external-link" size={14} tone="primary-foreground" />
                </Button>
              </View>
            }
          >
            <View class="flex-row flex-wrap gap-2">
              <Each of={sites()}>
                {(site) => (
                  <Button
                    size="sm"
                    variant={activeSiteUrl() === site().url ? "primary" : "outline"}
                    onPress={() => selectedSiteUrl.set(site().url)}
                  >
                    <View class="flex-row items-center gap-1.5">
                      <Text
                        class={
                          activeSiteUrl() === site().url
                            ? "text-xs font-medium text-primary-foreground"
                            : "text-xs font-medium text-foreground"
                        }
                      >
                        {site().name}
                      </Text>
                      <Badge
                        label={site().networkType}
                        variant={activeSiteUrl() === site().url ? "neutral" : "outline"}
                      />
                    </View>
                  </Button>
                )}
              </Each>
            </View>

            <If when={showWebView() && webViewCapable() && Boolean(activeSiteUrl())}>
              <WebView
                src={activeSiteUrl()}
                class="h-96 rounded-(--radius) border border-border"
                onError={(e) => {
                  showToast("内嵌测速页加载失败", "warning", e.message);
                }}
              />
            </If>
          </Card>
        </If>
      </View>
    </Scroll>
  );
}
