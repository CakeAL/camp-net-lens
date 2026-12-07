import { describe, expect, open, test } from "nsh/test";

describe("DevicesPage", () => {
  test("navigates to DevicesPage, shows collapsed local MAC probe, auth reminder, and illustrated guides", async () => {
    const app = await open("../../App.tsx", { platform: "macos", width: 1080, height: 720 });
    await app.waitFor("id:app-root");
    await app.press("id:nav-devices");
    await app.waitFor("id:devices-page");
    await app.waitFor("id:collapsible-local-macs");
    await app.waitFor("text:尚未登录校园网自助服务后台");
    await app.waitFor("text:macOS / iOS 关闭私有 Wi-Fi 地址");
    expect(app.texts().includes("常见教程")).toBe(false);
  });
});
