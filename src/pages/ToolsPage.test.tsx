import { describe, expect, open, test } from "nsh/test";

describe("ToolsPage", () => {
  test("navigates to ToolsPage and converts URL via WebVPN cipher", async () => {
    const app = await open("../../App.tsx", { platform: "macos", width: 1080, height: 720 });
    await app.waitFor("id:app-root");
    await app.press("id:nav-tools");
    await app.waitFor("id:tools-page");
    await app.type("id:input-webvpn-url", "https://zifuwu.ustb.edu.cn/Self/");
    await app.press("id:btn-webvpn-encode");
    await app.waitFor("id:webvpn-output");
    const texts = app.texts();
    expect(texts.some((t) => t.startsWith("https://elib.ustb.edu.cn/https/"))).toBe(true);
  });
});
