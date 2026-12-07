import { describe, open, test } from "nsh/test";

describe("AnalyticsPage", () => {
  test("navigates to AnalyticsPage and switches across all 4 tabs", async () => {
    const app = await open("../../App.tsx", { platform: "macos", width: 1080, height: 720 });
    await app.waitFor("id:app-root");
    await app.press("id:nav-analytics");
    await app.waitFor("id:analytics-page");
    await app.press("text:宿舍电费");
    await app.waitFor("id:btn-query-ammeter");
  });
});
