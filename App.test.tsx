import { describe, expect, open, test } from "nsh/test";
import {
  buildNineMetricHeatmap,
  disposeSessionStore,
  formatLocalDateTime,
  normalizeDateText,
} from "./src/store";
import { desktopWindowChrome, trayWindowChrome } from "./src/theme/windowChrome";

describe("App shell & reactive stores", () => {
  test("formats timestamps and date strings in YYYY-MM-DD format", () => {
    const sample = new Date(2026, 11, 7, 9, 5, 3).getTime();
    expect(formatLocalDateTime(sample)).toBe("2026-12-07 09:05:03");
    expect(formatLocalDateTime(0)).toBe("--");
    expect(normalizeDateText("2026/1/5 12:30:00")).toBe("2026-01-05 12:30:00");
    expect(normalizeDateText("2026.9.2")).toBe("2026-09-02");
  });

  test("aggregates online logs into 9-metric x 7-day heatmap matrix", () => {
    const matrix = buildNineMetricHeatmap({
      startDate: "2026-12-01",
      endDate: "2026-12-07",
      totalCount: 1,
      totalCostMoney: 2.0,
      totalTimeMin: 60,
      totalFlowMb: 512,
      ipv4DownMb: 100,
      ipv4UpMb: 12,
      ipv6DownMb: 300,
      ipv6UpMb: 100,
      entries: [
        {
          id: "1",
          loginTimeMs: new Date("2026-12-07T08:00:00Z").getTime(),
          logoutTimeMs: new Date("2026-12-07T09:00:00Z").getTime(),
          durationMin: 60,
          totalFlowMb: 512,
          costMoney: 2.0,
          ipv4UpMb: 12,
          ipv4DownMb: 100,
          ipv6UpMb: 100,
          ipv6DownMb: 300,
          ipv4Addr: "10.0.0.1",
          ipv6Addr: "2001:db8::1",
        },
      ],
    });
    expect(matrix.length).toBe(63);
  });

  test("keeps the Windows frame, shadow and caption buttons while using Mica", () => {
    // A transparent window on Windows is borderless: no DWM shadow and no
    // caption buttons. The backdrop works on a framed window instead.
    expect(desktopWindowChrome("windows", true)).toEqual({
      transparent: false,
      backdrop: "window",
    });
    expect(desktopWindowChrome("windows", false)).toEqual({
      transparent: false,
      backdrop: "none",
    });
    // macOS vibrancy still needs its transparent window.
    expect(desktopWindowChrome("macos", true)).toEqual({
      transparent: true,
      backdrop: "sidebar",
    });
    expect(desktopWindowChrome("macos", false)).toEqual({
      transparent: false,
      backdrop: "none",
    });
    expect(desktopWindowChrome("linux", true)).toEqual({
      transparent: false,
      backdrop: "none",
    });
  });

  test("gives the tray panel native glass on macOS and Mica on Windows", () => {
    expect(trayWindowChrome("macos")).toEqual({
      transparent: true,
      backdrop: "none",
    });
    expect(trayWindowChrome("windows")).toEqual({
      transparent: false,
      backdrop: "window",
    });
    expect(trayWindowChrome("linux")).toEqual({
      transparent: false,
      backdrop: "none",
    });
  });

  test("keeps a working native close button on the Windows window", async () => {
    const app = await open("./App.tsx", { platform: "windows", width: 1120, height: 740 });
    await app.waitFor("id:app-root");
    await app.window("main").pressClose();
    disposeSessionStore();
  });

  test("renders desktop shell and supports route navigation", async () => {
    const app = await open("./App.tsx", { platform: "macos", width: 1120, height: 740 });
    await app.waitFor("id:app-root");
    await app.waitFor("text:连接 北京科技大学");
    await app.press("id:nav-tools");
    await app.waitFor("id:tools-page");
    disposeSessionStore();
  });

  test("keeps overview and analytics controls within a narrow iOS viewport", async () => {
    const width = 320;
    const app = await open("./App.tsx", { platform: "ios", width, height: 710 });
    await app.waitFor("id:app-root");
    await app.waitFor("id:overview-page");
    const fitsWidth = (selector: string) => {
      const bounds = app.layout(selector);
      expect(Boolean(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width + 0.5)).toBe(true);
    };
    fitsWidth("查看账单统计");
    fitsWidth("网络工具箱");
    await app.press("查看账单统计");
    await app.waitFor("id:analytics-page");
    for (const tab of ["月度概览", "每日详情", "年度账单", "宿舍电费"]) {
      fitsWidth(tab);
    }
    await app.press("每日详情");
    fitsWidth("id:picker-single-date");
    disposeSessionStore();
  });
});
