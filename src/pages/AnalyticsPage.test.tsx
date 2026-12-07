import { describe, expect, open, test } from "nsh/test";
import { todayLocalIso } from "../store";

describe("AnalyticsPage", () => {
  test("navigates to AnalyticsPage, shows monthly calendar heatmap, today logs picker, and all tabs", async () => {
    const app = await open("../../App.tsx", { platform: "macos", width: 1080, height: 720 });
    await app.waitFor("id:app-root");
    await app.press("id:nav-analytics");
    await app.waitFor("id:analytics-page");
    await app.waitFor("text:月度使用概览");
    await app.waitFor("id:select-monthly-year");
    await app.waitFor("id:select-monthly-month");
    await app.waitFor("text:尚未登录校园网自助服务后台");

    await app.press("text:每日详情");
    await app.waitFor("id:picker-single-date");
    const today = todayLocalIso();
    expect(app.texts().some((t) => t.includes(today))).toBe(true);

    await app.press("text:宿舍电费");
    await app.waitFor("id:btn-query-ammeter");
  });
});
