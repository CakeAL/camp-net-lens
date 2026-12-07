import { Text, View, platform, reduceMotion, type JSX } from "nsh";
import { Collapsible as BaseCollapsible } from "nsh/base";
import { Icon } from "./Icon";
import { mobileControlHeight } from "./controlSize";

export interface CollapsibleProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  variant?: "card" | "button";
  headerRight?: JSX.Element;
  testID?: string;
  class?: string;
  children?: JSX.Element;
}

/**
 * Animated accordion/collapsible section wrapping `nsh/base` `Collapsible`.
 * Respects `reduceMotion()` automatically via `reveal`.
 */
export function Collapsible(props: CollapsibleProps) {
  const isButton = () => props.variant === "button";

  return (
    <BaseCollapsible
      open={props.open}
      reveal={!reduceMotion()}
      class={
        isButton()
          ? `border border-border rounded-lg bg-card/85 overflow-hidden ${props.class ?? ""}`
          : `border border-border rounded-lg bg-card/85 p-3.5 gap-2 ${props.class ?? ""}`
      }
      content={<View class={isButton() ? "px-4 pb-4 pt-1 gap-2" : "pt-2 gap-2"}>{props.children}</View>}
    >
      <View
        role="button"
        focusable={true}
        testID={props.testID}
        accessibilityLabel={props.title}
        accessibilityState={{ expanded: props.open }}
        onPress={() => props.onOpenChange(!props.open)}
        class={`${
          isButton()
            ? "flex-row items-center justify-between gap-2 px-4 py-2.5 hover:bg-accent/50 active:opacity-80 focus-visible:ring-2 focus-visible:ring-ring"
            : `${platform.desktop ? "flex-row items-center justify-between" : ""} gap-2 py-0.5 hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring rounded-sm`
        } ${mobileControlHeight}`}
      >
        <View class={`${isButton() || platform.desktop ? "flex-1" : ""} min-w-0 flex-row items-center gap-2`}>
          <Icon
            name={props.open ? "chevron-up" : "chevron-down"}
            size={15}
            tone="muted"
          />
          <View class="flex-1 min-w-0 gap-0.5">
            <Text class="text-sm font-medium text-foreground">{props.title}</Text>
            <If when={Boolean(props.subtitle)}>
              <Text class="text-xs text-muted-foreground">{props.subtitle}</Text>
            </If>
          </View>
        </View>
        {props.headerRight}
      </View>
    </BaseCollapsible>
  );
}
