import { platform } from "nsh";

export const mobileControlHeight =
  platform.os === "ios" ? "min-h-11" : platform.os === "android" ? "min-h-12" : "";

export const mobileControlWidth =
  platform.os === "ios" ? "min-w-11" : platform.os === "android" ? "min-w-12" : "";
