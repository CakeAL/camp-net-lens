import { Text, View, type JSX } from "nsh";
import { Dialog as BaseDialog } from "nsh/base";
import { Button } from "./Button";
import { Icon } from "./Icon";

export interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  size?: "md" | "lg";
  testID?: string;
  onOpenChange: (open: boolean) => void;
  footer?: JSX.Element;
  children?: JSX.Element;
}

/** Centered modal dialog wrapper over `nsh/base` `Dialog`. */
export function Dialog(props: DialogProps) {
  return (
    <BaseDialog
      open={props.open}
      testID={props.testID}
      accessibilityLabel={props.title}
      accessibilityDescription={props.description}
      closeOnEscape={true}
      closeOnBackdropPress={true}
      onOpenChange={(ev) => props.onOpenChange(ev.open)}
      backdropClass="bg-foreground/30"
      class={`m-auto ${props.size === "lg" ? "w-[560px] max-w-[94%]" : "w-[440px] max-w-[92%]"} bg-popover border border-border rounded-xl p-5 gap-4 shadow-lg`}
    >
      <View class="flex-row items-start justify-between gap-3">
        <View class="flex-1 gap-1">
          <Text class="text-base font-semibold text-popover-foreground">{props.title}</Text>
          <If when={Boolean(props.description)}>
            <Text class="text-xs text-muted-foreground">{props.description}</Text>
          </If>
        </View>
        <Button
          variant="ghost"
          size="icon"
          accessibilityLabel="关闭弹窗"
          onPress={() => props.onOpenChange(false)}
        >
          <Icon name="x" size={16} tone="muted" />
        </Button>
      </View>
      {props.children}
      <If when={Boolean(props.footer)}>
        <View class="flex-row items-center justify-end gap-2 pt-1">{props.footer}</View>
      </If>
    </BaseDialog>
  );
}
