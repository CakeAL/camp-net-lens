import type { Backdrop } from "nsh/desktop";

/** The native parts of the main window's look, decided per platform. */
export interface DesktopWindowChrome {
  /** Whether the window is see-through to the desktop behind it. */
  transparent: boolean;
  /** The system material drawn behind the window's content. */
  backdrop: Backdrop;
}

/**
 * Picks the material of the main window without giving up its system frame.
 *
 * `transparent` on Windows makes NSH create a borderless composed window:
 * the DWM drop shadow, rounded corners and the caption buttons of a hidden
 * title bar are all gone. Windows 11's backdrop (Mica) already composites
 * behind a framed window, so Windows asks for the backdrop and keeps its
 * frame (hidden title bar, native min/max/close buttons and shadow).
 * macOS's vibrancy still needs a transparent window.
 */
export function desktopWindowChrome(os: string, vibrancy: boolean): DesktopWindowChrome {
  if (!vibrancy) return { transparent: false, backdrop: "none" };
  if (os === "macos") return { transparent: true, backdrop: "sidebar" };
  if (os === "windows") return { transparent: false, backdrop: "window" };
  return { transparent: false, backdrop: "none" };
}

/**
 * Chooses the native outer window treatment for the tray panel window.
 *
 * macOS keeps the window transparent so the rounded glass surface can show
 * content behind it. Windows uses a non-transparent window with Mica; this
 * keeps the system's rounded corners while the transparent root lets Mica
 * show through.
 */
export function trayWindowChrome(os: string): Pick<DesktopWindowChrome, "transparent" | "backdrop"> {
  if (os === "macos") return { transparent: true, backdrop: "none" };
  if (os === "windows") return { transparent: false, backdrop: "window" };
  return { transparent: false, backdrop: "none" };
}
