import type { JsDashboardSummary, JsProviderSummary, JsSessionSnapshot } from "camp-net-native";

/** Credentials the tray uses for its automatic login. */
export interface TrayCredentials {
  username: string;
  password: string;
}

/** Session operations the menu-bar panel needs; supplied by the store in production and fakes in tests. */
export interface TraySessionPort {
  /** Current session mirror. */
  snapshot(): JsSessionSnapshot;
  /** Saved active account, or `null` when no usable credential exists. */
  account(): TrayCredentials | null;
  /** Capabilities of the currently selected provider. */
  capabilities(): JsProviderSummary["capabilities"] | null | undefined;
  /** Whether off-campus logins may fall back to WebVPN. */
  useWebvpnFallback(): boolean;
  /** Probes whether the self-service service is directly reachable. */
  probeCampus(): Promise<boolean>;
  /** Signs in to the self-service session. */
  login(username: string, password: string, viaWebvpn: boolean): Promise<JsDashboardSummary>;
  /** Re-reads dashboard data using the existing session. */
  refreshDashboard(): Promise<JsDashboardSummary>;
  /** Refreshes any following data after a dashboard update (today's usage). */
  afterDashboard(): Promise<void>;
}

/**
 * Restores the menu-bar data without requiring the main window: when the panel opens signed out,
 * it signs in with the saved active account (WebVPN falls back according to settings).
 * Returns the status message to show, or an empty string when another session update superseded it.
 */
export async function syncTraySession(port: TraySessionPort): Promise<string> {
  const initial = port.snapshot();
  try {
    const local = await port.probeCampus();
    const now = port.snapshot();
    if (now.loading || now.providerId !== initial.providerId) return "";
    const vpn = !local && port.useWebvpnFallback() && Boolean(port.capabilities()?.webvpn);
    const acc = port.account();
    const canLogin = Boolean(acc && acc.username === now.activeUsername && acc.password);
    if (!now.authenticated) {
      if (!acc?.username.trim() || !acc.password) return "请先在主窗口保存账号";
      const dashboard = await port.login(acc.username, acc.password, vpn);
      await port.afterDashboard();
      return dashboard.viaWebvpn ? "已自动登录 · WebVPN 隧道" : "已自动登录 · 校内直连";
    }
    const dashboard = vpn !== now.viaWebvpn && canLogin
      ? await port.login(acc!.username, acc!.password, vpn)
      : await port.refreshDashboard();
    await port.afterDashboard();
    return dashboard.viaWebvpn ? "WebVPN 隧道" : "校内直连";
  } catch (err) {
    const detail = String(err).replace(/^Error:\s*/, "");
    return initial.authenticated
      ? "刷新失败，请检查网络或重新登录"
      : `自动登录失败${detail ? `：${detail}` : ""}`;
  }
}
