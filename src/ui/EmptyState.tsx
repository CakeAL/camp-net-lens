import { Text, View, type JSX } from "nsh";
import { Icon, type IconName } from "./Icon";

export interface EmptyStateProps {
  icon?: IconName;
  title: string;
  description?: string;
  action?: JSX.Element;
}

/** Neutral empty state block shown when lists/charts have no matching data. */
export function EmptyState(props: EmptyStateProps) {
  return (
    <View class="border border-dashed border-border rounded-lg p-6 items-center justify-center gap-2.5 bg-card/50">
      <View class="w-10 h-10 rounded-full bg-muted items-center justify-center">
        <Icon name={props.icon ?? "info"} size={18} tone="muted" />
      </View>
      <Text class="text-sm font-medium text-foreground text-center">{props.title}</Text>
      <If when={Boolean(props.description)}>
        <Text class="text-xs text-muted-foreground text-center max-w-sm">
          {props.description}
        </Text>
      </If>
      <If when={Boolean(props.action)}>
        <View class="pt-1">{props.action}</View>
      </If>
    </View>
  );
}
