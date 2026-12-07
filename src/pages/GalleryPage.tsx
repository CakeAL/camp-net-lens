import { Scroll, Text, View, signal } from "nsh";
import {
  ACCENT_PRESETS,
  accentModeSignal,
  appearanceSignal,
  applyAdaptiveTheme,
} from "../theme/themeEngine";
import {
  Badge,
  BarChart,
  Button,
  Card,
  Dialog,
  EmptyState,
  Icon,
  Input,
  LineChart,
  ProgressRing,
  SectionHeader,
  Select,
  Sheet,
  Skeleton,
  Switch,
  Tabs,
  confirmAlert,
  showToast,
} from "../ui";

/**
 * Interactive component & Proposal A theme gallery verifying light/dark schemes,
 * adaptive accent colors, NSH charts, and accessible controls.
 */
export function GalleryPage() {
  const tab = signal("controls");
  const textVal = signal("");
  const toggleVal = signal(true);
  const selectVal = signal<string | null>("ustb");
  const dialogOpen = signal(false);
  const sheetOpen = signal(false);

  const sampleBars = [
    { label: "1月", value: 18, unit: " GB" },
    { label: "2月", value: 12, unit: " GB" },
    { label: "3月", value: 34, unit: " GB" },
    { label: "4月", value: 28, unit: " GB" },
    { label: "5月", value: 41, unit: " GB" },
  ];

  return (
    <Scroll class="flex-1 bg-transparent">
      <View class="p-4 gap-4 max-w-4xl w-full min-w-0 self-center">
        <SectionHeader
          title="组件与主题画廊"
          subtitle="方案 A（NSH Official Neutral）+ 动态系统强调色"
          right={
            <View class="flex-row items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                label="浅色"
                onPress={() => applyAdaptiveTheme("light", accentModeSignal())}
              >
                <Icon name="sun" size={14} tone="foreground" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                label="深色"
                onPress={() => applyAdaptiveTheme("dark", accentModeSignal())}
              >
                <Icon name="moon" size={14} tone="foreground" />
              </Button>
            </View>
          }
        />

        <Card
          title="强调色预设切换"
          description={`当前外观: ${appearanceSignal()} · 当前强调色: ${accentModeSignal()}`}
        >
          <View class="flex-row flex-wrap gap-2">
            <Each of={[...ACCENT_PRESETS]}>
              {(preset) => (
                <Button
                  size="sm"
                  variant={accentModeSignal() === preset().id ? "primary" : "outline"}
                  label={preset().label}
                  onPress={() => applyAdaptiveTheme(appearanceSignal(), preset().id)}
                />
              )}
            </Each>
          </View>
        </Card>

        <Tabs
          value={tab()}
          onChange={(v) => tab.set(v)}
          items={[
            { id: "controls", label: "基础控件" },
            { id: "charts", label: "图表与环" },
            { id: "overlays", label: "弹窗与反馈" },
          ]}
        />

        <If when={tab() === "controls"}>
          <Card title="按钮、输入与选择">
            <View class="flex-row flex-wrap gap-2">
              <Button label="主按钮" onPress={() => showToast("主按钮已触发", "success")} />
              <Button variant="secondary" label="次按钮" />
              <Button variant="outline" label="描边" />
              <Button variant="ghost" label="幽灵" />
              <Button variant="destructive" label="危险操作" />
            </View>
            <View class="flex-row flex-wrap gap-2">
              <Badge label="在线" variant="success" />
              <Badge label="WebVPN" variant="primary" />
              <Badge label="注意" variant="warning" />
              <Badge label="错误" variant="destructive" />
            </View>
            <Input
              label="学号示例"
              placeholder="输入学号..."
              value={textVal()}
              onChangeText={(v) => textVal.set(v)}
            />
            <Select
              label="校园网配置"
              value={selectVal()}
              onChange={(v) => selectVal.set(v)}
              items={[
                { value: "ustb", title: "北京科技大学 (USTB)" },
                { value: "custom", title: "自定义高校 TOML" },
              ]}
            />
            <Switch
              label="校外自动切换 WebVPN"
              description="直连超时后自动走隧道验证"
              checked={toggleVal()}
              onChange={(v) => toggleVal.set(v)}
            />
          </Card>
        </If>

        <If when={tab() === "charts"}>
          <View class="gap-4">
            <Card title="环形配额与统计图表">
              <View class="flex-row flex-wrap items-center gap-4">
                <ProgressRing progress={0.68} label="68%" sublabel="剩余" />
                <ProgressRing progress={0.22} label="22%" sublabel="低余额" tone="warning" />
              </View>
              <BarChart data={sampleBars} accessibilityLabel="示例月流量柱状图" />
              <LineChart data={sampleBars} accessibilityLabel="示例趋势折线图" />
            </Card>
          </View>
        </If>

        <If when={tab() === "overlays"}>
          <Card title="反馈与占位组件">
            <View class="flex-row flex-wrap gap-2">
              <Button label="打开 Dialog" onPress={() => dialogOpen.set(true)} />
              <Button variant="outline" label="打开 Sheet" onPress={() => sheetOpen.set(true)} />
              <Button
                variant="destructive"
                label="确认弹窗"
                onPress={async () => {
                  const ok = await confirmAlert({
                    title: "确认操作",
                    description: "这是系统原生 AlertDialog 确认示例。",
                  });
                  showToast(ok ? "已确认" : "已取消", ok ? "success" : "info");
                }}
              />
            </View>
            <Skeleton height={20} />
            <EmptyState
              icon="wifi"
              title="暂无设备记录"
              description="连接校园网并登录后即可显示实时设备。"
            />
          </Card>
        </If>

        <Dialog
          open={dialogOpen()}
          title="示例弹窗"
          description="符合 NSH 原生模态规范"
          onOpenChange={(open) => dialogOpen.set(open)}
          footer={<Button label="完成" onPress={() => dialogOpen.set(false)} />}
        >
          <Text class="text-sm text-foreground">弹窗正文内容区域。</Text>
        </Dialog>

        <Sheet open={sheetOpen()} title="移动端底部抽屉" onOpenChange={(open) => sheetOpen.set(open)}>
          <Text class="text-sm text-foreground">支持下滑关闭与安全区适配。</Text>
        </Sheet>
      </View>
    </Scroll>
  );
}
