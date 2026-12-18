import { signal } from "nsh";
import {
  CampusSession,
  type JsDashboardSummary,
  type JsPortalLoginResult,
  type JsProviderSummary,
  type JsSessionSnapshot,
} from "camp-net-native";
import { showToast } from "../ui";

const EMPTY_SNAPSHOT: JsSessionSnapshot = {
  authenticated: false,
  loading: false,
  viaWebvpn: false,
  providerId: "ustb",
  activeUsername: "",
  lastError: null,
  dashboard: null,
};

let sessionInstance: CampusSession | null = null;
let unlistenState: (() => void) | null = null;

const snapshotSignal = signal<JsSessionSnapshot>(EMPTY_SNAPSHOT);
const activeProviderSignal = signal<JsProviderSummary | null>(null);
const portalBusySignal = signal(false);
const campusReachableSignal = signal<boolean | null>(null);
const campusProbingSignal = signal(false);
const logoutHooks: Array<() => void> = [];

export function registerLogoutHook(fn: () => void): void {
  if (!logoutHooks.includes(fn)) {
    logoutHooks.push(fn);
  }
}

function runLogoutHooks(): void {
  for (const fn of logoutHooks) {
    fn();
  }
}

export function ensureSession(providerId?: string, dataDir?: string): CampusSession {
  if (!sessionInstance) {
    sessionInstance = new CampusSession(providerId ?? null, dataDir ?? null);
    const initial = sessionInstance.getSnapshot();
    snapshotSignal.set(initial);
    activeProviderSignal.set(sessionInstance.activeProviderSummary());
    // `onStateChange` immediately posts the snapshot we just read; skip that duplicate so session
    // creation does not re-write the mirrors (and clear caches) from inside the root render.
    let skipInitialNotification = true;
    unlistenState = sessionInstance.onStateChange((snap) => {
      if (skipInitialNotification) {
        skipInitialNotification = false;
        return;
      }
      snapshotSignal.set(snap);
      if (!snap.authenticated && !snap.loading) {
        runLogoutHooks();
      }
    });
    if (!initial.authenticated) {
      queueMicrotask(runLogoutHooks);
    }
  }
  return sessionInstance;
}

export function disposeSessionStore(): void {
  if (unlistenState) {
    unlistenState();
    unlistenState = null;
  }
  if (sessionInstance) {
    sessionInstance.dispose();
    sessionInstance = null;
  }
  snapshotSignal.set(EMPTY_SNAPSHOT);
  activeProviderSignal.set(null);
  campusReachableSignal.set(null);
  campusProbingSignal.set(false);
  runLogoutHooks();
}

export function sessionSnapshot(): JsSessionSnapshot {
  return snapshotSignal();
}

export function activeProvider(): JsProviderSummary | null {
  return activeProviderSignal();
}

export function isPortalBusy(): boolean {
  return portalBusySignal();
}

export function campusReachable(): boolean | null {
  return campusReachableSignal();
}

export function isCampusProbing(): boolean {
  return campusProbingSignal();
}

export async function probeCampusNetwork(): Promise<boolean> {
  const s = ensureSession();
  campusProbingSignal.set(true);
  try {
    const ok = await s.checkCampusReachable();
    campusReachableSignal.set(ok);
    return ok;
  } catch {
    campusReachableSignal.set(false);
    return false;
  } finally {
    campusProbingSignal.set(false);
  }
}

export function switchSessionProvider(providerId: string): JsProviderSummary | null {
  const s = ensureSession();
  try {
    const summary = s.setProvider(providerId);
    activeProviderSignal.set(summary);
    runLogoutHooks();
    showToast(`已切换高校配置：${summary.name}`, "info");
    return summary;
  } catch (err) {
    showToast("切换配置失败", "error", String(err));
    return null;
  }
}

export async function loginSelfService(
  username: string,
  password: string,
  viaWebvpn: boolean,
): Promise<JsDashboardSummary | null> {
  const s = ensureSession();
  try {
    const dash = await s.login(username, password, viaWebvpn);
    showToast(viaWebvpn ? "WebVPN 登录成功" : "校园网账号登录成功", "success");
    return dash;
  } catch (err) {
    showToast("登录失败", "error", String(err));
    return null;
  }
}

/** Outcome of a campus Wi-Fi Portal authentication attempt, including the native error text. */
export interface CampusWifiAuthOutcome {
  /** Native result when the request settled, otherwise `null`. */
  result: JsPortalLoginResult | null;
  /** User-facing native error message when the request failed, otherwise `null`. */
  error: string | null;
}

/** Runs Portal authentication once and reports its outcome without showing a global toast. */
export async function authenticateCampusWifi(
  username: string,
  password: string,
): Promise<CampusWifiAuthOutcome> {
  const s = ensureSession();
  portalBusySignal.set(true);
  try {
    const result = await s.portalLogin(username, password);
    return { result, error: null };
  } catch (err) {
    return { result: null, error: String(err) };
  } finally {
    portalBusySignal.set(false);
  }
}

export async function loginCampusPortal(
  username: string,
  password: string,
): Promise<JsPortalLoginResult | null> {
  const outcome = await authenticateCampusWifi(username, password);
  const res = outcome.result;
  if (!res) {
    showToast("Wi-Fi 认证未通过", "error", outcome.error ?? undefined);
    return null;
  }
  showToast(
    res.message || (res.success ? "校园网 Wi-Fi 认证成功" : "校园网 Wi-Fi 认证未通过"),
    res.success ? "success" : "error",
    res.viaIpv6 ? `IPv6 隧道认证 · 第 ${res.attempts} 次尝试` : `直连认证 · 第 ${res.attempts} 次尝试`,
  );
  return res;
}

export async function refreshDashboard(): Promise<JsDashboardSummary | null> {
  const s = ensureSession();
  try {
    return await s.refreshDashboard();
  } catch (err) {
    showToast("刷新状态失败", "error", String(err));
    return null;
  }
}

export async function kickOnlineDevice(sessionId: string): Promise<boolean> {
  const s = ensureSession();
  try {
    await s.kickDevice(sessionId);
    showToast("设备已下线", "success");
    return true;
  } catch (err) {
    showToast("踢出设备失败", "error", String(err));
    return false;
  }
}

export async function logoutSession(): Promise<void> {
  const s = ensureSession();
  await s.logout();
  runLogoutHooks();
  showToast("已退出登录", "info");
}
