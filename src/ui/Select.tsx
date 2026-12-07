import { Text, View } from "nsh";
import { Select as BaseSelect, type SelectItem } from "nsh/base";
import { Icon } from "./Icon";
import { mobileControlHeight } from "./controlSize";

export interface AppSelectProps {
  label?: string;
  items: SelectItem[];
  value?: string | null;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  testID?: string;
  class?: string;
  onChange?: (value: string | null) => void;
}

/** Semantic dropdown / mobile action sheet select over `nsh/base` `Select`. */
export function Select(props: AppSelectProps) {
  const selectedTitle = () => {
    const found = props.items.find((it) => it.value === props.value);
    return found?.title ?? props.placeholder ?? "请选择";
  };

  return (
    <View class={`min-w-0 max-w-full gap-1.5 ${props.class ?? ""}`}>
      <If when={Boolean(props.label)}>
        <Text class="text-xs font-medium text-foreground">{props.label}</Text>
      </If>
      <BaseSelect
        items={props.items}
        value={props.value ?? null}
        placeholder={props.placeholder ?? "请选择"}
        disabled={props.disabled}
        testID={props.testID}
        accessibilityLabel={props.label ?? props.placeholder ?? "选择器"}
        onChange={(ev) => props.onChange?.(ev.value)}
        popupClass="bg-popover border border-border rounded-lg p-1 shadow-md"
        itemClass="px-3 py-2 rounded-(--radius) text-sm text-popover-foreground focus:bg-accent selected:bg-secondary selected:font-medium"
        trigger={
          <View
            class={`${
              props.compact ? "h-8 px-2.5" : "h-9 px-3"
            } ${mobileControlHeight} bg-card border border-input rounded-(--radius) flex-row items-center justify-between gap-2 focus-visible:ring-2 focus-visible:ring-ring`}
          >
            <Text class={props.compact ? "shrink text-xs text-foreground" : "shrink text-sm text-foreground"}>
              {selectedTitle()}
            </Text>
            <Icon name="chevron-down" size={props.compact ? 12 : 14} tone="muted" />
          </View>
        }
      />
    </View>
  );
}
