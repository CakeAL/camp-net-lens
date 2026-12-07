import { Clipboard, Picker, Scroll, Text, View, openUrl, signal } from "nsh";
import { BridgeInfo, ProviderStore } from "camp-net-native";
import {
  ACCENT_PRESETS,
  accentModeSignal,
  appearanceSignal,
  systemAccentSignal,
} from "../theme/themeEngine";
import {
  activeProvider,
  appSettings,
  availableUpdate,
  checkAppUpdate,
  downloadAndInstallAppUpdate,
  downloadSettingsFromOneDrive,
  importLegacyConfigJson,
  importProviderConfig,
  navigateTo,
  pendingPkceChallenge,
  providersList,
  removeCustomProvider,
  selectProvider,
  startOneDriveAuth,
  updateSettings,
  updaterStatusText,
  uploadSettingsToOneDrive,
} from "../store";
import {
  Badge,
  Button,
  Card,
  Dialog,
  Icon,
  Input,
  SectionHeader,
  Select,
  Switch,
  confirmAlert,
  showToast,
} from "../ui";

/**
 * Settings workspace managing campus TOML providers, Proposal A + System Accent appearance,
 * legacy config migration, OneDrive PKCE backup, and NSH app updates.
 */
export function SettingsPage() {
  const importModalOpen = signal(false);
  const legacyModalOpen = signal(false);
  const tomlDraft = signal("");
  const tomlValidationNote = signal("");
  const legacyDraft = signal("");
  const oneDriveCodeInput = signal("");

  const pickTomlFile = async () => {
    try {
      const files = await Picker.pickFiles({ multiple: false });
      const first = files[0];
      if (first?.file) {
        const text = await first.file.text();
        tomlDraft.set(text);
        const summary = ProviderStore.validateProviderToml(text);
        tomlValidationNote.set(`校验通过：${summary.name} (${summary.id})`);
      }
    } catch (err) {
      tomlValidationNote.set(`校验失败：${String(err)}`);
    }
  };

  const pickLegacyFile = async () => {
    try {
      const files = await Picker.pickFiles({ multiple: false });
      const first = files[0];
      if (first?.file) {
        legacyDraft.set(await first.file.text());
      }
    } catch (err) {
      showToast("读取文件失败", "error", String(err));
    }
  };

  const pickWallpaper = async () => {
    try {
      const imgs = await Picker.pickImages({ multiple: false });
      const first = imgs[0];
      if (first?.file) {
        const objectUrl = URL.createObjectURL(first.file);
        await updateSettings({ backgroundImagePath: objectUrl });
        showToast("已应用会话壁纸预览", "success");
      }
    } catch (err) {
      showToast("选择图片失败", "error", String(err));
    }
  };

  const exportActiveToml = async () => {
    const pid = activeProvider()?.id ?? appSettings().activeProviderId;
    try {
      const toml = await ProviderStore.getProviderToml(pid, null);
      await Clipboard.writeText(toml);
      showToast("已复制当前高校配置 TOML", "success", pid);
    } catch (err) {
      showToast("导出配置失败", "error", String(err));
    }
  };

  return (
    <Scroll class="flex-1 bg-transparent" testID="settings-page">
      <View class="p-4 gap-4 max-w-5xl w-full self-center">
        <SectionHeader
          title="配置与主题中心"
          subtitle="声明式高校 TOML 管理、动态系统强调色适配、OneDrive PKCE 云同步与软件更新"
        />

        {/* Campus Provider Management */}
        <Card
          title="校园网配置（Providers）"
          description="所有高校域名、认证步骤与 WebVPN 参数均抽离于 TOML，支持热导入多校扩展"
          headerRight={
            <View class="flex-row flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                label="导出 TOML"
                onPress={() => void exportActiveToml()}
              >
                <Icon name="copy" size={13} tone="foreground" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                label="导入旧版 config.json"
                testID="btn-open-legacy-import"
                onPress={() => legacyModalOpen.set(true)}
              />
              <Button
                size="sm"
                label="导入高校配置"
                testID="btn-open-toml-import"
                onPress={() => importModalOpen.set(true)}
              >
                <Icon name="plus" size={14} tone="primary-foreground" />
              </Button>
            </View>
          }
        >
          <Select
            label="当前启用高校"
            value={appSettings().activeProviderId}
            onChange={(val) => {
              if (val) {
                void selectProvider(val);
              }
            }}
            items={providersList().map((p) => ({
              value: p.id,
              title: `${p.name} (${p.shortName})`,
            }))}
          />

          <View class="gap-2 pt-1">
            <Each of={providersList()}>
              {(p) => (
                <View class="flex-row items-center justify-between gap-2 p-2.5 rounded-(--radius) border border-border bg-muted/25">
                  <View class="flex-1 gap-0.5">
                    <View class="flex-row items-center gap-2">
                      <Text class="text-sm font-medium text-foreground">{p().name}</Text>
                      <Badge label={p().builtin ? "内置" : "自定义"} variant="outline" />
                    </View>
                    <Text class="text-xs text-muted-foreground">
                      {`ID: ${p().id} · 域名: ${p().campusDomain || "--"}`}
                    </Text>
                  </View>
                  <If when={!p().builtin}>
                    <Button
                      size="sm"
                      variant="ghost"
                      label="删除"
                      onPress={async () => {
                        const ok = await confirmAlert({
                          title: "删除自定义高校配置",
                          description: `确定删除 ${p().name} (${p().id}) 吗？`,
                        });
                        if (ok) {
                          await removeCustomProvider(p().id);
                        }
                      }}
                    >
                      <Icon name="trash-2" size={14} tone="destructive" />
                    </Button>
                  </If>
                </View>
              )}
            </Each>
          </View>
        </Card>

        {/* Appearance & System Accent Theme Studio */}
        <Card
          title="外观与系统强调色"
          description="基于方案 A（NSH Official Neutral）中性基底，叠加动态强调色自适应"
          headerRight={
            <Button
              size="sm"
              variant="outline"
              label="打开组件画廊"
              testID="btn-open-gallery"
              onPress={() => navigateTo("gallery")}
            >
              <Icon name="palette" size={14} tone="foreground" />
            </Button>
          }
        >
          <View class="gap-3">
            <View class="gap-1.5">
              <Text class="text-xs font-medium text-foreground">明暗模式</Text>
              <View class="flex-row flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={appearanceSignal() === "system" ? "primary" : "outline"}
                  label="跟随系统"
                  onPress={() => void updateSettings({ appearance: "system" })}
                >
                  <Icon
                    name="monitor"
                    size={14}
                    tone={appearanceSignal() === "system" ? "primary-foreground" : "foreground"}
                  />
                </Button>
                <Button
                  size="sm"
                  variant={appearanceSignal() === "light" ? "primary" : "outline"}
                  label="浅色模式"
                  onPress={() => void updateSettings({ appearance: "light" })}
                >
                  <Icon
                    name="sun"
                    size={14}
                    tone={appearanceSignal() === "light" ? "primary-foreground" : "foreground"}
                  />
                </Button>
                <Button
                  size="sm"
                  variant={appearanceSignal() === "dark" ? "primary" : "outline"}
                  label="深色模式"
                  onPress={() => void updateSettings({ appearance: "dark" })}
                >
                  <Icon
                    name="moon"
                    size={14}
                    tone={appearanceSignal() === "dark" ? "primary-foreground" : "foreground"}
                  />
                </Button>
              </View>
            </View>

            <View class="gap-1.5">
              <View class="flex-row items-center justify-between gap-2">
                <Text class="text-xs font-medium text-foreground">系统强调色适配</Text>
                <If when={systemAccentSignal().supported}>
                  <Badge
                    label={`OS 探测色 ${systemAccentSignal().hex}`}
                    variant="outline"
                  />
                </If>
              </View>
              <View class="flex-row flex-wrap gap-2">
                <Each of={[...ACCENT_PRESETS]}>
                  {(preset) => (
                    <Button
                      size="sm"
                      variant={accentModeSignal() === preset().id ? "primary" : "outline"}
                      label={preset().label}
                      testID={`accent-${preset().id}`}
                      onPress={() => void updateSettings({ accentMode: preset().id })}
                    />
                  )}
                </Each>
              </View>
            </View>

            <View class="border-t border-border pt-3 gap-2">
              <Text class="text-xs font-medium text-foreground">桌面壁纸与背景透明度</Text>
              <View class="flex-row flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" label="选择背景图" onPress={() => void pickWallpaper()} />
                <If when={Boolean(appSettings().backgroundImagePath)}>
                  <Button
                    size="sm"
                    variant="ghost"
                    label="清除壁纸"
                    onPress={() => void updateSettings({ backgroundImagePath: "" })}
                  />
                </If>
                <Text class="text-xs text-muted-foreground">
                  {`当前不透明度: ${Math.round(appSettings().backgroundOpacity * 100)}%`}
                </Text>
                <Button
                  size="sm"
                  variant="outline"
                  label="-5%"
                  onPress={() =>
                    void updateSettings({
                      backgroundOpacity: Math.max(0.05, appSettings().backgroundOpacity - 0.05),
                    })
                  }
                />
                <Button
                  size="sm"
                  variant="outline"
                  label="+5%"
                  onPress={() =>
                    void updateSettings({
                      backgroundOpacity: Math.min(0.85, appSettings().backgroundOpacity + 0.05),
                    })
                  }
                />
              </View>
            </View>

            <Switch
              label="自动回退 WebVPN"
              description="当校园直连认证不可达时允许优先建议 WebVPN 隧道"
              checked={appSettings().useWebvpnFallback}
              onChange={(checked) => void updateSettings({ useWebvpnFallback: checked })}
            />
          </View>
        </Card>

        {/* OneDrive PKCE Cloud Sync */}
        <Card
          title="OneDrive 云端配置同步"
          description="通过 OAuth2 PKCE 将账号配置加密同步至 OneDrive 应用专用目录（AppFolder）"
          headerRight={
            <Button
              size="sm"
              variant="outline"
              label="授权登录 OneDrive"
              onPress={() => void startOneDriveAuth()}
            >
              <Icon name="external-link" size={14} tone="foreground" />
            </Button>
          }
        >
          <Input
            label="授权回调 URL 或 code"
            placeholder="浏览器完成登录后，粘贴跳转后的网址或 code 参数"
            value={oneDriveCodeInput()}
            onChangeText={(v) => oneDriveCodeInput.set(v)}
          />
          <View class="flex-row flex-wrap items-center gap-2">
            <Button
              size="sm"
              label="上传至 OneDrive"
              disabled={!oneDriveCodeInput().trim() || !pendingPkceChallenge()}
              onPress={() => void uploadSettingsToOneDrive(oneDriveCodeInput())}
            >
              <Icon name="upload" size={14} tone="primary-foreground" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              label="从 OneDrive 恢复"
              disabled={!oneDriveCodeInput().trim() || !pendingPkceChallenge()}
              onPress={() => void downloadSettingsFromOneDrive(oneDriveCodeInput())}
            >
              <Icon name="download" size={14} tone="foreground" />
            </Button>
          </View>
        </Card>

        {/* Quick Links & Updater */}
        <Card
          title="应用更新与关于"
          description={`Camp Net Lens · 原生桥接 v${BridgeInfo.version()} · 基于 NSH Mixed Mode`}
          headerRight={
            <Button size="sm" variant="outline" label="检查更新" onPress={() => void checkAppUpdate()}>
              <Icon name="refresh-cw" size={14} tone="foreground" />
            </Button>
          }
        >
          <If when={Boolean(updaterStatusText())}>
            <View class="flex-row items-center justify-between gap-2">
              <Text class="text-xs text-muted-foreground">{updaterStatusText()}</Text>
              <If when={Boolean(availableUpdate())}>
                <Button
                  size="sm"
                  label={availableUpdate()?.canInstall ? "下载并安装" : "查看发布页"}
                  onPress={() => void downloadAndInstallAppUpdate()}
                />
              </If>
            </View>
          </If>

          <If when={(activeProvider()?.links.length ?? 0) > 0}>
            <View class="flex-row flex-wrap gap-2 pt-1">
              <Each of={activeProvider()?.links ?? []}>
                {(link) => (
                  <Button
                    size="sm"
                    variant="outline"
                    label={link().key}
                    onPress={() => void openUrl(link().url)}
                  >
                    <Icon name="external-link" size={12} tone="foreground" />
                  </Button>
                )}
              </Each>
            </View>
          </If>
        </Card>

        {/* Import Provider TOML Modal */}
        <Dialog
          open={importModalOpen()}
          title="导入高校声明式 TOML 配置"
          description="可直接选择本地 .toml 文件或粘贴完整配置文本"
          onOpenChange={(open) => importModalOpen.set(open)}
          footer={
            <View class="flex-row gap-2">
              <Button variant="outline" label="选择文件" onPress={() => void pickTomlFile()} />
              <Button
                label="校验并导入"
                disabled={!tomlDraft().trim()}
                onPress={async () => {
                  const ok = await importProviderConfig(tomlDraft());
                  if (ok) {
                    tomlDraft.set("");
                    tomlValidationNote.set("");
                    importModalOpen.set(false);
                  }
                }}
              />
            </View>
          }
        >
          <View class="gap-2">
            <Input
              label="TOML 配置内容"
              placeholder="[meta] ..."
              multiline={true}
              value={tomlDraft()}
              onChangeText={(v) => tomlDraft.set(v)}
            />
            <If when={Boolean(tomlValidationNote())}>
              <Text class="text-xs text-muted-foreground">{tomlValidationNote()}</Text>
            </If>
          </View>
        </Dialog>

        {/* Import Legacy config.json Modal */}
        <Dialog
          open={legacyModalOpen()}
          title="导入旧版 ustb-wifi-tools 配置"
          description="将自动迁移旧版保存的多账号凭据、电表号与外观参数"
          onOpenChange={(open) => legacyModalOpen.set(open)}
          footer={
            <View class="flex-row gap-2">
              <Button variant="outline" label="选择 config.json" onPress={() => void pickLegacyFile()} />
              <Button
                label="立即迁移"
                disabled={!legacyDraft().trim()}
                onPress={async () => {
                  const ok = await importLegacyConfigJson(legacyDraft());
                  if (ok) {
                    legacyDraft.set("");
                    legacyModalOpen.set(false);
                  }
                }}
              />
            </View>
          }
        >
          <Input
            label="config.json 内容"
            placeholder='{"account": [["20200001", "password"]]}'
            multiline={true}
            value={legacyDraft()}
            onChangeText={(v) => legacyDraft.set(v)}
          />
        </Dialog>
      </View>
    </Scroll>
  );
}
