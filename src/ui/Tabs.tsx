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
  glass?: boolean;
  testID?: string;
  onChange: (id: string) => void;
}

/** Segmented tabs or a labeled navigation bar (optionally floating liquid glass on Android 13+). */
export function Tabs(props: TabsProps) {
  const navigation = () => props.variant === "navigation";
  const floatingGlass = () => navigation() && Boolean(props.glass);
  return (
    <BaseTabs
      orientation="horizontal"
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? "视图切换"}
      style={floatingGlass() ? { glassEffect: "clear interactive", backdropFilter: "blur(16px)" } : undefined}
      class={`flex-row items-center ${floatingGlass() ? "p-1.5 gap-0.5 rounded-full border border-foreground/15 bg-transparent" : navigation() ? "p-1 gap-1 bg-card border border-border rounded-xl" : "p-1 gap-1 bg-muted rounded-lg"} ${props.class ?? ""}`}
      indicatorClass={floatingGlass()
        ? "inset-y-1.5 rounded-full bg-primary/20"
        : navigation()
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
            class={`${platform.desktop ? "px-3" : "flex-1 min-w-0 px-1"} ${mobileControlHeight} ${floatingGlass() ? "gap-0.5 rounded-full active:opacity-75" : navigation() ? "gap-1 rounded-(--radius) active:opacity-75" : "rounded-(--radius)"} py-1.5 items-center justify-center focus-visible:ring-2 focus-visible:ring-ring`}
          >
            <If when={Boolean(item().icon)}>
              <Icon name={item().icon!} size={floatingGlass() ? 19 : 20} tone={props.value === item().id ? "primary" : "muted"} />
            </If>
            <Text
              class={
                props.value === item().id
                  ? `${floatingGlass() ? "text-[11px]" : "text-xs"} text-center font-semibold ${navigation() ? "text-primary" : "text-foreground"}`
                  : `${floatingGlass() ? "text-[11px]" : "text-xs"} text-center font-medium text-muted-foreground`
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
