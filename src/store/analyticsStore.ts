import { signal } from "nsh";
import {
  SyncTools,
  type JsBoundMac,
  type JsElectricLedger,
  type JsOnlineLogPage,
  type JsYearlyBill,
} from "camp-net-native";
import { showToast, type HeatmapCellDatum } from "../ui";
import { ensureSession, registerLogoutHook } from "./sessionStore";

const yearlyBillSignal = signal<JsYearlyBill | null>(null);
const onlineLogsSignal = signal<JsOnlineLogPage | null>(null);
const electricLedgerSignal = signal<JsElectricLedger | null>(null);
const boundMacsSignal = signal<JsBoundMac[]>([]);
const analyticsLoadingSignal = signal(false);

export function clearAnalyticsCache(): void {
  yearlyBillSignal.set(null);
  onlineLogsSignal.set(null);
  boundMacsSignal.set([]);
}

registerLogoutHook(clearAnalyticsCache);

export function yearlyBillState(): JsYearlyBill | null {
  return yearlyBillSignal();
}

export function onlineLogsState(): JsOnlineLogPage | null {
  return onlineLogsSignal();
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
 * Aggregates online session logs into a 9-metric × weekday heatmap dataset
 * compatible with `<HeatmapChart />`.
 */
export function buildNineMetricHeatmap(page: JsOnlineLogPage | null): HeatmapCellDatum[] {
  const days = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  const buckets = days.map(() => [0, 0, 0, 0, 0, 0, 0, 0, 0]);

  if (page && page.entries.length > 0) {
    for (const entry of page.entries) {
      const dt = new Date(entry.loginTimeMs || Date.now());
      const jsDay = dt.getDay(); // 0=Sun..6=Sat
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
    showToast("查询连接流水失败", "warning", String(err));
  } finally {
    analyticsLoadingSignal.set(false);
  }
}

export async function loadElectricLedgerCache(ammeterNumber: string): Promise<void> {
  try {
    const ledger = await SyncTools.loadElectricLedger(ammeterNumber, null);
    electricLedgerSignal.set(ledger);
  } catch {
    // Ignore missing local cache before first query.
  }
}

export async function queryAndRecordAmmeter(ammeterNumber: string): Promise<void> {
  if (!ammeterNumber.trim()) {
    showToast("请输入宿舍电表号", "warning");
    return;
  }
  analyticsLoadingSignal.set(true);
  try {
    const ledger = await ensureSession().fetchAmmeterAndRecord(ammeterNumber.trim());
    electricLedgerSignal.set(ledger);
    showToast("电费余量已更新", "success");
  } catch (err) {
    showToast("查询电费失败", "error", String(err));
  } finally {
    analyticsLoadingSignal.set(false);
  }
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
