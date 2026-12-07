import { Text, View, type JSX } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { mobileControlHeight, mobileControlWidth } from "./controlSize";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "destructive";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface AppButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  label?: string;
  disabled?: boolean;
  busy?: boolean;
  selected?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  class?: string;
  tooltip?: JSX.Element;
  onPress?: () => void;
  children?: JSX.Element;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-primary hover:opacity-90 active:scale-95 disabled:opacity-45 border border-primary",
  secondary:
    "bg-secondary hover:bg-accent active:scale-95 disabled:opacity-45 border border-border",
  outline:
    "bg-card hover:bg-accent active:scale-95 disabled:opacity-45 border border-border",
  ghost:
    "bg-transparent hover:bg-accent active:scale-95 disabled:opacity-45",
  destructive:
    "bg-destructive hover:opacity-90 active:scale-95 disabled:opacity-45 border border-destructive",
};

const TEXT_CLASSES: Record<ButtonVariant, string> = {
  primary: "text-primary-foreground",
  secondary: "text-secondary-foreground",
  outline: "text-foreground",
  ghost: "text-foreground",
  destructive: "text-destructive-foreground",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 rounded-(--radius)",
  md: "h-9 px-4 rounded-(--radius)",
  lg: "h-11 px-5 rounded-(--radius)",
  icon: "h-9 w-9 rounded-(--radius)",
};

/** Styled button wrapper over `nsh/base` `Button`. */
export function Button(props: AppButtonProps) {
  return (
    <BaseButton
      disabled={Boolean(props.disabled || props.busy)}
      busy={Boolean(props.busy)}
      selected={props.selected}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      accessibilityHint={props.accessibilityHint}
      testID={props.testID}
      tooltip={props.tooltip}
      onPress={props.onPress}
      class={`flex-row items-center justify-center gap-2 max-w-full transition-transform motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring ${VARIANT_CLASSES[props.variant ?? "primary"]} ${SIZE_CLASSES[props.size ?? "md"]} ${mobileControlHeight} ${mobileControlWidth} ${props.class ?? ""}`}
    >
      <View class="flex-row items-center justify-center gap-2 min-w-0">
        <If when={props.label !== undefined && props.label !== ""}>
          <Text class={`text-sm font-medium text-center shrink ${TEXT_CLASSES[props.variant ?? "primary"]}`}>
            {props.label}
          </Text>
        </If>
        {props.children}
      </View>
    </BaseButton>
  );
}
