import { mount } from "nsh";
import { describe, expect, test } from "nsh/test";
import {
  buildNeutralAdaptedTheme,
  contrastingForeground,
  liftForDarkMode,
  resolveAccentTokens,
} from "../theme/themeEngine";
import { GalleryPage } from "../pages/GalleryPage";

describe("Theme engine & UI kit", () => {
  test("computes accessible foreground contrast for arbitrary accent hexes", () => {
    expect(contrastingForeground("#18181B")).toBe("#FAFAFA");
    expect(contrastingForeground("#FAFAFA")).toBe("#09090B");
    expect(contrastingForeground("#FBBF24")).toBe("#09090B");
    expect(contrastingForeground("#007AFF")).toBe("#FAFAFA");
  });

  test("adapts OS system accent while keeping Neutral surfaces unchanged", () => {
    const tokens = resolveAccentTokens("system", {
      supported: true,
      hex: "#007AFF",
      source: "macos-defaults",
    });
    expect(tokens.lightPrimary).toBe("#007AFF");
    expect(tokens.lightPrimaryFg).toBe("#FAFAFA");

    const lifted = liftForDarkMode("#1E3A8A");
    expect(lifted.startsWith("#")).toBe(true);

    const theme = buildNeutralAdaptedTheme("system", {
      supported: true,
      hex: "#007AFF",
      source: "macos-defaults",
    });
    expect(theme.cssVars.light?.background).toBe("#FFFFFF");
    expect(theme.cssVars.dark?.background).toBe("#09090B");
    expect(theme.cssVars.light?.primary).toBe("#007AFF");
  });

  test("falls back cleanly to Neutral when OS accent is unsupported", () => {
    const tokens = resolveAccentTokens("system", {
      supported: false,
      hex: "",
      source: "platform-unsupported",
    });
    expect(tokens.lightPrimary).toBe("#18181B");
    expect(tokens.darkPrimary).toBe("#FAFAFA");
  });

  test("mounts GalleryPage cleanly in headless runtime", () => {
    const stop = mount(GalleryPage);
    stop();
  });
});
