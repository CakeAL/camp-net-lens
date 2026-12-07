import { Text, View } from "nsh";

export type BadgeVariant = "neutral" | "primary" | "success" | "warning" | "destructive" | "outline";

export interface BadgeProps {
  label: string;
  variant?: BadgeVariant;
  class?: string;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-secondary border border-border",
  primary: "bg-primary border border-primary",
  success: "bg-secondary border border-border",
  warning: "bg-secondary border border-border",
  destructive: "bg-destructive border border-destructive",
  outline: "bg-transparent border border-border",
};

const BADGE_TEXT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "text-secondary-foreground",
  primary: "text-primary-foreground",
  success: "text-chart-3",
  warning: "text-chart-4",
  destructive: "text-destructive-foreground",
  outline: "text-muted-foreground",
};

/** Compact status pill driven exclusively by theme tokens. */
export function Badge(props: BadgeProps) {
  return (
    <View
      class={`px-2 py-0.5 rounded-full self-start ${BADGE_CLASSES[props.variant ?? "neutral"]} ${props.class ?? ""}`}
    >
      <Text class={`text-xs font-medium ${BADGE_TEXT_CLASSES[props.variant ?? "neutral"]}`}>
        {props.label}
      </Text>
    </View>
  );
}
