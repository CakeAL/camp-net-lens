import { Text, platform } from "nsh";
import { Tab as BaseTab, Tabs as BaseTabs } from "nsh/base";
import { mobileControlHeight } from "./controlSize";

export interface TabOption {
  id: string;
  label: string;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabOption[];
  value: string;
  accessibilityLabel?: string;
  class?: string;
  onChange: (id: string) => void;
}

/** Segmented tab bar over `nsh/base` `Tabs` and `Tab`. */
export function Tabs(props: TabsProps) {
  return (
    <BaseTabs
      orientation="horizontal"
      accessibilityLabel={props.accessibilityLabel ?? "视图切换"}
      class={`flex-row items-center bg-muted p-1 rounded-lg gap-1 ${props.class ?? ""}`}
      indicatorClass="inset-y-1 bg-card rounded-(--radius) border border-border"
    >
      <Each of={props.items}>
        {(item) => (
          <BaseTab
            selected={props.value === item().id}
            disabled={item().disabled}
            onPress={() => props.onChange(item().id)}
            class={`${platform.desktop ? "px-3" : "flex-1 min-w-0 px-1"} ${mobileControlHeight} py-1.5 rounded-(--radius) items-center justify-center focus-visible:ring-2 focus-visible:ring-ring`}
          >
            <Text
              class={
                props.value === item().id
                  ? "text-xs text-center font-semibold text-foreground"
                  : "text-xs text-center font-medium text-muted-foreground"
              }
            >
              {item().label}
            </Text>
          </BaseTab>
        )}
      </Each>
    </BaseTabs>
  );
}
