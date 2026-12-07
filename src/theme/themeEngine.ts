import { setColorScheme, setTheme, signal, type Theme } from "nsh";
import type { JsAccentMode, JsAppearanceMode, JsSystemAccentInfo } from "camp-net-native";

export interface AccentPreset {
  id: JsAccentMode;
  label: string;
  description: string;
  lightPrimary: string;
  darkPrimary: string;
}

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  {
    id: "neutral",
    label: "NSH Neutral",
    description: "官方黑白极简默认色",
    lightPrimary: "#18181B",
    darkPrimary: "#FAFAFA",
  },
  {
    id: "system",
    label: "跟随系统",
    description: "自动适配 macOS / Windows 强调色",
    lightPrimary: "#007AFF",
    darkPrimary: "#60A5FA",
  },
  {
    id: "slate",
    label: "Slate 岩灰",
    description: "沉稳冷静的冷灰调",
    lightPrimary: "#334155",
    darkPrimary: "#94A3B8",
  },
  {
    id: "blue",
    label: "Cobalt 钴蓝",
    description: "标准校园科技蓝",
    lightPrimary: "#2563EB",
    darkPrimary: "#60A5FA",
  },
  {
    id: "emerald",
    label: "Emerald 翠绿",
    description: "高辨识度健康绿",
    lightPrimary: "#047857",
    darkPrimary: "#34D399",
  },
  {
    id: "amber",
    label: "Amber 琥珀",
    description: "温暖醒目的琥珀金",
    lightPrimary: "#D97706",
    darkPrimary: "#FBBF24",
  },
  {
    id: "rose",
    label: "Rose 绯红",
    description: "轻盈活泼的玫瑰红",
    lightPrimary: "#E11D48",
    darkPrimary: "#FB7185",
  },
];

const currentAccentMode = signal<JsAccentMode>("emerald");
const currentAppearance = signal<JsAppearanceMode>("system");
const resolvedSystemAccent = signal<JsSystemAccentInfo>({
  supported: false,
  hex: "",
  source: "unprobed",
});

export function accentModeSignal(): JsAccentMode {
  return currentAccentMode();
}

export function appearanceSignal(): JsAppearanceMode {
  return currentAppearance();
}

export function systemAccentSignal(): JsSystemAccentInfo {
  return resolvedSystemAccent();
}

/** Parses `#RRGGBB` into RGB [0..255] tuple; returns null on malformed hex. */
export function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return null;
  }
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0").toUpperCase())
      .join("")
  );
}

/** Computes WCAG relative luminance [0.0..1.0]. */
export function relativeLuminance(hex: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) {
    return 0;
  }
  const lin = rgb.map((ch) => {
    const s = ch / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

/** Picks high-contrast foreground text color (`#FAFAFA` or `#09090B`) for `bgHex`. */
export function contrastingForeground(bgHex: string): string {
  // 0.34 matches Material/Apple primary button legibility so saturated blues/greens keep crisp white text.
  return relativeLuminance(bgHex) > 0.34 ? "#09090B" : "#FAFAFA";
}

/** Lightens a dark saturated color toward white so dark-mode buttons/links keep legibility. */
export function liftForDarkMode(hex: string): string {
  if (relativeLuminance(hex) >= 0.22) {
    return hex.toUpperCase();
  }
  const rgb = parseHexRgb(hex);
  if (!rgb) {
    return "#FAFAFA";
  }
  const mix = 0.42;
  return toHex(
    rgb[0] + (255 - rgb[0]) * mix,
    rgb[1] + (255 - rgb[1]) * mix,
    rgb[2] + (255 - rgb[2]) * mix,
  );
}

export interface ResolvedAccentTokens {
  lightPrimary: string;
  lightPrimaryFg: string;
  lightRing: string;
  darkPrimary: string;
  darkPrimaryFg: string;
  darkRing: string;
}

/** Resolves Proposal A primary/ring tokens for any accent mode + optional OS accent hex. */
export function resolveAccentTokens(
  mode: JsAccentMode,
  systemAccent: JsSystemAccentInfo | null,
): ResolvedAccentTokens {
  if (mode === "system" && systemAccent?.supported && parseHexRgb(systemAccent.hex)) {
    const lightPrimary = systemAccent.hex.toUpperCase();
    const darkPrimary = liftForDarkMode(lightPrimary);
    return {
      lightPrimary,
      lightPrimaryFg: contrastingForeground(lightPrimary),
      lightRing: lightPrimary,
      darkPrimary,
      darkPrimaryFg: contrastingForeground(darkPrimary),
      darkRing: darkPrimary,
    };
  }

  const preset =
    ACCENT_PRESETS.find((p) => p.id === (mode === "system" ? "neutral" : mode)) ??
    ACCENT_PRESETS[0];

  return {
    lightPrimary: preset.lightPrimary,
    lightPrimaryFg: contrastingForeground(preset.lightPrimary),
    lightRing: preset.lightPrimary,
    darkPrimary: preset.darkPrimary,
    darkPrimaryFg: contrastingForeground(preset.darkPrimary),
    darkRing: preset.darkPrimary === "#FAFAFA" ? "#D4D4D8" : preset.darkPrimary,
  };
}

/** Builds a full NSH `Theme` object keeping Proposal A Neutral surfaces intact. */
export function buildNeutralAdaptedTheme(
  mode: JsAccentMode,
  systemAccent: JsSystemAccentInfo | null,
): Theme {
  const accent = resolveAccentTokens(mode, systemAccent);
  return {
    cssVars: {
      theme: {
        radius: "0.375rem",
      },
      light: {
        background: "#FFFFFF",
        foreground: "#09090B",
        card: "#FFFFFF",
        "card-foreground": "#09090B",
        popover: "#FFFFFF",
        "popover-foreground": "#09090B",
        primary: accent.lightPrimary,
        "primary-foreground": accent.lightPrimaryFg,
        secondary: "#F4F4F5",
        "secondary-foreground": "#18181B",
        muted: "#F4F4F5",
        "muted-foreground": "#71717A",
        accent: "#F4F4F5",
        "accent-foreground": "#18181B",
        destructive: "#DC2626",
        "destructive-foreground": "#FAFAFA",
        border: "#E4E4E7",
        input: "#E4E4E7",
        ring: accent.lightRing,
        sidebar: "#F4F4F5",
        "sidebar-foreground": "#09090B",
        "sidebar-primary": accent.lightPrimary,
        "sidebar-primary-foreground": accent.lightPrimaryFg,
        "sidebar-accent": "#E4E4E7",
        "sidebar-accent-foreground": "#18181B",
        "sidebar-border": "#E4E4E7",
        "sidebar-ring": accent.lightRing,
        success: "#16A34A",
        warning: "#D97706",
        "chart-1": accent.lightPrimary,
        "chart-2": "#2563EB",
        "chart-3": "#16A34A",
        "chart-4": "#D97706",
        "chart-5": "#7C3AED",
      },
      dark: {
        background: "#09090B",
        foreground: "#FAFAFA",
        card: "#18181B",
        "card-foreground": "#FAFAFA",
        popover: "#18181B",
        "popover-foreground": "#FAFAFA",
        primary: accent.darkPrimary,
        "primary-foreground": accent.darkPrimaryFg,
        secondary: "#27272A",
        "secondary-foreground": "#FAFAFA",
        muted: "#27272A",
        "muted-foreground": "#A1A1AA",
        accent: "#27272A",
        "accent-foreground": "#FAFAFA",
        destructive: "#F87171",
        "destructive-foreground": "#09090B",
        border: "#27272A",
        input: "#27272A",
        ring: accent.darkRing,
        sidebar: "#111113",
        "sidebar-foreground": "#FAFAFA",
        "sidebar-primary": accent.darkPrimary,
        "sidebar-primary-foreground": accent.darkPrimaryFg,
        "sidebar-accent": "#27272A",
        "sidebar-accent-foreground": "#FAFAFA",
        "sidebar-border": "#27272A",
        "sidebar-ring": accent.darkRing,
        success: "#22C55E",
        warning: "#FBBF24",
        "chart-1": accent.darkPrimary,
        "chart-2": "#60A5FA",
        "chart-3": "#34D399",
        "chart-4": "#FBBF24",
        "chart-5": "#A78BFA",
      },
    },
  };
}

/** Applies light/dark scheme and adaptive accent tokens atomically on the next frame. */
export function applyAdaptiveTheme(
  appearance: JsAppearanceMode,
  accentMode: JsAccentMode,
  systemAccent?: JsSystemAccentInfo | null,
): void {
  if (systemAccent) {
    resolvedSystemAccent.set(systemAccent);
  }
  const activeSystem = systemAccent ?? resolvedSystemAccent();
  currentAppearance.set(appearance);
  currentAccentMode.set(accentMode);
  setColorScheme(appearance);
  setTheme(buildNeutralAdaptedTheme(accentMode, activeSystem));
}
