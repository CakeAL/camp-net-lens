import { appInfo, openUrl, signal } from "nsh";
import { checkForUpdate, downloadUpdate, installAndRestart, type AppUpdate } from "nsh/updater";
import {
  NetTools,
  ProviderStore,
  SyncTools,
  type JsAccountCredential,
  type JsAppSettings,
  type JsPkceAuthChallenge,
  type JsProviderSummary,
} from "camp-net-native";
import { applyAdaptiveTheme } from "../theme/themeEngine";
import { showToast } from "../ui";
import {
  activeProvider,
  loginCampusPortal,
  loginSelfService,
  probeCampusNetwork,
  sessionSnapshot,
  switchSessionProvider,
} from "./sessionStore";

export const PROJECT_REPOSITORY = "https://github.com/CakeAL/camp-net-lens";
export const PROJECT_RELEASES = `${PROJECT_REPOSITORY}/releases`;

const DEFAULT_SETTINGS: JsAppSettings = {
  activeProviderId: "ustb",
  accounts: [],
  activeAccountIndex: 0,
  ammeterNumber: "",
  appearance: "system",
  accentMode: "emerald",
  backgroundImagePath: "",
  backgroundOpacity: 0.25,
  backgroundBlur: 0,
  trayEnabled: false,
  widgetHours: 2,
  trayCards: ["remaining", "today", "ipv4", "ipv6", "balance", "electric"],
  trayPortalLogin: true,
  sidebarCollapsed: false,
  autoLoginPortal: false,
  autoLoginSelfService: false,
  useWebvpnFallback: true,
  windowVibrancy: true,
};

const settingsSignal = signal<JsAppSettings>(DEFAULT_SETTINGS);
const providersSignal = signal<JsProviderSummary[]>([]);
const pkceChallengeSignal = signal<JsPkceAuthChallenge | null>(null);
const updateInfoSignal = signal<AppUpdate | null>(null);
const updaterStatusSignal = signal("");
const updateCheckingSignal = signal(false);
const wallpaperSignal = signal<string | null>(null);
const wallpaperBusySignal = signal(false);

export function wallpaperSource(): string {
  const legacyPath = settingsSignal().backgroundImagePath;
  return wallpaperSignal() ?? (legacyPath.startsWith("blob:") ? "" : legacyPath);
}

export function wallpaperBusy(): boolean {
  return wallpaperBusySignal();
}

export async function changeWallpaper(pick: (() => Promise<File | undefined>) | null): Promise<void> {
  if (wallpaperBusySignal()) return;
  wallpaperBusySignal.set(true);
  try {
    if (pick) {
      const file = await pick();
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      wallpaperSignal.set(await SyncTools.saveWallpaper(bytes, null));
    } else {
      if (settingsSignal().backgroundImagePath && !await updateSettings({ backgroundImagePath: "" })) {
        return;
      }
      await SyncTools.clearWallpaper(null);
      wallpaperSignal.set(null);
    }
  } catch (err) {
    showToast(pick ? "设置壁纸失败" : "清除壁纸失败", "error", String(err));
  } finally {
    wallpaperBusySignal.set(false);
  }
}

export async function openSettingsDirectory(): Promise<void> {
  try {
    await SyncTools.openSettingsDirectory();
  } catch (err) {
    showToast("打开配置文件夹失败", "error", String(err));
  }
}

export function appSettings(): JsAppSettings {
  return settingsSignal();
}

export function providersList(): JsProviderSummary[] {
  return providersSignal();
}

export function pendingPkceChallenge(): JsPkceAuthChallenge | null {
  return pkceChallengeSignal();
}

export function availableUpdate(): AppUpdate | null {
  return updateInfoSignal();
}

export function updaterStatusText(): string {
  return updaterStatusSignal();
}

export function updateChecking(): boolean {
  return updateCheckingSignal();
}

export function activeAccount(): JsAccountCredential | null {
  const s = settingsSignal();
  if (s.accounts.length === 0) {
    return null;
  }
  return s.accounts[s.activeAccountIndex] ?? s.accounts[0] ?? null;
}

let startupAutoLoginAttempted = false;

async function runStartupAutoActions(): Promise<void> {
  if (startupAutoLoginAttempted) {
    return;
  }
  startupAutoLoginAttempted = true;
  const onCampus = await probeCampusNetwork();
  const acc = activeAccount();
  if (!acc) {
    return;
  }
  const cur = settingsSignal();
  const caps = activeProvider()?.capabilities;
  if (cur.autoLoginPortal && onCampus && caps?.portalLogin) {
    await loginCampusPortal(acc.username, acc.password);
  }
  if (cur.autoLoginSelfService && !sessionSnapshot().authenticated) {
    const viaWebvpn = !onCampus && cur.useWebvpnFallback && Boolean(caps?.webvpn);
    await loginSelfService(acc.username, acc.password, viaWebvpn);
  }
}

export async function bootstrapAppSettings(dataDir?: string): Promise<void> {
  wallpaperBusySignal.set(true);
  try {
    const [loaded, providers, sysAccent, wallpaper] = await Promise.all([
      SyncTools.loadSettings(dataDir ?? null),
      ProviderStore.listProviders(dataDir ?? null),
      NetTools.getSystemAccentColor().catch(() => ({
        supported: false,
        hex: "",
        source: "fallback",
      })),
      SyncTools.loadWallpaper(dataDir ?? null).catch(() => null),
    ]);
    const normalized: JsAppSettings = {
      ...loaded,
      activeProviderId: loaded.activeProviderId || providers[0]?.id || "ustb",
    };
    if (normalized.activeProviderId !== activeProvider()?.id) switchSessionProvider(normalized.activeProviderId);
    settingsSignal.set(normalized);
    wallpaperSignal.set(wallpaper);
    providersSignal.set(providers);
    applyAdaptiveTheme(normalized.appearance, normalized.accentMode, sysAccent);
  } catch {
    applyAdaptiveTheme("system", DEFAULT_SETTINGS.accentMode);
  } finally {
    wallpaperBusySignal.set(false);
  }
  void runStartupAutoActions();
}

let pendingSettingsSave = Promise.resolve();

export async function updateSettings(
  patch: Partial<JsAppSettings>,
  dataDir?: string,
): Promise<boolean> {
  const next: JsAppSettings = { ...settingsSignal(), ...patch };
  settingsSignal.set(next);
  const save = pendingSettingsSave.then(() => SyncTools.saveSettings(next, dataDir ?? null));
  pendingSettingsSave = save.catch(() => {});

  if (patch.appearance !== undefined || patch.accentMode !== undefined) {
    const sysAccent =
      next.accentMode === "system"
        ? await NetTools.getSystemAccentColor().catch(() => null)
        : null;
    const current = settingsSignal();
    if (current.appearance === next.appearance && current.accentMode === next.accentMode) {
      applyAdaptiveTheme(next.appearance, next.accentMode, sysAccent);
    }
  }

  try {
    await save;
    return true;
  } catch (err) {
    showToast("保存设置失败", "error", String(err));
    return false;
  }
}

export async function selectProvider(providerId: string): Promise<void> {
  switchSessionProvider(providerId);
  await updateSettings({ activeProviderId: providerId });
}

export async function saveOrUpdateAccount(cred: JsAccountCredential): Promise<void> {
  const current = settingsSignal();
  const existingIdx = current.accounts.findIndex((a) => a.username === cred.username);
  const nextAccounts =
    existingIdx >= 0
      ? current.accounts.map((a, idx) => (idx === existingIdx ? cred : a))
      : [...current.accounts, cred];
  const nextIdx = existingIdx >= 0 ? existingIdx : nextAccounts.length - 1;
  await updateSettings({ accounts: nextAccounts, activeAccountIndex: nextIdx });
}

export async function removeAccount(username: string): Promise<void> {
  const current = settingsSignal();
  const nextAccounts = current.accounts.filter((a) => a.username !== username);
  const activeUsername = current.accounts[current.activeAccountIndex]?.username;
  const retainedIndex = nextAccounts.findIndex((account) => account.username === activeUsername);
  const nextIdx = retainedIndex >= 0 ? retainedIndex : Math.min(current.activeAccountIndex, Math.max(0, nextAccounts.length - 1));
  await updateSettings({ accounts: nextAccounts, activeAccountIndex: nextIdx });
}

export async function importProviderConfig(rawToml: string): Promise<boolean> {
  try {
    const summary = await ProviderStore.importProviderToml(rawToml, null);
    const list = await ProviderStore.listProviders(null);
    providersSignal.set(list);
    await selectProvider(summary.id);
    showToast(`已导入并启用 ${summary.name}`, "success");
    return true;
  } catch (err) {
    showToast("导入配置失败", "error", String(err));
    return false;
  }
}

export async function removeCustomProvider(providerId: string): Promise<void> {
  try {
    await ProviderStore.removeProvider(providerId, null);
    const list = await ProviderStore.listProviders(null);
    providersSignal.set(list);
    if (settingsSignal().activeProviderId === providerId && list[0]) {
      await selectProvider(list[0].id);
    }
    showToast("已删除自定义高校配置", "info");
  } catch (err) {
    showToast("删除配置失败", "error", String(err));
  }
}

export async function importLegacyConfigJson(rawJson: string): Promise<boolean> {
  try {
    const merged = await SyncTools.importLegacyConfig(
      rawJson,
      settingsSignal().activeProviderId || "ustb",
      null,
    );
    settingsSignal.set(merged);
    showToast(`已从旧版导入 ${merged.accounts.length} 个账号`, "success");
    return true;
  } catch (err) {
    showToast("旧版配置解析失败", "error", String(err));
    return false;
  }
}

export function beginOneDriveChallenge(): JsPkceAuthChallenge {
  const challenge = SyncTools.onedriveBeginAuth();
  pkceChallengeSignal.set(challenge);
  return challenge;
}

export async function startOneDriveAuth(): Promise<void> {
  const challenge = beginOneDriveChallenge();
  await openUrl(challenge.authorizeUrl);
}

export async function uploadSettingsToOneDrive(codeOrUrl: string): Promise<boolean> {
  const ch = pkceChallengeSignal();
  if (!ch) {
    showToast("请先点击授权登录 OneDrive", "warning");
    return false;
  }
  try {
    await SyncTools.onedriveCompleteUpload(codeOrUrl, ch.codeVerifier, settingsSignal());
    pkceChallengeSignal.set(null);
    showToast("配置已同步上传至 OneDrive", "success");
    return true;
  } catch (err) {
    showToast("OneDrive 上传失败", "error", String(err));
    return false;
  }
}

export async function downloadSettingsFromOneDrive(codeOrUrl: string): Promise<boolean> {
  const ch = pkceChallengeSignal();
  if (!ch) {
    showToast("请先点击授权登录 OneDrive", "warning");
    return false;
  }
  try {
    const restored = await SyncTools.onedriveCompleteDownload(codeOrUrl, ch.codeVerifier, null);
    settingsSignal.set(restored);
    applyAdaptiveTheme(restored.appearance, restored.accentMode);
    pkceChallengeSignal.set(null);
    showToast("已从 OneDrive 恢复配置", "success");
    return true;
  } catch (err) {
    showToast("OneDrive 下载失败", "error", String(err));
    return false;
  }
}

export async function checkAppUpdate(automatic = false): Promise<void> {
  if (appInfo().development) {
    if (!automatic) await openUrl(PROJECT_RELEASES);
    return;
  }
  if (updateCheckingSignal()) return;
  updateCheckingSignal.set(true);
  try {
    if (!await SyncTools.recordUpdateCheck(!automatic, null)) return;
    updaterStatusSignal.set("正在检查更新…");
    const found = await checkForUpdate();
    updateInfoSignal.set(found);
    if (!found) {
      updaterStatusSignal.set("当前已是最新版本");
      if (!automatic) showToast("当前已是最新版本", "info");
    } else {
      updaterStatusSignal.set(`发现新版本 v${found.version}`);
      showToast(`发现新版本 v${found.version}`, "info");
    }
  } catch (err) {
    updaterStatusSignal.set(`检查更新失败：${String(err)}`);
  } finally {
    updateCheckingSignal.set(false);
  }
}

export async function downloadAndInstallAppUpdate(): Promise<void> {
  const found = updateInfoSignal();
  if (!found) {
    return;
  }
  if (!found.canInstall) {
    await openUrl(PROJECT_RELEASES);
    return;
  }
  try {
    await downloadUpdate((ev) => {
      const pct = ev.total ? Math.round((ev.received / ev.total) * 100) : 0;
      updaterStatusSignal.set(`正在下载更新 ${pct}%`);
    });
    updaterStatusSignal.set("下载完成，即将重启安装...");
    await installAndRestart();
  } catch (err) {
    updaterStatusSignal.set(`更新安装失败: ${String(err)}`);
    showToast("更新失败", "error", String(err));
  }
}
