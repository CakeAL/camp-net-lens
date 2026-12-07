import { List, Scroll, Text, View, signal } from "nsh";
import {
  NINE_HEATMAP_METRICS,
  activeProvider,
  appSettings,
  buildNineMetricHeatmap,
  electricLedgerState,
  isAnalyticsLoading,
  loadElectricLedgerCache,
  loadOnlineLogs,
  loadYearlyBill,
  onlineLogsState,
  queryAndRecordAmmeter,
  sessionSnapshot,
  updateSettings,
  yearlyBillState,
} from "../store";
import {
  Badge,
  BarChart,
  Button,
  Card,
  EmptyState,
  HeatmapChart,
  Icon,
  Input,
  LineChart,
  SectionHeader,
  Select,
  Tabs,
} from "../ui";
import { formatFlowMb } from "./OverviewPage";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Analytics workspace covering Annual Bill, Virtualized Connection Logs,
 * 9-metric Activity Heatmap, and Dormitory Electric Balance Ledger.
 */
export function AnalyticsPage() {
  const activeTab = signal("bill");
  const currentYear = new Date().getFullYear();
  const selectedYear = signal(String(currentYear));
  const startDate = signal(daysAgoIso(30));
  const endDate = signal(todayIso());
  const ammeterInput = signal(appSettings().ammeterNumber);

  if (appSettings().ammeterNumber) {
    void loadElectricLedgerCache(appSettings().ammeterNumber);
  }

  const caps = () => activeProvider()?.capabilities;
  const authed = () => sessionSnapshot().authenticated;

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
    <Scroll class="flex-1 bg-transparent" testID="analytics-page">
      <View class="p-4 gap-4 max-w-5xl w-full self-center">
        <SectionHeader
          title="流量账单与宿舍电费"
          subtitle="年度计费分析、虚拟化连接流水、九维热力图与每日电费台账"
        />

        <Tabs
          value={activeTab()}
          onChange={(v) => activeTab.set(v)}
          items={[
            { id: "bill", label: "年度账单", disabled: !caps()?.yearlyBill },
            { id: "logs", label: "连接流水", disabled: !caps()?.onlineLogs },
            { id: "heatmap", label: "九维热力图", disabled: !caps()?.onlineLogs },
            { id: "electric", label: "宿舍电费", disabled: !caps()?.ammeter },
          ]}
        />

        {/* Tab 1: Yearly Bill */}
        <If when={activeTab() === "bill"}>
          <View class="gap-4">
            <Card
              title="年度消费与流量统计"
              headerRight={
                <View class="flex-row items-center gap-2">
                  <Select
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
                  <Button
                    size="sm"
                    label="查询"
                    busy={isAnalyticsLoading()}
                    disabled={!authed()}
                    onPress={() => void loadYearlyBill(Number(selectedYear()))}
                  >
                    <Icon name="refresh-cw" size={14} tone="primary-foreground" />
                  </Button>
                </View>
              }
            >
              <If
                when={Boolean(yearlyBillState())}
                else={
                  <EmptyState
                    icon="bar-chart-3"
                    title={authed() ? "点击查询加载年度账单" : "请先登录校园网自助服务"}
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
                </View>
              </If>
            </Card>
          </View>
        </If>

        {/* Tab 2: Online Logs */}
        <If when={activeTab() === "logs"}>
          <Card title="连接流水明细">
            <View class="flex-row flex-wrap items-end gap-3">
              <Input
                label="开始日期"
                value={startDate()}
                onChangeText={(v) => startDate.set(v)}
                class="flex-1 min-w-40"
              />
              <Input
                label="结束日期"
                value={endDate()}
                onChangeText={(v) => endDate.set(v)}
                class="flex-1 min-w-40"
              />
              <Button
                label="拉取流水"
                busy={isAnalyticsLoading()}
                disabled={!authed()}
                onPress={() => void loadOnlineLogs(startDate().trim(), endDate().trim())}
              >
                <Icon name="search" size={14} tone="primary-foreground" />
              </Button>
            </View>

            <If
              when={Boolean(onlineLogsState()) && (onlineLogsState()?.entries.length ?? 0) > 0}
              else={
                <EmptyState
                  icon="activity"
                  title={authed() ? "暂无匹配的连接流水" : "请先登录校园网自助服务"}
                  description="选择起止日期后点击拉取流水，即可同时为九维热力图提供数据。"
                />
              }
            >
              <View class="gap-3">
                <View class="flex-row flex-wrap gap-2">
                  <Badge label={`共 ${onlineLogsState()?.totalCount ?? 0} 次会话`} />
                  <Badge
                    label={`合计 ${formatFlowMb(onlineLogsState()?.totalFlowMb ?? 0)}`}
                    variant="primary"
                  />
                  <Badge
                    label={`消费 ¥${(onlineLogsState()?.totalCostMoney ?? 0).toFixed(2)}`}
                    variant="outline"
                  />
                </View>

                <List
                  each={onlineLogsState()?.entries ?? []}
                  keyExtractor={(e) => e.id}
                  class="h-80"
                >
                  {(entry) => (
                    <View class="py-2.5 px-1 border-b border-border flex-row items-center justify-between gap-2">
                      <View class="flex-1 gap-0.5">
                        <Text class="text-xs font-medium text-foreground">
                          {new Date(entry().loginTimeMs).toLocaleString()}
                        </Text>
                        <Text class="text-[11px] text-muted-foreground">
                          {`IPv4: ${entry().ipv4Addr || "--"} · IPv6: ${entry().ipv6Addr || "--"}`}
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
              </View>
            </If>
          </Card>
        </If>

        {/* Tab 3: 9-Metric Heatmap */}
        <If when={activeTab() === "heatmap"}>
          <Card
            title="九维周内强度热力图"
            description={`覆盖指标：${NINE_HEATMAP_METRICS.join(" · ")}`}
            headerRight={
              <Button
                size="sm"
                label="加载近一年数据"
                busy={isAnalyticsLoading()}
                disabled={!authed()}
                onPress={() => void loadOnlineLogs(daysAgoIso(365), todayIso())}
              />
            }
          >
            <If
              when={Boolean(onlineLogsState()) && (onlineLogsState()?.entries.length ?? 0) > 0}
              else={
                <EmptyState
                  icon="sparkles"
                  title="尚未加载热力图样本"
                  description="点击右上角“加载近一年数据”或在连接流水页查询任意时间段即可渲染 9 维分布。"
                />
              }
            >
              <HeatmapChart
                data={buildNineMetricHeatmap(onlineLogsState())}
                height={260}
                accessibilityLabel="九维校园网使用强度热力图"
              />
            </If>
          </Card>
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

                <List
                  each={electricLedgerState()?.readings ?? []}
                  keyExtractor={(r) => r.id}
                  class="h-56"
                >
                  {(r) => (
                    <View class="py-2 px-1 border-b border-border flex-row items-center justify-between">
                      <Text class="text-xs font-medium text-foreground">{r().date}</Text>
                      <Text class="text-xs text-muted-foreground">
                        {`余 ${r().remainKwh.toFixed(1)} 度 · 日均 ${r().dailyAverageKwh.toFixed(2)} 度`}
                      </Text>
                    </View>
                  )}
                </List>
              </View>
            </If>
          </Card>
        </If>
      </View>
    </Scroll>
  );
}
