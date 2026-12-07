import { Text, View } from "nsh";
import { Input as BaseInput } from "nsh/base";
import { mobileControlHeight } from "./controlSize";

export interface InputProps {
  label?: string;
  hint?: string;
  value?: string;
  placeholder?: string;
  secureTextEntry?: boolean;
  disabled?: boolean;
  multiline?: boolean;
  testID?: string;
  class?: string;
  onChangeText?: (text: string) => void;
  onSubmitEditing?: () => void;
}

/** Styled text input over `nsh/base` `Input`. */
export function Input(props: InputProps) {
  return (
    <View class={`min-w-0 max-w-full gap-1.5 ${props.class ?? ""}`}>
      <If when={Boolean(props.label)}>
        <Text class="text-xs font-medium text-foreground">{props.label}</Text>
      </If>
      <BaseInput
        value={props.value}
        placeholder={props.placeholder}
        masked={props.secureTextEntry}
        multiline={props.multiline}
        readonly={Boolean(props.disabled)}
        testID={props.testID}
        accessibilityLabel={props.label ?? props.placeholder ?? "输入框"}
        onChange={(e) => props.onChangeText?.(e.value)}
        onSubmit={() => props.onSubmitEditing?.()}
        class={`${props.multiline ? "min-h-24 py-2" : `h-10 ${mobileControlHeight}`} px-3 bg-card text-foreground border border-input rounded-(--radius) text-sm focus-visible:ring-2 focus-visible:ring-ring`}
      />
      <If when={Boolean(props.hint)}>
        <Text class="text-xs text-muted-foreground">{props.hint}</Text>
      </If>
    </View>
  );
}
