import { describe, expect, test } from "nsh/test";
import type { JsDashboardSummary, JsProviderSummary, JsSessionSnapshot } from "camp-net-native";
import { syncTraySession, type TrayCredentials, type TraySessionPort } from "./traySession";

function dashboard(viaWebvpn: boolean): JsDashboardSummary {
  return {
    account: "20200001",
    userName: "Tester",
    packageName: "默认套餐",
    leftFlowMb: 1024,
    totalFlowMb: 4096,
    usedFlowMb: 3072,
    leftMoney: 12.5,
    invalidDateLabel: "",
    internetDownMb: 0,
    internetUpMb: 0,
    chinanetDownMb: 0,
    chinanetUpMb: 0,
    flowRateLabel: "",
    viaWebvpn,
    onlineDevices: [],
    recentHistory: [],
  };
}

function snapshot(authenticated: boolean, viaWebvpn = false): JsSessionSnapshot {
  return {
    authenticated,
    loading: false,
    viaWebvpn,
    providerId: "ustb",
    activeUsername: authenticated ? "20200001" : "",
    lastError: null,
    dashboard: authenticated ? dashboard(viaWebvpn) : null,
  };
}

interface Setup {
  authenticated?: boolean;
  viaWebvpn?: boolean;
  local?: boolean;
  account?: TrayCredentials | null;
  webvpn?: boolean;
  fallback?: boolean;
  loginError?: string;
  loginErrorsByVpn?: Partial<Record<"direct" | "vpn", string>>;
  refreshError?: string;
}

function setup(options: Setup = {}) {
  let snap = snapshot(options.authenticated ?? false, options.viaWebvpn ?? false);
  const calls: string[] = [];
  let after = 0;
  const port: TraySessionPort = {
    snapshot: () => snap,
    account: () => options.account === undefined
      ? { username: "20200001", password: "pw" }
      : options.account,
    capabilities: () => ({ webvpn: options.webvpn ?? true } as unknown as JsProviderSummary["capabilities"]),
    useWebvpnFallback: () => options.fallback ?? true,
    probeCampus: async () => options.local ?? true,
    login: async (username, password, viaWebvpn) => {
      calls.push(`login:${username}:${password}:${viaWebvpn}`);
      const scopedError = options.loginErrorsByVpn?.[viaWebvpn ? "vpn" : "direct"];
      if (scopedError) throw new Error(scopedError);
      if (options.loginError) throw new Error(options.loginError);
      snap = {
        ...snap,
        authenticated: true,
        activeUsername: username,
        viaWebvpn,
        dashboard: dashboard(viaWebvpn),
      };
      return snap.dashboard!;
    },
    refreshDashboard: async () => {
      calls.push("refresh");
      if (options.refreshError) throw new Error(options.refreshError);
      return snap.dashboard ?? dashboard(false);
    },
    afterDashboard: async () => {
      after += 1;
    },
  };
  return { port, calls, get after() { return after; }, get snap() { return snap; } };
}

describe("menu-bar tray session restore", () => {
  test("signs in with the saved active account when the panel opens signed out", async () => {
    const s = setup({ local: true });
    const message = await syncTraySession(s.port);
    expect(message).toBe("已自动登录 · 校内直连");
    expect(s.calls).toEqual(["login:20200001:pw:false"]);
    expect(s.after).toBe(1);
    expect(s.snap.authenticated).toBe(true);
    expect(s.snap.dashboard?.leftFlowMb).toBe(1024);
  });

  test("uses WebVPN for the automatic sign-in when the campus service is unreachable", async () => {
    const s = setup({ local: false });
    const message = await syncTraySession(s.port);
    expect(message).toBe("已自动登录 · WebVPN 隧道");
    expect(s.calls).toEqual(["login:20200001:pw:true"]);
  });

  test("only refreshes the dashboard when the existing session already matches the network", async () => {
    const s = setup({ authenticated: true, local: true });
    const message = await syncTraySession(s.port);
    expect(message).toBe("校内直连");
    expect(s.calls).toEqual(["refresh"]);
    expect(s.after).toBe(1);
  });

  test("signs in again when an existing direct session needs the WebVPN path", async () => {
    const s = setup({ authenticated: true, local: false });
    const message = await syncTraySession(s.port);
    expect(message).toBe("WebVPN 隧道");
    expect(s.calls).toEqual(["login:20200001:pw:true"]);
  });

  test("asks for a saved account instead of trying without credentials", async () => {
    const s = setup({ account: null });
    const message = await syncTraySession(s.port);
    expect(message).toBe("请先在主窗口保存账号");
    expect(s.calls).toEqual([]);
    expect(s.after).toBe(0);
  });

  test("reports the native login error when automatic sign-in fails", async () => {
    const s = setup({ loginError: "账号或密码出现错误！" });
    const message = await syncTraySession(s.port);
    expect(message).toBe("自动登录失败：账号或密码出现错误！");
    expect(s.after).toBe(0);
  });

  test("automatically signs in again when refreshing an expired session fails", async () => {
    const s = setup({ authenticated: true, local: true, refreshError: "session expired" });
    const message = await syncTraySession(s.port);
    expect(message).toBe("已自动重连 · 校内直连");
    expect(s.calls).toEqual(["refresh", "login:20200001:pw:false"]);
    expect(s.after).toBe(1);
  });

  test("falls back to WebVPN when direct relogin fails after session expiry", async () => {
    const s = setup({
      authenticated: true,
      local: true,
      refreshError: "parse error",
      loginErrorsByVpn: { direct: "network error" },
    });
    const message = await syncTraySession(s.port);
    expect(message).toBe("已自动重连 · WebVPN 隧道");
    expect(s.calls).toEqual([
      "refresh",
      "login:20200001:pw:false",
      "login:20200001:pw:true",
    ]);
    expect(s.after).toBe(1);
  });
});
