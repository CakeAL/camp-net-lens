import { Canvas, Path2D, token } from "nsh";

/**
 * Supported Lucide 24x24 vector icon identifiers rendered natively via `Canvas` + `Path2D`.
 */
export type IconName =
  | "layout-dashboard"
  | "bar-chart-3"
  | "laptop"
  | "wrench"
  | "settings"
  | "wifi"
  | "globe"
  | "shield-check"
  | "refresh-cw"
  | "log-out"
  | "user-plus"
  | "users"
  | "trash-2"
  | "pencil"
  | "copy"
  | "check"
  | "x"
  | "chevron-right"
  | "chevron-down"
  | "zap"
  | "activity"
  | "arrow-up-right"
  | "download"
  | "upload"
  | "palette"
  | "sun"
  | "moon"
  | "monitor"
  | "sparkles"
  | "info"
  | "menu"
  | "external-link"
  | "search"
  | "plus"
  | "server"
  | "lock"
  | "unlock"
  | "calendar"
  | "chevron-left"
  | "chevron-up"
  | "alert-circle"
  | "heart"
  | "github"
  | "help-circle"
  | "eye"
  | "eye-off";

interface VectorShape {
  paths: readonly string[];
  circles?: readonly [number, number, number][];
}

const LUCIDE_SHAPES: Record<IconName, VectorShape> = {
  "layout-dashboard": {
    paths: [
      "M3 3h7v9H3z",
      "M14 3h7v5h-7z",
      "M14 12h7v9h-7z",
      "M3 16h7v5H3z",
    ],
  },
  "bar-chart-3": {
    paths: ["M3 3v18h18", "M18 17V9", "M13 17V5", "M8 17v-3"],
  },
  laptop: {
    paths: [
      "M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16",
    ],
  },
  wrench: {
    paths: [
      "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
    ],
  },
  settings: {
    paths: [
      "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
    ],
    circles: [[12, 12, 3]],
  },
  wifi: {
    paths: [
      "M12 20h.01",
      "M2 8.82a15 15 0 0 1 20 0",
      "M5 12.859a10 10 0 0 1 14 0",
      "M8.5 16.429a5 5 0 0 1 7 0",
    ],
  },
  globe: {
    paths: ["M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20", "M2 12h20"],
    circles: [[12, 12, 10]],
  },
  "shield-check": {
    paths: [
      "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
      "m9 12 2 2 4-4",
    ],
  },
  "refresh-cw": {
    paths: [
      "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8",
      "M21 3v5h-5",
      "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16",
      "M8 16H3v5",
    ],
  },
  "log-out": {
    paths: [
      "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4",
      "M16 17l5-5-5-5",
      "M21 12H9",
    ],
  },
  "user-plus": {
    paths: [
      "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
      "M19 8v6",
      "M22 11h-6",
    ],
    circles: [[9, 7, 4]],
  },
  users: {
    paths: [
      "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
      "M22 21v-2a4 4 0 0 0-3-3.87",
      "M16 3.13a4 4 0 0 1 0 7.75",
    ],
    circles: [[9, 7, 4]],
  },
  "trash-2": {
    paths: [
      "M3 6h18",
      "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6",
      "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2",
      "M10 11v6",
      "M14 11v6",
    ],
  },
  pencil: {
    paths: [
      "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
      "m15 5 4 4",
    ],
  },
  copy: {
    paths: [
      "M8 8m0 2a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2z",
      "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2",
    ],
  },
  check: {
    paths: ["M20 6 9 17l-5-5"],
  },
  x: {
    paths: ["M18 6 6 18", "m6 6 12 12"],
  },
  "chevron-right": {
    paths: ["m9 18 6-6-6-6"],
  },
  "chevron-down": {
    paths: ["m6 9 6 6 6-6"],
  },
  zap: {
    paths: [
      "M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z",
    ],
  },
  activity: {
    paths: [
      "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2",
    ],
  },
  "arrow-up-right": {
    paths: ["M7 7h10v10", "M7 17 17 7"],
  },
  download: {
    paths: [
      "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
      "M7 10l5 5 5-5",
      "M12 15V3",
    ],
  },
  upload: {
    paths: [
      "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
      "M17 8l-5-5-5 5",
      "M12 3v12",
    ],
  },
  palette: {
    paths: [
      "M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z",
    ],
    circles: [
      [13.5, 6.5, 0.8],
      [17.5, 10.5, 0.8],
      [6.5, 12.5, 0.8],
      [8.5, 7.5, 0.8],
    ],
  },
  sun: {
    paths: [
      "M12 2v2",
      "M12 20v2",
      "m4.93 4.93 1.41 1.41",
      "m17.66 17.66 1.41 1.41",
      "M2 12h2",
      "M20 12h2",
      "m6.34 17.66-1.41 1.41",
      "m19.07 4.93-1.41 1.41",
    ],
    circles: [[12, 12, 4]],
  },
  moon: {
    paths: ["M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"],
  },
  monitor: {
    paths: [
      "M2 3m0 2a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z",
      "M8 21h8",
      "M12 17v4",
    ],
  },
  sparkles: {
    paths: [
      "M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z",
      "M20 3v4",
      "M22 5h-4",
    ],
  },
  info: {
    paths: ["M12 16v-4", "M12 8h.01"],
    circles: [[12, 12, 10]],
  },
  menu: {
    paths: ["M4 12h16", "M4 6h16", "M4 18h16"],
  },
  "external-link": {
    paths: [
      "M15 3h6v6",
      "M10 14 21 3",
      "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
    ],
  },
  search: {
    paths: ["m21 21-4.3-4.3"],
    circles: [[11, 11, 8]],
  },
  plus: {
    paths: ["M5 12h14", "M12 5v14"],
  },
  server: {
    paths: [
      "M2 2m0 2a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z",
      "M2 14m0 2a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z",
      "M6 6h.01",
      "M6 18h.01",
    ],
  },
  lock: {
    paths: [
      "M3 11m0 2a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
      "M7 11V7a5 5 0 0 1 10 0v4",
    ],
  },
  unlock: {
    paths: [
      "M3 11m0 2a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
      "M7 11V7a5 5 0 0 1 9.9-1",
    ],
  },
  calendar: {
    paths: [
      "M8 2v4",
      "M16 2v4",
      "M3 10h18",
      "M3 6m0 2a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    ],
  },
  "chevron-left": {
    paths: ["m15 18-6-6 6-6"],
  },
  "chevron-up": {
    paths: ["m18 15-6-6-6 6"],
  },
  "alert-circle": {
    paths: ["M12 8v4", "M12 16h.01"],
    circles: [[12, 12, 10]],
  },
  heart: {
    paths: [
      "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z",
    ],
  },
  github: {
    paths: [
      "M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4",
      "M9 18c-4.51 2-5-2-7-2",
    ],
  },
  "help-circle": {
    paths: [
      "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3",
      "M12 17h.01",
    ],
    circles: [[12, 12, 10]],
  },
  eye: {
    paths: [
      "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",
    ],
    circles: [[12, 12, 3]],
  },
  "eye-off": {
    paths: [
      "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
      "M14.084 14.158a3 3 0 0 1-4.242-4.242",
      "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
      "m2 2 20 20",
    ],
  },
};

export type IconTone =
  | "foreground"
  | "muted"
  | "primary"
  | "primary-foreground"
  | "destructive"
  | "success"
  | "warning";

export interface IconProps {
  name: IconName;
  size?: number;
  tone?: IconTone;
  strokeWidth?: number;
  class?: string;
}

function resolveToneColor(tone: IconTone): string {
  switch (tone) {
    case "muted":
      return token("muted-foreground");
    case "primary":
      return token("primary");
    case "primary-foreground":
      return token("primary-foreground");
    case "destructive":
      return token("destructive");
    case "success":
      return token("chart-3");
    case "warning":
      return token("chart-4");
    case "foreground":
    default:
      return token("foreground");
  }
}

/**
 * Vector Lucide icon component rendered via native `Canvas` + `Path2D`.
 * Automatically tracks light/dark scheme and adaptive `primary` token changes.
 */
export function Icon(props: IconProps) {
  const size = () => props.size ?? 16;
  const strokeWidth = () => props.strokeWidth ?? 1.8;

  return (
    <Canvas
      class={props.class}
      style={{ width: size(), height: size() }}
      role="none"
      draw={(cx, canvasSize) => {
        const shape = LUCIDE_SHAPES[props.name];
        if (!shape) {
          return;
        }
        const scale = Math.min(canvasSize.width, canvasSize.height) / 24;
        const color = resolveToneColor(props.tone ?? "foreground");

        cx.save();
        cx.scale(scale, scale);
        cx.strokeStyle = color;
        cx.lineWidth = strokeWidth();
        cx.lineCap = "round";
        cx.lineJoin = "round";

        for (const d of shape.paths) {
          cx.stroke(new Path2D(d));
        }
        if (shape.circles) {
          for (const [x, y, r] of shape.circles) {
            cx.beginPath();
            cx.arc(x, y, r, 0, Math.PI * 2);
            cx.stroke();
          }
        }
        cx.restore();
      }}
    />
  );
}
