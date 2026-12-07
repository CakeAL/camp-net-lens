import { Text, View, type JSX } from "nsh";
import { Sheet as BaseSheet } from "nsh/base";
import { Button } from "./Button";
import { Icon } from "./Icon";

export interface SheetProps {
  open: boolean;
  title?: string;
  description?: string;
  side?: "bottom" | "right" | "left" | "top";
  onOpenChange: (open: boolean) => void;
  footer?: JSX.Element;
  children?: JSX.Element;
}

/** Mobile-friendly bottom/side sheet wrapper over `nsh/base` `Sheet`. */
export function Sheet(props: SheetProps) {
  return (
    <BaseSheet
      open={props.open}
      side={props.side ?? "bottom"}
      grabber={props.side === undefined || props.side === "bottom"}
      closeOnEscape={true}
      closeOnBackdropPress={true}
      closeOnSwipe={true}
      accessibilityLabel={props.title ?? "抽屉面板"}
      onOpenChange={(ev) => props.onOpenChange(ev.open)}
      backdropClass="bg-foreground/25"
      popupClass="bg-popover border-t border-border rounded-t-2xl p-4 gap-3"
      grabberClass="w-10 h-1 rounded-full bg-muted-foreground/30 self-center mb-1"
      footer={props.footer}
    >
      <If when={Boolean(props.title || props.description)}>
        <View class="flex-row items-start justify-between gap-3">
          <View class="flex-1 gap-0.5">
            <If when={Boolean(props.title)}>
              <Text class="text-base font-semibold text-popover-foreground">{props.title}</Text>
            </If>
            <If when={Boolean(props.description)}>
              <Text class="text-xs text-muted-foreground">{props.description}</Text>
            </If>
          </View>
          <Button
            variant="ghost"
            size="icon"
            accessibilityLabel="关闭面板"
            onPress={() => props.onOpenChange(false)}
          >
            <Icon name="x" size={16} tone="muted" />
          </Button>
        </View>
      </If>
      {props.children}
    </BaseSheet>
  );
}
