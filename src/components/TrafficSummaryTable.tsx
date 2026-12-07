import { Text, View } from "nsh";
import type { JsOnlineLogPage } from "camp-net-native";
import { formatFlowMb } from "../pages/OverviewPage";
import { Card } from "../ui";

export interface TrafficSummaryTableProps {
  title: string;
  page: JsOnlineLogPage | null;
}

/**
 * Dual-stack & billing summary grid matching `ustb-wifi-tools` `SummaryTable`
 * using Proposal A semantic tokens.
 */
export function TrafficSummaryTable(props: TrafficSummaryTableProps) {
  const ipv4Down = () => props.page?.ipv4DownMb ?? 0;
  const ipv4Up = () => props.page?.ipv4UpMb ?? 0;
  const ipv6Down = () => props.page?.ipv6DownMb ?? 0;
  const ipv6Up = () => props.page?.ipv6UpMb ?? 0;
  const cost = () => props.page?.totalCostMoney ?? 0;
  const hours = () => (props.page?.totalTimeMin ?? 0) / 60;
  const totalFlow = () => props.page?.totalFlowMb ?? 0;
  const count = () => props.page?.totalCount ?? 0;

  return (
    <Card title={props.title} description={`共 ${count()} 条上下线会话记录`}>
      <View class="border border-border rounded-(--radius) overflow-hidden">
        <View
          class="bg-muted/50 border-b border-border"
          style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}
        >
          <View class="px-3 py-2 border-r border-border min-w-0">
            <Text class="text-[11px] font-medium text-muted-foreground">IPv4 下行</Text>
          </View>
          <View class="px-3 py-2 border-r border-border min-w-0">
            <Text class="text-[11px] font-medium text-muted-foreground">IPv4 上行</Text>
          </View>
          <View class="px-3 py-2 border-r border-border min-w-0">
            <Text class="text-[11px] font-medium text-muted-foreground">IPv6 下行</Text>
          </View>
          <View class="px-3 py-2 min-w-0">
            <Text class="text-[11px] font-medium text-muted-foreground">IPv6 上行</Text>
          </View>
        </View>

        <View
          class="border-b border-border bg-card/50"
          style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}
        >
          <View class="px-3 py-2.5 border-r border-border min-w-0">
            <Text class="text-sm font-semibold text-foreground">{formatFlowMb(ipv4Down())}</Text>
          </View>
          <View class="px-3 py-2.5 border-r border-border min-w-0">
            <Text class="text-sm font-semibold text-foreground">{formatFlowMb(ipv4Up())}</Text>
          </View>
          <View class="px-3 py-2.5 border-r border-border min-w-0">
            <Text class="text-sm font-semibold text-foreground">{formatFlowMb(ipv6Down())}</Text>
          </View>
          <View class="px-3 py-2.5 min-w-0">
            <Text class="text-sm font-semibold text-foreground">{formatFlowMb(ipv6Up())}</Text>
          </View>
        </View>

        <View
          class="bg-muted/35"
          style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}
        >
          <View class="px-3 py-2.5 border-r border-border gap-0.5 min-w-0">
            <Text class="text-[11px] text-muted-foreground">计费金额</Text>
            <Text class="text-sm font-semibold text-foreground">{`¥ ${cost().toFixed(2)}`}</Text>
          </View>
          <View class="px-3 py-2.5 border-r border-border gap-0.5 min-w-0">
            <Text class="text-[11px] text-muted-foreground">使用时长</Text>
            <Text class="text-sm font-semibold text-foreground">{`${hours().toFixed(1)} h`}</Text>
          </View>
          <View class="px-3 py-2.5 gap-0.5 min-w-0">
            <Text class="text-[11px] text-muted-foreground">总消耗流量</Text>
            <Text class="text-sm font-semibold text-foreground">{formatFlowMb(totalFlow())}</Text>
          </View>
        </View>
      </View>
    </Card>
  );
}
