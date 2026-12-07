import { Text } from "nsh";
import { Tooltip as BaseTooltip } from "nsh/base";

export interface TooltipProps {
  text: string;
}

/** Styled tooltip bubble passed to any view's `tooltip` prop. */
export function TooltipBubble(props: TooltipProps) {
  return (
    <BaseTooltip class="bg-popover border border-border rounded-md px-2.5 py-1.5 shadow-sm">
      <Text class="text-xs text-popover-foreground">{props.text}</Text>
    </BaseTooltip>
  );
}
