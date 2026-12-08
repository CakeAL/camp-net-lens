import { Text, platform } from "nsh";
import { Tab as BaseTab, Tabs as BaseTabs } from "nsh/base";
import { mobileControlHeight } from "./controlSize";
import { Icon, type IconName } from "./Icon";

export interface TabOption {
  id: string;
  label: string;
  icon?: IconName;
  accessibilityLabel?: string;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabOption[];
  value: string;
  accessibilityLabel?: string;
  class?: string;
  variant?: "segmented" | "navigation";
  testID?: string;
  onChange: (id: string) => void;
}

/** Segmented tabs or a labeled navigation bar. */
export function Tabs(props: TabsProps) {
  const navigation = () => props.variant === "navigation";
  return (
    <BaseTabs
      orientation="horizontal"
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? "视图切换"}
      class={`flex-row items-center p-1 gap-1 ${navigation() ? "bg-card border border-border rounded-xl" : "bg-muted rounded-lg"} ${props.class ?? ""}`}
      indicatorClass={navigation()
        ? "inset-y-1 rounded-lg bg-primary/10"
        : "inset-y-1 bg-card rounded-(--radius) border border-border"}
    >
      <Each of={props.items}>
        {(item) => (
          <BaseTab
            selected={props.value === item().id}
            disabled={item().disabled}
            accessibilityLabel={item().accessibilityLabel}
            onPress={() => props.onChange(item().id)}
            class={`${platform.desktop ? "px-3" : "flex-1 min-w-0 px-1"} ${mobileControlHeight} ${navigation() ? "gap-1 active:opacity-75" : ""} py-1.5 rounded-(--radius) items-center justify-center focus-visible:ring-2 focus-visible:ring-ring`}
          >
            <If when={Boolean(item().icon)}>
              <Icon name={item().icon!} size={20} tone={props.value === item().id ? "primary" : "muted"} />
            </If>
            <Text
              class={
                props.value === item().id
                  ? `text-xs text-center font-semibold ${navigation() ? "text-primary" : "text-foreground"}`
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
