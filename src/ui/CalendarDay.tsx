import { Text, platform, reduceMotion, type JSX } from "nsh";
import { Button as BaseButton, HoverCard } from "nsh/base";
import { MOTION } from "../theme/motion";

/** A heatmap calendar day with semantic button and keyboard behavior. */
export function CalendarDay(props: {
  day: number;
  value: string;
  heatClass: string;
  selected: boolean;
  onPress: () => void;
  preview?: JSX.Element;
}) {
  const trigger = (
    <BaseButton
      accessibilityLabel={`${props.day}日 ${props.value}，查看用量明细`}
      selected={props.selected}
      onPress={props.onPress}
      class={`h-14 rounded-(--radius) border px-0.5 py-1.5 justify-between min-w-0 hover:opacity-85 active:opacity-75 focus-visible:ring-2 focus-visible:ring-ring ${props.heatClass} ${props.selected ? "ring-2 ring-primary" : ""}`}
    >
      <Text class="text-xs font-semibold text-foreground">{`${props.day}日`}</Text>
      <Text class="text-xs text-foreground">{props.value}</Text>
    </BaseButton>
  );
  return platform.desktop ? (
    <HoverCard
      trigger={trigger}
      openDelay={180}
      closeDelay={200}
      offset={6}
      popupClass="w-72 max-w-[90%] rounded-(--radius) border border-border bg-popover p-3 shadow-lg"
      popupStyle={{ transitionProperty: reduceMotion() ? "none" : "opacity", transitionDuration: MOTION.fast.duration }}
      popupStartingClass="opacity-0"
      popupEndingClass="opacity-0"
    >
      {props.preview}
    </HoverCard>
  ) : trigger;
}
