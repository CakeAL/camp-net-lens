import { Text, View } from "nsh";
import { Switch as BaseSwitch } from "nsh/base";
import { mobileControlHeight } from "./controlSize";

export interface SwitchProps {
  label?: string;
  description?: string;
  checked?: boolean;
  disabled?: boolean;
  testID?: string;
  onChange?: (checked: boolean) => void;
}

/** Semantic toggle switch wrapper over `nsh/base` `Switch`. */
export function Switch(props: SwitchProps) {
  return (
    <BaseSwitch
      checked={Boolean(props.checked)}
      disabled={props.disabled}
      testID={props.testID}
      accessibilityLabel={props.label ?? "开关"}
      onChange={(ev) => props.onChange?.(ev.checked)}
      class={`flex-row items-center justify-between gap-3 py-1 ${mobileControlHeight}`}
      trackClass="w-10 h-6 rounded-full bg-input checked:bg-primary p-0.5 justify-center transition-colors motion-reduce:transition-none"
      thumbClass="w-5 h-5 rounded-full bg-background translate-x-0 checked:translate-x-4 transition-transform motion-reduce:transition-none"
    >
      <If when={Boolean(props.label || props.description)}>
        <View class="flex-1 min-w-0 gap-0.5">
          <If when={Boolean(props.label)}>
            <Text class="text-sm font-medium text-foreground">{props.label}</Text>
          </If>
          <If when={Boolean(props.description)}>
            <Text class="text-xs text-muted-foreground">{props.description}</Text>
          </If>
        </View>
      </If>
    </BaseSwitch>
  );
}
