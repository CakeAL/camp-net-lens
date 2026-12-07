import { Text, View, signal, token } from "nsh";
import { Bar, Cell, Grid, Line, Plot, PlotAxis } from "nsh/base/plot";
import { chartMotion } from "../theme/motion";

export interface ChartDatum {
  label: string;
  value: number;
  unit?: string;
}

export interface BarChartProps {
  data: ChartDatum[];
  height?: number;
  accessibilityLabel?: string;
  barToken?: "primary" | "chart-2" | "chart-3" | "chart-4";
}

/** Reactive bar chart built on `nsh/base/plot` with keyboard & pointer hover readout. */
export function BarChart(props: BarChartProps) {
  const hovered = signal<number | null>(null);
  const fillColor = () => token(props.barToken ?? "primary");

  return (
    <View class="gap-2">
      <Plot
        data={props.data}
        y="value"
        xScale={{ type: "band", paddingInner: 0.28, paddingOuter: 0.12 }}
        yScale={{ type: "linear" }}
        motion={chartMotion()}
        style={{ height: props.height ?? 190 }}
        class="pl-9 pr-2 pt-2 pb-6"
        accessibilityLabel={props.accessibilityLabel ?? "柱状图"}
        crossLineClass="w-full bg-accent/50 rounded-sm"
        onHoverChange={(ev) => hovered.set(ev.index)}
        tooltipContent={
          <If when={hovered() !== null && Boolean(props.data[hovered()!])}>
            <View class="bg-popover border border-border rounded-md px-2.5 py-1 shadow-sm">
              <Text class="text-xs font-medium text-popover-foreground">
                {`${props.data[hovered()!]?.label ?? ""}: ${props.data[hovered()!]?.value ?? 0}${props.data[hovered()!]?.unit ?? ""}`}
              </Text>
            </View>
          </If>
        }
      >
        <Grid style={{ stroke: token("border") }} />
        <PlotAxis
          placement="left"
          ticks={4}
          labelClass="text-[10px] text-muted-foreground pr-1"
          lineClass="w-px bg-border"
        />
        <PlotAxis
          placement="bottom"
          ticks={Math.min(6, Math.max(2, props.data.length))}
          format={(idx) => props.data[Math.round(idx)]?.label ?? ""}
          labelClass="text-[10px] text-muted-foreground pt-1"
          lineClass="h-px bg-border"
        />
        <Bar
          value="value"
          cornerRadii={{ topLeft: 4, topRight: 4 }}
          inactiveOpacity={0.5}
          style={{ fill: fillColor() }}
        />
      </Plot>
    </View>
  );
}

export interface LineChartProps {
  data: ChartDatum[];
  height?: number;
  accessibilityLabel?: string;
  lineToken?: "primary" | "chart-2" | "chart-3" | "chart-4";
}

/** Reactive trend line chart built on `nsh/base/plot`. */
export function LineChart(props: LineChartProps) {
  const hovered = signal<number | null>(null);
  const strokeColor = () => token(props.lineToken ?? "primary");

  return (
    <View class="gap-2">
      <Plot
        data={props.data}
        y="value"
        xScale={{ type: "point" }}
        yScale={{ type: "linear" }}
        motion={chartMotion()}
        style={{ height: props.height ?? 180 }}
        class="pl-9 pr-3 pt-2 pb-6"
        accessibilityLabel={props.accessibilityLabel ?? "折线图"}
        crossLineClass="w-px bg-border"
        dotClass="w-2.5 h-2.5 rounded-full bg-primary border border-background"
        onHoverChange={(ev) => hovered.set(ev.index)}
        tooltipContent={
          <If when={hovered() !== null && Boolean(props.data[hovered()!])}>
            <View class="bg-popover border border-border rounded-md px-2.5 py-1 shadow-sm">
              <Text class="text-xs font-medium text-popover-foreground">
                {`${props.data[hovered()!]?.label ?? ""}: ${props.data[hovered()!]?.value ?? 0}${props.data[hovered()!]?.unit ?? ""}`}
              </Text>
            </View>
          </If>
        }
      >
        <Grid style={{ stroke: token("border") }} />
        <PlotAxis
          placement="left"
          ticks={4}
          labelClass="text-[10px] text-muted-foreground pr-1"
          lineClass="w-px bg-border"
        />
        <PlotAxis
          placement="bottom"
          ticks={Math.min(6, Math.max(2, props.data.length))}
          format={(idx) => props.data[Math.round(idx)]?.label ?? ""}
          labelClass="text-[10px] text-muted-foreground pt-1"
          lineClass="h-px bg-border"
        />
        <Line
          y="value"
          curve="natural"
          dot={true}
          dotClass="w-2 h-2 rounded-full bg-primary"
          style={{ stroke: strokeColor(), strokeWidth: 2 }}
        />
      </Plot>
    </View>
  );
}

export interface HeatmapCellDatum {
  col: string;
  row: string;
  value: number;
  label?: string;
}

export interface HeatmapChartProps {
  data: HeatmapCellDatum[];
  height?: number;
  accessibilityLabel?: string;
}

/** Categorical OKLab-scaled heatmap built on `nsh/base/plot` `<Cell>`. */
export function HeatmapChart(props: HeatmapChartProps) {
  const hovered = signal<number | null>(null);

  return (
    <View class="gap-2">
      <Plot
        data={props.data}
        xScale={{ type: "band", paddingInner: 0.14 }}
        yScale={{ type: "band", paddingInner: 0.14 }}
        colorScale={{
          type: "sequential",
          range: [token("muted"), token("primary")],
          unknown: token("muted"),
        }}
        motion={chartMotion()}
        style={{ height: props.height ?? 180 }}
        class="pl-12 pr-2 pt-2 pb-6"
        accessibilityLabel={props.accessibilityLabel ?? "热力图"}
        onHoverChange={(ev) => hovered.set(ev.index)}
        tooltipContent={
          <If when={hovered() !== null && Boolean(props.data[hovered()!])}>
            <View class="bg-popover border border-border rounded-md px-2.5 py-1 shadow-sm">
              <Text class="text-xs font-medium text-popover-foreground">
                {`${props.data[hovered()!]?.col ?? ""} · ${props.data[hovered()!]?.row ?? ""}: ${props.data[hovered()!]?.label ?? props.data[hovered()!]?.value ?? 0}`}
              </Text>
            </View>
          </If>
        }
      >
        <PlotAxis placement="bottom" labelClass="text-[10px] text-muted-foreground pt-1" />
        <PlotAxis placement="left" labelClass="text-[10px] text-muted-foreground pr-1" />
        <Cell
          x="col"
          y="row"
          value="value"
          cornerRadii={4}
          inactiveOpacity={0.7}
          hoverCellClass="rounded-sm outline-2 outline-foreground"
        />
      </Plot>
    </View>
  );
}

export interface MultiSeriesRow {
  label: string;
  s1: number;
  s2: number;
  s3: number;
  s4: number;
}

export interface MultiLineChartProps {
  data: MultiSeriesRow[];
  seriesLabels: readonly [string, string, string, string];
  unit?: string;
  height?: number;
  accessibilityLabel?: string;
}

/** Multi-series 4-line traffic trend chart built on `nsh/base/plot`. */
export function MultiLineChart(props: MultiLineChartProps) {
  const hovered = signal<number | null>(null);
  const unit = () => props.unit ?? " MB";

  return (
    <View class="gap-2">
      <View class="flex-row flex-wrap items-center gap-3 px-1">
        <View class="flex-row items-center gap-1.5">
          <View class="w-2.5 h-2.5 rounded-full bg-chart-2" />
          <Text class="text-xs text-muted-foreground">{props.seriesLabels[0]}</Text>
        </View>
        <View class="flex-row items-center gap-1.5">
          <View class="w-2.5 h-2.5 rounded-full bg-chart-3" />
          <Text class="text-xs text-muted-foreground">{props.seriesLabels[1]}</Text>
        </View>
        <View class="flex-row items-center gap-1.5">
          <View class="w-2.5 h-2.5 rounded-full bg-chart-4" />
          <Text class="text-xs text-muted-foreground">{props.seriesLabels[2]}</Text>
        </View>
        <View class="flex-row items-center gap-1.5">
          <View class="w-2.5 h-2.5 rounded-full bg-chart-5" />
          <Text class="text-xs text-muted-foreground">{props.seriesLabels[3]}</Text>
        </View>
      </View>

      <Plot
        data={props.data}
        y="s1"
        xScale={{ type: "point" }}
        yScale={{ type: "linear" }}
        motion={chartMotion()}
        style={{ height: props.height ?? 260 }}
        class="pl-11 pr-3 pt-2 pb-6"
        accessibilityLabel={props.accessibilityLabel ?? "月度分日流量折线图"}
        crossLineClass="w-px bg-border"
        onHoverChange={(ev) => hovered.set(ev.index)}
        tooltipContent={
          <If when={hovered() !== null && Boolean(props.data[hovered()!])}>
            <View class="bg-popover border border-border rounded-md px-2.5 py-1.5 shadow-sm gap-0.5">
              <Text class="text-xs font-semibold text-popover-foreground">
                {props.data[hovered()!]?.label ?? ""}
              </Text>
              <Text class="text-[11px] text-muted-foreground">
                {`${props.seriesLabels[0]}: ${Math.round(props.data[hovered()!]?.s1 ?? 0)}${unit()} · ${props.seriesLabels[1]}: ${Math.round(props.data[hovered()!]?.s2 ?? 0)}${unit()}`}
              </Text>
              <Text class="text-[11px] text-muted-foreground">
                {`${props.seriesLabels[2]}: ${Math.round(props.data[hovered()!]?.s3 ?? 0)}${unit()} · ${props.seriesLabels[3]}: ${Math.round(props.data[hovered()!]?.s4 ?? 0)}${unit()}`}
              </Text>
            </View>
          </If>
        }
      >
        <Grid style={{ stroke: token("border") }} />
        <PlotAxis
          placement="left"
          ticks={4}
          labelClass="text-[10px] text-muted-foreground pr-1"
          lineClass="w-px bg-border"
        />
        <PlotAxis
          placement="bottom"
          ticks={Math.min(8, Math.max(2, props.data.length))}
          format={(idx) => props.data[Math.round(idx)]?.label ?? ""}
          labelClass="text-[10px] text-muted-foreground pt-1"
          lineClass="h-px bg-border"
        />
        <Line y="s1" curve="natural" dot={false} style={{ stroke: token("chart-2"), strokeWidth: 2 }} />
        <Line y="s2" curve="natural" dot={false} style={{ stroke: token("chart-3"), strokeWidth: 2 }} />
        <Line y="s3" curve="natural" dot={false} style={{ stroke: token("chart-4"), strokeWidth: 2 }} />
        <Line y="s4" curve="natural" dot={false} style={{ stroke: token("chart-5"), strokeWidth: 2 }} />
      </Plot>
    </View>
  );
}
