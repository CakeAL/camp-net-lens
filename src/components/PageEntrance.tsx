import { View, createMotion, reduceMotion, type JSX } from "nsh";
import { MOTION } from "../theme/motion";

export function PageEntrance(props: { children: JSX.Element }) {
  const motion = reduceMotion()
    ? null
    : createMotion({
        enter: {
          keyframes: { opacity: [0, 1], translateY: [12, 0] },
          duration: MOTION.panel.duration,
          easing: "easeOut",
        },
      });
  return (
    <View class="flex-1 min-h-0" style={motion?.style}>
      {props.children}
    </View>
  );
}
