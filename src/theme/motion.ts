import { reduceMotion } from "nsh";
import type { PlotMotion } from "nsh/base/plot";

/**
 * Shared Motion Tokens derived from `DESIGN.md` and `nsh-design-guides`.
 * Respects `reduceMotion()` everywhere.
 */
export const MOTION = {
  micro: { duration: 120 },
  fast: { duration: 180 },
  base: { duration: 240 },
  panel: { duration: 220 },
  spring: { stiffness: 320, damping: 28 },
  sheet: { duration: 280 },
} as const;

/**
 * Returns `PlotMotion` honoring `reduceMotion()`.
 * Uses pointer snap (no pointer spring) per `nsh/base/plot` guidelines.
 */
export function chartMotion(): PlotMotion | null {
  if (reduceMotion()) {
    return null;
  }
  return {
    appear: { duration: 260, easing: "easeOut" },
    update: { duration: 200, easing: "easeOut" },
    enter: { duration: 120, easing: "easeOut" },
    exit: { duration: 120, easing: "easeIn" },
  };
}
