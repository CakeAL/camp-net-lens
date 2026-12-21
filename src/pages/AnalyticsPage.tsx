import { List, Scroll, Text, View, effect, linkedSignal, platform, signal } from "nsh";
import { AuthRequiredBanner } from "../components/AuthRequiredBanner";
import { TrafficSummaryTable } from "../components/TrafficSummaryTable";
import {
  MONTHLY_METRIC_OPTIONS,
  activeProvider,
  activeRoute,
  aggregateDailyBuckets,
  appSettings,
  daysAgoLocalIso,
  electricLedgerState,
  extractBucketMetric,
  formatLocalDateIso,
  formatLocalDateTime,
  formatLocalTime,
  isAnalyticsLoading,
  loadMonthlyLogs,
  loadOnlineLogs,
  loadYearlyBill,
  monthBounds,
  monthlyLogsState,
  normalizeDateText,
  onlineLogsState,
  queryAndRecordAmmeter,
  sessionSnapshot,
  todayLocalIso,
  updateSettings,
  yearlyBillState,
  type DailyBucket,
  type MonthlyMetricKey,
} from "../store";
import {
  BarChart,
  Button,
  Card,
  CalendarDay,
  Sheet,
  DatePicker,
  EmptyState,
  Icon,
  Input,
  LineChart,
  MultiLineChart,
  Select,
  Switch,
  Tabs,
  type DateRangePreset,
  type MultiSeriesRow,
  PageBottomInset,
} from "../ui";
import { formatFlowMb } from "../store/dailyUsage";

function heatCellClass(bucket: DailyBucket, metric: MonthlyMetricKey, maxVal: number): string {
  const val = extractBucketMetric(bucket, metric);
  if (val <= 0) {
    return "bg-muted/25 border-border";
  }
  const ratio = maxVal > 0 ? val / maxVal : 0;
  if (ratio < 0.18) {
    return "bg-chart-2/15 border-chart-2/25";
  }
  if (ratio < 0.36) {
    return "bg-chart-2/25 border-chart-2/35";
  }
  if (ratio < 0.54) {
    return "bg-chart-2/40 border-chart-2/50";
  }
  if (ratio < 0.72) {
    return "bg-chart-4/30 border-chart-4/45";
  }
  if (ratio < 0.88) {
    return "bg-chart-4/50 border-chart-4/65";
  }
  return "bg-destructive/35 border-destructive/55";
}

function formatMetricCell(bucket: DailyBucket, metric: MonthlyMetricKey): string {
  const val = extractBucketMetric(bucket, metric);
  if (metric === "cost") {
    return `${val.toFixed(2)} 元`;
  }
  if (metric === "used_duration") {
    return val >= 60 ? `${(val / 60).toFixed(1)} h` : `${val.toFixed(0)} m`;
  }
  return formatFlowMb(val);
}

function UsageDetail(props: { bucket: DailyBucket; onLogs: () => void }) {
  return (
    <View class="gap-3">
      <View class="flex-row gap-3">
        <View class="flex-1 rounded-(--radius) bg-card p-3 gap-2">
          <Text class="text-sm font-semibold text-foreground">IPv4 流量</Text>
          <Text class="text-xs text-muted-foreground">{`下行  ${formatFlowMb(props.bucket.ipv4DownMb)}`}</Text>
          <Text class="text-xs text-muted-foreground">{`上行  ${formatFlowMb(props.bucket.ipv4UpMb)}`}</Text>
        </View>
        <View class="flex-1 rounded-(--radius) bg-card p-3 gap-2">
          <Text class="text-sm font-semibold text-foreground">IPv6 流量</Text>
          <Text class="text-xs text-muted-foreground">{`下行  ${formatFlowMb(props.bucket.ipv6DownMb)}`}</Text>
          <Text class="text-xs text-muted-foreground">{`上行  ${formatFlowMb(props.bucket.ipv6UpMb)}`}</Text>
        </View>
      </View>
      <View class="flex-row flex-wrap gap-3">
        <Text class="text-sm text-foreground">{`花费  ¥${props.bucket.costMoney.toFixed(2)}`}</Text>
        <Text class="text-sm text-foreground">{`使用时长  ${(props.bucket.durationMin / 60).toFixed(1)} 小时`}</Text>
      </View>
      <Button size="sm" variant="outline" label="查看当日连接流水" onPress={props.onLogs} />
    </View>
  );
}

/**
 * Analytics workspace covering Monthly Calendar Usage Overview & Trend Chart,
 * Calendar-backed Daily/Range Connection Logs (defaulting to today),
 * Annual Bill, 9-Metric Activity Heatmap, and Dormitory Electric Balance Ledger.
 */
export function AnalyticsPage() {
  const bottomInset = PageBottomInset();
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const caps = () => activeProvider()?.capabilities;
  const authed = () => sessionSnapshot().authenticated;

  const initialTab = caps()?.onlineLogs
    ? "monthly"
    : caps()?.yearlyBill
      ? "bill"
      : "electric";

  const activeTab = signal(initialTab);
  const monthlySubTab = signal("calendar");
  const monthYear = signal({ year: currentYear, month: currentMonth });
  const selectedMetric = signal<MonthlyMetricKey>("ipv4_down");
  const selectedDay = signal<number | null>(now.getDate());
  const usageDetailOpen = signal(false);
  const showAllLogs = signal(false);
  const showAllReadings = signal(false);

  const rangeMode = signal(false);
  const singleDate = signal(todayLocalIso());
  const dateRange = signal<[string, string]>([daysAgoLocalIso(6), todayLocalIso()]);
  const selectedYear = signal(String(currentYear));
  const ammeterInput = linkedSignal(() => appSettings().ammeterNumber);

  // Guards for the load effect below are plain locals: they are not rendered and writing them in
  // an effect would make NSH 0.10's reactive graph warn and re-run.
  let lastMonthlyKey = "";
  let lastLogsKey = "";
  let lastBillKey = "";

  effect(() => {
    const route = activeRoute();
    if (route !== "analytics") {
      lastMonthlyKey = "";
      lastLogsKey = "";
      lastBillKey = "";
      return;
    }
    const tab = activeTab();
    const isAuthed = authed();
    const ym = monthYear();
    const mKey = `${ym.year}-${ym.month}`;
    const lKey = rangeMode()
      ? `${dateRange()[0]}..${dateRange()[1]}`
      : `${singleDate()}..${singleDate()}`;
    const yr = selectedYear();
    if (!isAuthed) {
      lastMonthlyKey = "";
      lastLogsKey = "";
      lastBillKey = "";
      return;
    }

    if (tab === "monthly" && lastMonthlyKey !== mKey) {
      lastMonthlyKey = mKey;
      queueMicrotask(() => void loadMonthlyLogs(ym.year, ym.month));
    } else if (tab === "logs" && lastLogsKey !== lKey) {
      lastLogsKey = lKey;
      const [s, e] = lKey.split("..");
      if (s && e) {
        queueMicrotask(() => void loadOnlineLogs(s, e));
      }
    } else if (tab === "bill" && lastBillKey !== yr) {
      lastBillKey = yr;
      queueMicrotask(() => void loadYearlyBill(Number(yr)));
    }
  });

  const shiftMonth = (delta: number) => {
    const cur = monthYear();
    const next = new Date(cur.year, cur.month - 1 + delta, 1);
    selectedDay.set(null);
    monthYear.set({ year: next.getFullYear(), month: next.getMonth() + 1 });
  };

  const monthBuckets = (): DailyBucket[] => {
    const ym = monthYear();
    return aggregateDailyBuckets(authed() ? monthlyLogsState() : null, ym.year, ym.month);
  };

  const monthMetricMax = (): number => {
    const metric = selectedMetric();
    const vals = monthBuckets().map((b) => extractBucketMetric(b, metric));
    return Math.max(1, ...vals);
  };

  const calendarCells = (): Array<{ key: string; bucket: DailyBucket | null }> => {
    const ym = monthYear();
    const { firstWeekday } = monthBounds(ym.year, ym.month);
    const out: Array<{ key: string; bucket: DailyBucket | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      out.push({ key: `pad-start-${i}`, bucket: null });
    }
    for (const bucket of monthBuckets()) {
      out.push({ key: bucket.dateIso, bucket });
    }
    while (out.length % 7 !== 0) {
      out.push({ key: `pad-end-${out.length}`, bucket: null });
    }
    return out;
  };

  const selectedBucket = (): DailyBucket | null => {
    const day = selectedDay();
    if (!day) {
      return null;
    }
    return monthBuckets().find((b) => b.day === day) ?? null;
  };

  const openSelectedLogs = (selected?: DailyBucket) => {
    const bucket = selected ?? selectedBucket();
    if (!bucket) return;
    usageDetailOpen.set(false);
    rangeMode.set(false);
    singleDate.set(bucket.dateIso);
    lastLogsKey = `${bucket.dateIso}..${bucket.dateIso}`;
    activeTab.set("logs");
    if (authed()) void loadOnlineLogs(bucket.dateIso, bucket.dateIso);
  };

  const monthlyLineRows = (): MultiSeriesRow[] => {
    const buckets = monthBuckets();
    let end = buckets.length;
    while (end > 0) {
      const b = buckets[end - 1];
      if (b.ipv4DownMb + b.ipv4UpMb + b.ipv6DownMb + b.ipv6UpMb === 0) {
        end -= 1;
      } else {
        break;
      }
    }
    return buckets.slice(0, Math.max(end, 1)).map((b) => ({
      label: `${b.day}日`,
      s1: Math.round(b.ipv4DownMb),
      s2: Math.round(b.ipv4UpMb),
      s3: Math.round(b.ipv6DownMb),
      s4: Math.round(b.ipv6UpMb),
    }));
  };

  const singlePresets = (): DateRangePreset[] => [
    { label: "今天", value: todayLocalIso() },
    { label: "昨天", value: daysAgoLocalIso(1) },
    { label: "前天", value: daysAgoLocalIso(2) },
  ];

  const rangePresets = (): DateRangePreset[] => {
    const ym = monthYear();
    const mb = monthBounds(ym.year, ym.month);
    const curMonthStart = formatLocalDateIso(new Date(currentYear, currentMonth - 1, 1));
    return [
      { label: "今天", value: [todayLocalIso(), todayLocalIso()] },
      { label: "近 7 天", value: [daysAgoLocalIso(6), todayLocalIso()] },
      { label: "近 30 天", value: [daysAgoLocalIso(29), todayLocalIso()] },
      { label: "本月", value: [curMonthStart, todayLocalIso()] },
      { label: `${ym.year}-${String(ym.month).padStart(2, "0")}`, value: [mb.start, mb.end] },
    ];
  };

  const triggerLogsQuery = () => {
    if (!authed()) {
      return;
    }
    if (rangeMode()) {
      const [s, e] = dateRange();
      lastLogsKey = `${s}..${e}`;
      void loadOnlineLogs(s, e);
    } else {
      const d = singleDate();
      lastLogsKey = `${d}..${d}`;
      void loadOnlineLogs(d, d);
    }
  };

  const billBars = () => {
    const bill = yearlyBillState();
    if (!bill) {
      return [];
    }
    return bill.months.map((m) => ({
      label: `${m.month}月`,
      value: Math.round((m.usedFlowMb / 1024) * 100) / 100,
      unit: " GB",
    }));
  };

  const electricLine = () => {
    const ledger = electricLedgerState();
    if (!ledger) {
      return [];
    }
    return ledger.readings.map((r) => ({
      label: r.date.slice(5),
      value: r.remainKwh,
      unit: " 度",
    }));
  };

  return (
    <Scroll class="flex-1 bg-transparent" contentInset={{ bottom: bottomInset() }} testID="analytics-page">
      <View class="p-4 gap-4 max-w-5xl w-full min-w-0 self-center">
        <If when={!authed()}>
          <AuthRequiredBanner scopeLabel="月度使用概览、每日连接流水与年度账单" />
        </If>

        <Tabs
          value={activeTab()}
          onChange={(v) => {
            if (v !== activeTab()) {
              if (v === "monthly") lastMonthlyKey = "";
              if (v === "logs") lastLogsKey = "";
              if (v === "bill") lastBillKey = "";
              activeTab.set(v);
            }
          }}
          items={[
            { id: "monthly", label: "月度概览", disabled: !caps()?.onlineLogs },
            { id: "logs", label: "每日详情", disabled: !caps()?.onlineLogs },
            { id: "bill", label: "年度账单", disabled: !caps()?.yearlyBill },
            { id: "electric", label: "宿舍电费", disabled: !caps()?.ammeter },
          ]}
        />

        {/* Tab 1: Monthly Usage Overview (Calendar Heatmap + 4-Series Trend Chart) */}
        <If when={activeTab() === "monthly"}>
          <View class="gap-4">
            <Card
              title="月度使用概览"
              description={`${monthYear().year} 年 ${monthYear().month} 月每日流量与花费统计`}
              headerRight={
                <View class="flex-row flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    accessibilityLabel="上个月"
                    onPress={() => shiftMonth(-1)}
                  >
                    <Icon name="chevron-left" size={14} tone="foreground" />
                  </Button>
                  <Select
                    compact={true}
                    testID="select-monthly-year"
                    value={String(monthYear().year)}
                    onChange={(v) => {
                      if (v) {
                        selectedDay.set(null);
                        monthYear.set({ year: Number(v), month: monthYear().month });
                      }
                    }}
                    items={[0, 1, 2, 3, 4].map((offset) => ({
                      value: String(currentYear - offset),
                      title: `${currentYear - offset}年`,
                    }))}
                  />
                  <Select
                    compact={true}
                    testID="select-monthly-month"
                    value={String(monthYear().month)}
                    onChange={(v) => {
                      if (v) {
                        selectedDay.set(null);
                        monthYear.set({ year: monthYear().year, month: Number(v) });
                      }
                    }}
                    items={Array.from({ length: 12 }, (_, idx) => ({
                      value: String(idx + 1),
                      title: `${idx + 1}月`,
                    }))}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    accessibilityLabel="下个月"
                    onPress={() => shiftMonth(1)}
                  >
                    <Icon name="chevron-right" size={14} tone="foreground" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    label="本月"
                    onPress={() => {
                      selectedDay.set(now.getDate());
                      monthYear.set({ year: currentYear, month: currentMonth });
                    }}
                  />
                </View>
              }
            >
              <Tabs
                value={monthlySubTab()}
                onChange={(v) => monthlySubTab.set(v)}
                items={[
                  { id: "calendar", label: "日历视图" },
                  { id: "chart", label: "分日折线图" },
                ]}
              />

              <If when={monthlySubTab() === "calendar"}>
                <View class="gap-3 pt-1">
                  {/* Unified 7-column CSS Grid (headers + day cells) for pixel-exact column alignment */}
                  <View
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
                      gap: 6,
                    }}
                  >
                    <Each of={["日", "一", "二", "三", "四", "五", "六"]}>
                      {(dayName) => (
                        <View class="h-8 items-center justify-center rounded-(--radius) bg-muted/60 min-w-0">
                          <Text class="text-xs font-medium text-muted-foreground">
                            {dayName()}
                          </Text>
                        </View>
                      )}
                    </Each>
                    <Each of={calendarCells()} key={(c) => c.key}>
                      {(cell) => (
                        <If
                          when={cell().bucket !== null}
                          else={
                            <View class="h-14 rounded-(--radius) border border-transparent bg-muted/20 min-w-0" />
                          }
                        >
                          <CalendarDay
                            day={cell().bucket!.day}
                            value={formatMetricCell(cell().bucket!, selectedMetric())}
                            heatClass={heatCellClass(cell().bucket!, selectedMetric(), monthMetricMax())}
                            selected={selectedDay() === cell().bucket!.day}
                            onPress={() => {
                              selectedDay.set(cell().bucket!.day);
                              if (!platform.desktop) usageDetailOpen.set(true);
                            }}
                            preview={
                              <View class="gap-3">
                                <Text class="text-sm font-semibold text-popover-foreground">
                                  {`${cell().bucket!.dateIso} 用量明细`}
                                </Text>
                                <UsageDetail bucket={cell().bucket!} onLogs={() => openSelectedLogs(cell().bucket!)} />
                              </View>
                            }
                          />
                        </If>
                      )}
                    </Each>
                  </View>

                  <If when={selectedBucket() !== null}>
                    <View class="p-3 rounded-(--radius) border border-border bg-muted/30 gap-3">
                      <View class="flex-row flex-wrap items-center justify-between gap-2">
                        <Text class="text-sm font-semibold text-foreground">
                          {`${selectedBucket()!.dateIso} 用量明细`}
                        </Text>
                        <If when={!platform.desktop}>
                          <Button size="sm" variant="outline" label="查看详情" onPress={() => usageDetailOpen.set(true)} />
                        </If>
                      </View>
                      <UsageDetail bucket={selectedBucket()!} onLogs={() => openSelectedLogs()} />
                    </View>
                  </If>

                  <Select
                    label="选择显示在日历上的统计指标"
                    value={selectedMetric()}
                    onChange={(val) => {
                      if (val) {
                        selectedMetric.set(val as MonthlyMetricKey);
                      }
                    }}
                    items={[...MONTHLY_METRIC_OPTIONS]}
                  />
                </View>
              </If>

              <If when={monthlySubTab() === "chart"}>
                <MultiLineChart
                  data={monthlyLineRows()}
                  seriesLabels={["IPv4 下行", "IPv4 上行", "IPv6 下行", "IPv6 上行"]}
                  unit=" MB"
                  height={280}
                />
              </If>
            </Card>

            <TrafficSummaryTable
              title={`${monthYear().year} 年 ${monthYear().month} 月汇总`}
              page={authed() ? monthlyLogsState() : null}
            />

            <Card title="关于统计信息">
              <Text class="text-xs text-muted-foreground">
                1. 这里统计的每日情况与校园网自助服务后台一致，以下线时间（logoutTime）为准。
              </Text>
              <Text class="text-xs text-muted-foreground">
                2. 例如设备从前一天晚上 20:00 持续使用到次日凌晨 04:00 才下线，该次会话产生的所有流量将计入次日统计。
              </Text>
            </Card>
          </View>
        </If>

        {/* Tab 2: Daily / Range Connection Logs */}
        <If when={activeTab() === "logs"}>
          <View class="gap-4">
            <Card title="每日使用详情与连接流水">
              <View class="gap-3">
                <View class="flex-row flex-wrap items-center justify-between gap-2">
                  <Switch
                    label="多日范围查询"
                    description={rangeMode() ? "当前为多日范围查询模式" : "默认查询单个自然日（默认今天）"}
                    checked={rangeMode()}
                    onChange={(v) => {
                      rangeMode.set(v);
                      if (authed()) {
                        triggerLogsQuery();
                      }
                    }}
                  />

                  <View class="flex-row flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant={!rangeMode() && singleDate() === todayLocalIso() ? "primary" : "outline"}
                      label="今天"
                      testID="btn-logs-today"
                      onPress={() => {
                        rangeMode.set(false);
                        singleDate.set(todayLocalIso());
                        triggerLogsQuery();
                      }}
                    />
                    <Button
                      size="sm"
                      variant={!rangeMode() && singleDate() === daysAgoLocalIso(1) ? "primary" : "outline"}
                      label="昨天"
                      onPress={() => {
                        rangeMode.set(false);
                        singleDate.set(daysAgoLocalIso(1));
                        triggerLogsQuery();
                      }}
                    />
                    <Button
                      size="sm"
                      variant={rangeMode() ? "primary" : "outline"}
                      label="近 7 天"
                      onPress={() => {
                        rangeMode.set(true);
                        dateRange.set([daysAgoLocalIso(6), todayLocalIso()]);
                        triggerLogsQuery();
                      }}
                    />
                  </View>
                </View>

                <View class="flex-row flex-wrap items-end gap-3">
                  <If
                    when={rangeMode()}
                    else={
                      <DatePicker
                        label="选择日期"
                        value={singleDate()}
                        presets={singlePresets()}
                        testID="picker-single-date"
                        class="flex-1 min-w-52"
                        onChange={(val) => {
                          if (typeof val === "string" && val) {
                            singleDate.set(val);
                            triggerLogsQuery();
                          }
                        }}
                      />
                    }
                  >
                    <DatePicker
                      label="选择起止日期范围"
                      range={true}
                      value={dateRange()}
                      presets={rangePresets()}
                      testID="picker-range-date"
                      class="flex-1 min-w-60"
                      onChange={(val) => {
                        if (Array.isArray(val) && val[0] && val[1]) {
                          dateRange.set([val[0], val[1]]);
                          triggerLogsQuery();
                        }
                      }}
                    />
                  </If>

                  <Button
                    label="查询流水"
                    busy={isAnalyticsLoading()}
                    disabled={!authed()}
                    testID="btn-fetch-logs"
                    onPress={triggerLogsQuery}
                  >
                    <Icon name="search" size={14} tone="primary-foreground" />
                  </Button>
                </View>
              </View>
            </Card>

            <TrafficSummaryTable
              title={
                rangeMode()
                  ? `${dateRange()[0]} ~ ${dateRange()[1]} 汇总`
                  : `${singleDate()} 当日汇总`
              }
              page={authed() ? onlineLogsState() : null}
            />

            <Card title="上下线明细列表">
              <If
                when={authed() && Boolean(onlineLogsState()) && (onlineLogsState()?.entries.length ?? 0) > 0}
                else={
                  <EmptyState
                    icon="activity"
                    title={authed() ? "该日期暂无连接流水" : "请先登录校园网自助服务"}
                    description="可通过上方日历控件选择今天或任意历史日期。"
                  />
                }
              >
                <If
                  when={platform.desktop}
                  else={
                    <View class="w-full min-w-0 gap-2">
                      <Each of={showAllLogs() ? (onlineLogsState()?.entries ?? []) : (onlineLogsState()?.entries ?? []).slice(0, 30)}>
                        {(entry) => (
                          <View class="py-2.5 px-1 border-b border-border flex-row items-center justify-between gap-2">
                            <View class="flex-1 min-w-0 gap-0.5">
                              <Text class="text-xs font-medium text-foreground">
                                {(() => {
                                  const startMs = entry().loginTimeMs;
                                  const endMs = entry().logoutTimeMs || startMs;
                                  if (!startMs || startMs <= 0) {
                                    return "--";
                                  }
                                  const sameDay =
                                    formatLocalDateIso(new Date(startMs)) ===
                                    formatLocalDateIso(new Date(endMs));
                                  return `${formatLocalDateTime(startMs)} → ${
                                    sameDay ? formatLocalTime(endMs) : formatLocalDateTime(endMs)
                                  }`;
                                })()}
                              </Text>
                              <Text class="text-[11px] text-muted-foreground">
                                {`IPv4: ${entry().ipv4Addr || "--"} (${formatFlowMb(entry().ipv4DownMb)}⬇/${formatFlowMb(entry().ipv4UpMb)}⬆) · IPv6: ${entry().ipv6Addr || "--"}`}
                              </Text>
                            </View>
                            <View class="items-end gap-0.5 shrink-0">
                              <Text class="text-xs font-semibold text-foreground">
                                {formatFlowMb(entry().totalFlowMb)}
                              </Text>
                              <Text class="text-[11px] text-muted-foreground">
                                {`${entry().durationMin.toFixed(0)} 分钟 · ¥${entry().costMoney.toFixed(2)}`}
                              </Text>
                            </View>
                          </View>
                        )}
                      </Each>
                      <If when={!showAllLogs() && (onlineLogsState()?.entries.length ?? 0) > 30}>
                        <Button
                          size="sm"
                          variant="outline"
                          class="w-full"
                          label={`展开全部 (${onlineLogsState()?.entries.length ?? 0} 条)`}
                          onPress={() => showAllLogs.set(true)}
                        />
                      </If>
                    </View>
                  }
                >
                  <List
                    each={onlineLogsState()?.entries ?? []}
                    keyExtractor={(e) => e.id}
                    class="h-80"
                  >
                    {(entry) => (
                      <View class="py-2.5 px-1 border-b border-border flex-row items-center justify-between gap-2">
                        <View class="flex-1 min-w-0 gap-0.5">
                          <Text class="text-xs font-medium text-foreground">
                            {(() => {
                              const startMs = entry().loginTimeMs;
                              const endMs = entry().logoutTimeMs || startMs;
                              if (!startMs || startMs <= 0) {
                                return "--";
                              }
                              const sameDay =
                                formatLocalDateIso(new Date(startMs)) ===
                                formatLocalDateIso(new Date(endMs));
                              return `${formatLocalDateTime(startMs)} → ${
                                sameDay ? formatLocalTime(endMs) : formatLocalDateTime(endMs)
                              }`;
                            })()}
                          </Text>
                          <Text class="text-[11px] text-muted-foreground">
                            {`IPv4: ${entry().ipv4Addr || "--"} (${formatFlowMb(entry().ipv4DownMb)}⬇/${formatFlowMb(entry().ipv4UpMb)}⬆) · IPv6: ${entry().ipv6Addr || "--"}`}
                          </Text>
                        </View>
                        <View class="items-end gap-0.5">
                          <Text class="text-xs font-semibold text-foreground">
                            {formatFlowMb(entry().totalFlowMb)}
                          </Text>
                          <Text class="text-[11px] text-muted-foreground">
                            {`${entry().durationMin.toFixed(0)} 分钟 · ¥${entry().costMoney.toFixed(2)}`}
                          </Text>
                        </View>
                      </View>
                    )}
                  </List>
                </If>
              </If>
            </Card>
          </View>
        </If>

        {/* Tab 3: Yearly Bill */}
        <If when={activeTab() === "bill"}>
          <View class="gap-4">
            <Card
              title="年度消费与流量统计"
              headerRight={
                <View class="flex-row flex-wrap items-center gap-2">
                  <Select
                    compact={true}
                    value={selectedYear()}
                    onChange={(v) => {
                      if (v) {
                        selectedYear.set(v);
                      }
                    }}
                    items={[
                      { value: String(currentYear), title: `${currentYear} 年` },
                      { value: String(currentYear - 1), title: `${currentYear - 1} 年` },
                      { value: String(currentYear - 2), title: `${currentYear - 2} 年` },
                    ]}
                  />
                </View>
              }
            >
              <If
                when={authed() && Boolean(yearlyBillState())}
                else={
                  <EmptyState
                    icon="bar-chart-3"
                    title={authed() ? "正在或等待加载年度账单" : "请先登录校园网自助服务"}
                    description="支持按年份统计每月消费金额、总在线时长与流量曲线。"
                  />
                }
              >
                <View class="gap-4">
                  <View class="flex-row flex-wrap gap-3">
                    <View class="flex-1 min-w-40 bg-muted/40 rounded-(--radius) p-3 gap-0.5">
                      <Text class="text-xs text-muted-foreground">年度总消费</Text>
                      <Text class="text-lg font-bold text-foreground">
                        {`¥ ${(yearlyBillState()?.totalMoney ?? 0).toFixed(2)}`}
                      </Text>
                    </View>
                    <View class="flex-1 min-w-40 bg-muted/40 rounded-(--radius) p-3 gap-0.5">
                      <Text class="text-xs text-muted-foreground">年度总流量</Text>
                      <Text class="text-lg font-bold text-foreground">
                        {formatFlowMb(yearlyBillState()?.totalFlowMb ?? 0)}
                      </Text>
                    </View>
                    <View class="flex-1 min-w-40 bg-muted/40 rounded-(--radius) p-3 gap-0.5">
                      <Text class="text-xs text-muted-foreground">年度总时长</Text>
                      <Text class="text-lg font-bold text-foreground">
                        {`${((yearlyBillState()?.totalTimeMin ?? 0) / 60).toFixed(1)} 小时`}
                      </Text>
                    </View>
                  </View>

                  <BarChart
                    data={billBars()}
                    accessibilityLabel="月度流量消费柱状图"
                  />

                  <If
                    when={platform.desktop}
                    else={
                      <View class="w-full min-w-0">
                        <Each of={yearlyBillState()?.months ?? []}>
                          {(m) => (
                            <View class="py-2.5 px-1 border-b border-border flex-row items-center justify-between gap-2">
                              <View class="gap-0.5">
                                <Text class="text-sm font-medium text-foreground">
                                  {`${m().month} 月 · ${m().userType || "标准套餐"}`}
                                </Text>
                                <Text class="text-xs text-muted-foreground">
                                  {`时长 ${(m().usedTimeMin / 60).toFixed(1)} 小时`}
                                </Text>
                              </View>
                              <View class="items-end gap-0.5 shrink-0">
                                <Text class="text-sm font-semibold text-foreground">
                                  {formatFlowMb(m().usedFlowMb)}
                                </Text>
                                <Text class="text-xs text-muted-foreground">
                                  {`基础 ¥${m().baseMoney.toFixed(2)} · 额外 ¥${m().usedMoney.toFixed(2)}`}
                                </Text>
                              </View>
                            </View>
                          )}
                        </Each>
                      </View>
                    }
                  >
                    <List
                      each={yearlyBillState()?.months ?? []}
                      keyExtractor={(m) => m.id}
                      class="h-64"
                    >
                      {(m) => (
                        <View class="py-2.5 px-1 border-b border-border flex-row items-center justify-between gap-2">
                          <View class="gap-0.5">
                            <Text class="text-sm font-medium text-foreground">
                              {`${m().month} 月 · ${m().userType || "标准套餐"}`}
                            </Text>
                            <Text class="text-xs text-muted-foreground">
                              {`时长 ${(m().usedTimeMin / 60).toFixed(1)} 小时`}
                            </Text>
                          </View>
                          <View class="items-end gap-0.5">
                            <Text class="text-sm font-semibold text-foreground">
                              {formatFlowMb(m().usedFlowMb)}
                            </Text>
                            <Text class="text-xs text-muted-foreground">
                              {`基础 ¥${m().baseMoney.toFixed(2)} · 额外 ¥${m().usedMoney.toFixed(2)}`}
                            </Text>
                          </View>
                        </View>
                      )}
                    </List>
                  </If>
                </View>
              </If>
            </Card>
          </View>
        </If>

        {/* Tab 4: Dormitory Electric Bill */}
        <If when={activeTab() === "electric"}>
          <Card
            title="宿舍电费余额与每日均耗"
            description="每日自动去重记录一次余量快照并计算均耗趋势"
          >
            <View class="flex-row flex-wrap items-end gap-3">
              <Input
                label="电表号"
                placeholder="输入宿舍电表编号..."
                value={ammeterInput()}
                testID="input-ammeter"
                onChangeText={(v) => ammeterInput.set(v)}
                class="flex-1 min-w-48"
              />
              <Button
                label="查询并记录今日电费"
                busy={isAnalyticsLoading()}
                testID="btn-query-ammeter"
                onPress={async () => {
                  const num = ammeterInput().trim();
                  if (num) {
                    await updateSettings({ ammeterNumber: num });
                    await queryAndRecordAmmeter(num);
                  }
                }}
              >
                <Icon name="zap" size={14} tone="primary-foreground" />
              </Button>
            </View>

            <If
              when={Boolean(electricLedgerState()) && (electricLedgerState()?.readings.length ?? 0) > 0}
              else={
                <EmptyState
                  icon="zap"
                  title="暂无本地电费历史记录"
                  description="输入电表号并查询一次后，将自动积累每日电量与平均日耗。"
                />
              }
            >
              <View class="gap-4">
                <View class="flex-row flex-wrap gap-3">
                  <View class="flex-1 min-w-44 bg-muted/40 rounded-(--radius) p-3 gap-0.5">
                    <Text class="text-xs text-muted-foreground">最新剩余电量</Text>
                    <Text class="text-xl font-bold text-foreground">
                      {`${(electricLedgerState()?.latestRemainKwh ?? 0).toFixed(1)} 度`}
                    </Text>
                  </View>
                  <View class="flex-1 min-w-44 bg-muted/40 rounded-(--radius) p-3 gap-0.5">
                    <Text class="text-xs text-muted-foreground">近期日均耗电</Text>
                    <Text class="text-xl font-bold text-foreground">
                      {`${(electricLedgerState()?.latestAverageKwh ?? 0).toFixed(2)} 度/天`}
                    </Text>
                  </View>
                </View>

                <LineChart
                  data={electricLine()}
                  accessibilityLabel="宿舍剩余电量折线图"
                />

                <If
                  when={platform.desktop}
                  else={
                    <View class="w-full min-w-0 gap-2">
                      <Each of={showAllReadings() ? (electricLedgerState()?.readings ?? []) : (electricLedgerState()?.readings ?? []).slice(0, 30)}>
                        {(r) => (
                          <View class="py-2 px-1 border-b border-border flex-row items-center justify-between">
                            <Text class="text-xs font-medium text-foreground">
                              {normalizeDateText(r().date) || "--"}
                            </Text>
                            <Text class="text-xs text-muted-foreground">
                              {`余 ${r().remainKwh.toFixed(1)} 度 · 日均 ${r().dailyAverageKwh.toFixed(2)} 度`}
                            </Text>
                          </View>
                        )}
                      </Each>
                      <If when={!showAllReadings() && (electricLedgerState()?.readings.length ?? 0) > 30}>
                        <Button
                          size="sm"
                          variant="outline"
                          class="w-full"
                          label={`展开全部 (${electricLedgerState()?.readings.length ?? 0} 条)`}
                          onPress={() => showAllReadings.set(true)}
                        />
                      </If>
                    </View>
                  }
                >
                  <List
                    each={electricLedgerState()?.readings ?? []}
                    keyExtractor={(r) => r.id}
                    class="h-56"
                  >
                    {(r) => (
                      <View class="py-2 px-1 border-b border-border flex-row items-center justify-between">
                        <Text class="text-xs font-medium text-foreground">
                          {normalizeDateText(r().date) || "--"}
                        </Text>
                        <Text class="text-xs text-muted-foreground">
                          {`余 ${r().remainKwh.toFixed(1)} 度 · 日均 ${r().dailyAverageKwh.toFixed(2)} 度`}
                        </Text>
                      </View>
                    )}
                  </List>
                </If>
              </View>
            </If>
          </Card>
        </If>
      </View>
      <If when={!platform.desktop}>
        <Sheet open={usageDetailOpen()} title={`${selectedBucket()?.dateIso ?? ""} 用量明细`} onOpenChange={(open) => usageDetailOpen.set(open)}>
          <If when={selectedBucket() !== null}>
            <UsageDetail bucket={selectedBucket()!} onLogs={() => openSelectedLogs()} />
          </If>
        </Sheet>
      </If>
    </Scroll>
  );
}
