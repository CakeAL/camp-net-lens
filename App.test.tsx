import { describe, expect, open, test } from "nsh/test";
import {
  buildNineMetricHeatmap,
  disposeSessionStore,
  formatLocalDateTime,
  normalizeDateText,
} from "./src/store";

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

  test("renders desktop shell and supports route navigation", async () => {
    const app = await open("./App.tsx", { platform: "macos", width: 1120, height: 740 });
    await app.waitFor("id:app-root");
    await app.waitFor("text:北京科技大学");
    await app.press("id:nav-tools");
    await app.waitFor("id:tools-page");
    disposeSessionStore();
  });

  test("renders mobile shell cleanly on iOS viewport", async () => {
    const app = await open("./App.tsx", { platform: "ios", width: 390, height: 844 });
    await app.waitFor("id:app-root");
    await app.waitFor("id:overview-page");
    disposeSessionStore();
  });
});
