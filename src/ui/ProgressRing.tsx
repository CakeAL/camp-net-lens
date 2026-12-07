import { Text, View, token } from "nsh";
import { Arc, Plot } from "nsh/base/plot";
import { chartMotion } from "../theme/motion";

export interface ProgressRingProps {
  /** Completion ratio clamped between 0 and 1. */
  progress: number;
  /** Diameter in logical points (default 76). */
  size?: number;
  /** Center percentage/value label. */
  label?: string;
  /** Subtitle below center label. */
  sublabel?: string;
  /** Accent token variant (`primary`, `success`, `warning`, `destructive`). */
  tone?: "primary" | "success" | "warning" | "destructive";
}

function ringFillToken(tone: ProgressRingProps["tone"]): string {
  switch (tone) {
    case "success":
      return token("chart-3");
    case "warning":
      return token("chart-4");
    case "destructive":
      return token("destructive");
    default:
      return token("primary");
  }
}

/** Circular quota gauge built on `nsh/base/plot` `<Plot>` + `<Arc>`. */
export function ProgressRing(props: ProgressRingProps) {
  const ratio = () => Math.max(0, Math.min(1, props.progress));
  const boxSize = () => props.size ?? 76;

  return (
    <View
      class="items-center justify-center relative"
      style={{ width: boxSize(), height: boxSize() }}
    >
      <Plot
        data={[]}
        interactive={false}
        motion={chartMotion()}
        style={{ width: boxSize(), height: boxSize() }}
        accessibilityLabel={props.label ?? "进度环"}
      >
        <Arc
          startAngle={0}
          endAngle={Math.PI * 2}
          innerRadius="74%"
          outerRadius="98%"
          style={{ fill: token("muted") }}
        />
        <Arc
          startAngle={0}
          endAngle={Math.max(0.02, ratio() * Math.PI * 2)}
          innerRadius="74%"
          outerRadius="98%"
          cornerRadius={4}
          style={{ fill: ringFillToken(props.tone) }}
        />
      </Plot>
      <View class="absolute inset-0 items-center justify-center">
        <If when={Boolean(props.label)}>
          <Text class="text-xs font-semibold text-foreground">{props.label}</Text>
        </If>
        <If when={Boolean(props.sublabel)}>
          <Text class="text-[10px] text-muted-foreground">{props.sublabel}</Text>
        </If>
      </View>
    </View>
  );
}
