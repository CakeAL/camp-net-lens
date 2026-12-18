import { effect, lifecycle, network, signal, untracked, wakeCount } from "nsh";
import {
  SyncTools,
  type JsBoundMac,
  type JsElectricLedger,
  type JsOnlineLogPage,
  type JsYearlyBill,
} from "camp-net-native";
import { showToast, type HeatmapCellDatum } from "../ui";
import { appSettings } from "./settingsStore";
import { activeProvider, ensureSession, registerLogoutHook } from "./sessionStore";

const yearlyBillSignal = signal<JsYearlyBill | null>(null);
const onlineLogsSignal = signal<JsOnlineLogPage | null>(null);
const monthlyLogsSignal = signal<JsOnlineLogPage | null>(null);
const electricLedgerSignal = signal<JsElectricLedger | null>(null);
const boundMacsSignal = signal<JsBoundMac[]>([]);
const analyticsLoadingSignal = signal(false);

export function clearAnalyticsCache(): void {
  yearlyBillSignal.set(null);
  onlineLogsSignal.set(null);
  monthlyLogsSignal.set(null);
  boundMacsSignal.set([]);
}

registerLogoutHook(clearAnalyticsCache);

/** Formats a local `Date` as `YYYY-MM-DD`. */
export function formatLocalDateIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Returns today's local date (`YYYY-MM-DD`). */
export function todayLocalIso(): string {
  return formatLocalDateIso(new Date());
}

/** Formats epoch milliseconds in local `HH:mm:ss`, or empty string when unset. */
export function formatLocalTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return "";
  }
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) {
    return "";
  }
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

/** Formats epoch milliseconds in local `YYYY-MM-DD HH:mm:ss`, or `"--"` when unset. */
export function formatLocalDateTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return "--";
  }
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) {
    return "--";
  }
  return `${formatLocalDateIso(d)} ${formatLocalTime(ms)}`;
}

/** Normalizes any `YYYY/M/D`, `YYYY.M.D`, or unpadded `YYYY-M-D` substrings to `YYYY-MM-DD`. */
export function normalizeDateText(raw: string): string {
  if (!raw) {
    return "";
  }
  return raw.replace(
    /\b(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})\b/g,
    (_m, y: string, m: string, d: string) =>
      `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
  );
}

/** Returns a local date `days` days ago (`YYYY-MM-DD`). */
export function daysAgoLocalIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return formatLocalDateIso(d);
}

/** Returns start/end ISO dates and layout metadata for a 1-based month. */
export function monthBounds(
  year: number,
  month1Based: number,
): { start: string; end: string; daysInMonth: number; firstWeekday: number } {
  const first = new Date(year, month1Based - 1, 1);
  const last = new Date(year, month1Based, 0);
  return {
    start: formatLocalDateIso(first),
    end: formatLocalDateIso(last),
    daysInMonth: last.getDate(),
    firstWeekday: first.getDay(),
  };
}

export type MonthlyMetricKey =
  | "ipv4_down"
  | "ipv4_up"
  | "ipv6_down"
  | "ipv6_up"
  | "ipv4"
  | "ipv6"
  | "all"
  | "used_duration"
  | "cost";

export const MONTHLY_METRIC_OPTIONS: ReadonlyArray<{ value: MonthlyMetricKey; title: string }> = [
  { value: "ipv4_down", title: "IPv4 下行（校园网只计费这个）" },
  { value: "ipv4_up", title: "IPv4 上行" },
  { value: "ipv6_down", title: "IPv6 下行" },
  { value: "ipv6_up", title: "IPv6 上行" },
  { value: "ipv4", title: "IPv4 上下行" },
  { value: "ipv6", title: "IPv6 上下行" },
  { value: "all", title: "当天总共流量（含 IPv4 / IPv6 上下行）" },
  { value: "used_duration", title: "使用时长" },
  { value: "cost", title: "花费" },
];

export interface DailyBucket {
  day: number;
  dateIso: string;
  ipv4DownMb: number;
  ipv4UpMb: number;
  ipv6DownMb: number;
  ipv6UpMb: number;
  totalFlowMb: number;
  durationMin: number;
  costMoney: number;
}

/**
 * Aggregates monthly `JsOnlineLogPage` entries into per-day buckets by `logoutTimeMs`
 * (matching campus self-service portal billing day cutoff).
 */
export function aggregateDailyBuckets(
  page: JsOnlineLogPage | null,
  year: number,
  month1Based: number,
): DailyBucket[] {
  const { daysInMonth } = monthBounds(year, month1Based);
  const buckets: DailyBucket[] = Array.from({ length: daysInMonth }, (_, idx) => {
    const day = idx + 1;
    return {
      day,
      dateIso: `${year}-${String(month1Based).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      ipv4DownMb: 0,
      ipv4UpMb: 0,
      ipv6DownMb: 0,
      ipv6UpMb: 0,
      totalFlowMb: 0,
      durationMin: 0,
      costMoney: 0,
    };
  });

  if (!page) {
    return buckets;
  }

  for (const entry of page.entries) {
    const ts = entry.logoutTimeMs || entry.loginTimeMs;
    if (!ts) {
      continue;
    }
    const dt = new Date(ts);
    if (dt.getFullYear() !== year || dt.getMonth() + 1 !== month1Based) {
      continue;
    }
    const target = buckets[dt.getDate() - 1];
    if (!target) {
      continue;
    }
    target.ipv4DownMb += entry.ipv4DownMb;
    target.ipv4UpMb += entry.ipv4UpMb;
    target.ipv6DownMb += entry.ipv6DownMb;
    target.ipv6UpMb += entry.ipv6UpMb;
    target.totalFlowMb += entry.totalFlowMb;
    target.durationMin += entry.durationMin;
    target.costMoney += entry.costMoney;
  }

  return buckets;
}

export function extractBucketMetric(bucket: DailyBucket, metric: MonthlyMetricKey): number {
  switch (metric) {
    case "ipv4_down":
      return bucket.ipv4DownMb;
    case "ipv4_up":
      return bucket.ipv4UpMb;
    case "ipv6_down":
      return bucket.ipv6DownMb;
    case "ipv6_up":
      return bucket.ipv6UpMb;
    case "ipv4":
      return bucket.ipv4DownMb + bucket.ipv4UpMb;
    case "ipv6":
      return bucket.ipv6DownMb + bucket.ipv6UpMb;
    case "all":
      return bucket.ipv4DownMb + bucket.ipv4UpMb + bucket.ipv6DownMb + bucket.ipv6UpMb;
    case "used_duration":
      return bucket.durationMin;
    case "cost":
      return bucket.costMoney;
  }
}

export function yearlyBillState(): JsYearlyBill | null {
  return yearlyBillSignal();
}

export function onlineLogsState(): JsOnlineLogPage | null {
  return onlineLogsSignal();
}

export function monthlyLogsState(): JsOnlineLogPage | null {
  return monthlyLogsSignal();
}

export function electricLedgerState(): JsElectricLedger | null {
  return electricLedgerSignal();
}

export function boundMacsState(): JsBoundMac[] {
  return boundMacsSignal();
}

export function isAnalyticsLoading(): boolean {
  return analyticsLoadingSignal();
}

/** Nine-metric daily intensity matrix derived from `JsOnlineLogPage` entries. */
export const NINE_HEATMAP_METRICS = [
  "连接次数",
  "总流量",
  "总时长",
  "计费消费",
  "IPv4下行",
  "IPv4上行",
  "IPv6下行",
  "IPv6上行",
  "单次均值",
] as const;

/**
 * Aggregates online session logs into a 9-metric x weekday heatmap dataset
 * compatible with `<HeatmapChart />`.
 */
export function buildNineMetricHeatmap(page: JsOnlineLogPage | null): HeatmapCellDatum[] {
  const days = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  const buckets = days.map(() => [0, 0, 0, 0, 0, 0, 0, 0, 0]);

  if (page && page.entries.length > 0) {
    for (const entry of page.entries) {
      const dt = new Date(entry.loginTimeMs || Date.now());
      const jsDay = dt.getDay();
      const idx = jsDay === 0 ? 6 : jsDay - 1;
      const b = buckets[idx];
      b[0] += 1;
      b[1] += entry.totalFlowMb;
      b[2] += entry.durationMin;
      b[3] += entry.costMoney;
      b[4] += entry.ipv4DownMb;
      b[5] += entry.ipv4UpMb;
      b[6] += entry.ipv6DownMb;
      b[7] += entry.ipv6UpMb;
    }
    for (const b of buckets) {
      b[8] = b[0] > 0 ? Math.round((b[1] / b[0]) * 10) / 10 : 0;
    }
  }

  const cells: HeatmapCellDatum[] = [];
  for (let m = 0; m < NINE_HEATMAP_METRICS.length; m++) {
    const metricName = NINE_HEATMAP_METRICS[m];
    const maxVal = Math.max(1, ...buckets.map((b) => b[m]));
    for (let d = 0; d < days.length; d++) {
      const raw = buckets[d][m];
      cells.push({
        col: days[d],
        row: metricName,
        value: raw / maxVal,
        label: raw.toFixed(m === 0 ? 0 : 1),
      });
    }
  }
  return cells;
}

export async function loadYearlyBill(year: number): Promise<void> {
  analyticsLoadingSignal.set(true);
  try {
    const bill = await ensureSession().fetchYearlyBill(year);
    yearlyBillSignal.set(bill);
  } catch (err) {
    showToast("获取年度账单失败", "error", String(err));
  } finally {
    analyticsLoadingSignal.set(false);
  }
}

export async function loadOnlineLogs(startDate: string, endDate: string): Promise<void> {
  analyticsLoadingSignal.set(true);
  try {
    const logs = await ensureSession().fetchOnlineLogs(startDate, endDate);
    onlineLogsSignal.set(logs);
  } catch (err) {
    const msg = String(err);
    if (msg.includes("NO_DATA") || msg.includes("没有")) {
      onlineLogsSignal.set({
        startDate,
        endDate,
        totalCount: 0,
        totalCostMoney: 0,
        totalTimeMin: 0,
        totalFlowMb: 0,
        ipv4DownMb: 0,
        ipv4UpMb: 0,
        ipv6DownMb: 0,
        ipv6UpMb: 0,
        entries: [],
      });
    } else {
      showToast("查询连接流水失败", "warning", msg);
    }
  } finally {
    analyticsLoadingSignal.set(false);
  }
}

export async function loadMonthlyLogs(year: number, month1Based: number): Promise<void> {
  const { start, end } = monthBounds(year, month1Based);
  analyticsLoadingSignal.set(true);
  try {
    const logs = await ensureSession().fetchOnlineLogs(start, end);
    monthlyLogsSignal.set(logs);
  } catch (err) {
    const msg = String(err);
    if (msg.includes("NO_DATA") || msg.includes("没有")) {
      monthlyLogsSignal.set({
        startDate: start,
        endDate: end,
        totalCount: 0,
        totalCostMoney: 0,
        totalTimeMin: 0,
        totalFlowMb: 0,
        ipv4DownMb: 0,
        ipv4UpMb: 0,
        ipv6DownMb: 0,
        ipv6UpMb: 0,
        entries: [],
      });
    } else {
      showToast("获取月度使用概览失败", "warning", msg);
    }
  } finally {
    analyticsLoadingSignal.set(false);
  }
}

let pendingMeter: { key: string; request: Promise<JsElectricLedger> } | null = null;

export async function queryAndRecordAmmeter(number: string, automatic = false): Promise<void> {
  const meter = number.trim();
  const provider = activeProvider();
  if (!meter || !provider?.capabilities.ammeter) return;
  const key = JSON.stringify([provider.id, meter, todayLocalIso()]);
  const current = () => activeProvider()?.id === provider.id && appSettings().ammeterNumber.trim() === meter;
  if (!automatic) analyticsLoadingSignal.set(true);
  try {
    if (pendingMeter?.key !== key) {
      const request = ensureSession().fetchAmmeterAndRecord(meter);
      pendingMeter = { key, request };
      const clear = () => {
        if (pendingMeter?.request === request) pendingMeter = null;
      };
      request.then(clear, clear);
    }
    const ledger = await pendingMeter.request;
    if (current()) electricLedgerSignal.set(ledger);
    if (!automatic) showToast("已读取今日电费余量", "success");
  } catch (err) {
    if (!automatic) showToast("查询电费失败", "error", String(err));
  } finally {
    if (!automatic) analyticsLoadingSignal.set(false);
  }
}

export function collectElectricityIfDue(): void {
  const meter = appSettings().ammeterNumber.trim();
  const ledger = electricLedgerSignal();
  if (ledger?.ammeterNumber === meter && ledger.readings.some(r => r.date === todayLocalIso())) return;
  if (meter && network().online) void queryAndRecordAmmeter(meter, true);
}

export function watchElectricity(): void {
  effect(() => {
    const provider = activeProvider();
    const meter = appSettings().ammeterNumber.trim();
    if (!provider?.capabilities.ammeter || !meter) {
      if (untracked(() => electricLedgerSignal() !== null)) {
        queueMicrotask(() => {
          if (!activeProvider()?.capabilities.ammeter || appSettings().ammeterNumber.trim() !== meter) {
            electricLedgerSignal.set(null);
          }
        });
      }
      return;
    }
    if (untracked(() => electricLedgerSignal()?.ammeterNumber) !== meter) {
      queueMicrotask(() => {
        const ledger = electricLedgerSignal();
        if (ledger !== null && ledger.ammeterNumber !== meter) electricLedgerSignal.set(null);
      });
    }
    let stale = false;
    void SyncTools.loadElectricLedger(meter, provider.id, null).then(ledger => {
      if (!stale) {
        electricLedgerSignal.set(ledger);
        collectElectricityIfDue();
      }
    }).catch(() => {});
    return () => { stale = true; };
  });
  effect(() => {
    wakeCount();
    if (network().online && lifecycle() === "active") {
      queueMicrotask(collectElectricityIfDue);
    }
    const timer = setInterval(collectElectricityIfDue, 15 * 60 * 1000);
    return () => clearInterval(timer);
  });
}

export async function loadBoundMacs(): Promise<void> {
  analyticsLoadingSignal.set(true);
  try {
    const macs = await ensureSession().fetchBoundMacs();
    boundMacsSignal.set(macs);
  } catch (err) {
    showToast("获取已绑定 MAC 失败", "error", String(err));
  } finally {
    analyticsLoadingSignal.set(false);
  }
}

export async function renameBoundMac(mac: string, alias: string): Promise<boolean> {
  try {
    await ensureSession().renameBoundMac(mac, alias);
    await loadBoundMacs();
    showToast("设备别名已保存", "success");
    return true;
  } catch (err) {
    showToast("修改别名失败", "error", String(err));
    return false;
  }
}

export async function unbindBoundMac(mac: string): Promise<boolean> {
  try {
    await ensureSession().unbindMac(mac);
    await loadBoundMacs();
    showToast("设备 MAC 已解绑", "success");
    return true;
  } catch (err) {
    showToast("解绑 MAC 失败", "error", String(err));
    return false;
  }
}
