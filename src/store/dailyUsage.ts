import { effect, lifecycle, network, signal, untracked, wakeCount } from "nsh";
import type { JsOnlineLogPage } from "camp-net-native";
import { todayLocalIso } from "./analyticsStore";
import { activeProvider, ensureSession, registerLogoutHook, sessionSnapshot } from "./sessionStore";

interface DailyUsage {
  key: string;
  ipv4: number;
  ipv6: number;
  total: number;
}

const usage = signal<DailyUsage | null>(null);
const status = signal("");
let pending: { key: string; request: Promise<void> } | undefined;

function identity() {
  const s = sessionSnapshot();
  return s.authenticated && activeProvider()?.capabilities.onlineLogs
    ? JSON.stringify([s.providerId, s.activeUsername, todayLocalIso()])
    : "";
}

registerLogoutHook(() => {
  pending = undefined;
  usage.set(null);
  status.set("");
});

export function dailyUsage() {
  return usage()?.key === identity() ? usage() : null;
}

export function usageStatus() {
  return status();
}

export function trafficTotals(page: Pick<JsOnlineLogPage,
  "ipv4DownMb" | "ipv4UpMb" | "ipv6DownMb" | "ipv6UpMb" | "totalFlowMb"
>) {
  return {
    ipv4: page.ipv4DownMb + page.ipv4UpMb,
    ipv6: page.ipv6DownMb + page.ipv6UpMb,
    total: page.totalFlowMb,
  };
}

export function refreshDailyUsage(): Promise<void> {
  const key = identity();
  if (!key) return Promise.resolve();
  if (pending?.key === key) return pending.request;
  const today = todayLocalIso();
  status.set("正在读取今日流水");
  const request = ensureSession().fetchOnlineLogs(today, today).then(page => {
    if (pending?.request !== request || identity() !== key) return;
    usage.set({ key, ...trafficTotals(page) });
    status.set("");
  }).catch(() => {
    if (pending?.request === request) status.set("今日流水暂不可用");
  }).finally(() => {
    if (pending?.request === request) pending = undefined;
  });
  pending = { key, request };
  return request;
}

export function watchDailyUsage() {
  effect(() => {
    wakeCount();
    if (!identity() || !network().online) return;
    // An active dashboard refresh publishes twice. Wait for the final snapshot.
    if (sessionSnapshot().loading) return;
    const read = () => { void refreshDailyUsage(); };
    if (lifecycle() === "active") untracked(read);
    const timer = setInterval(read, 15 * 60 * 1000);
    return () => clearInterval(timer);
  });
}

/** Formats traffic in MB into readable GB or MB string. */
export function formatFlowMb(mb: number): string {
  if (!Number.isFinite(mb) || mb <= 0) {
    return "0 MB";
  }
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${mb.toFixed(0)} MB`;
}
