import { describe, open, test } from "nsh/test";

describe("DevicesPage", () => {
  test("navigates to DevicesPage and exposes local MAC probe and OS guides", async () => {
    const app = await open("../../App.tsx", { platform: "macos", width: 1080, height: 720 });
    await app.waitFor("id:app-root");
    await app.press("id:nav-devices");
    await app.waitFor("id:devices-page");
    await app.waitFor("id:btn-probe-local-macs");
    await app.waitFor("text:macOS 关闭私有 Wi-Fi 地址");
  });
});
