import { describe, open, test } from "nsh/test";

describe("AboutPage", () => {
  test("navigates to AboutPage, shows version/tips, and expands WeChat/Social QR collapsibles", async () => {
    const app = await open("../../App.tsx", { platform: "macos", width: 1080, height: 720 });
    await app.waitFor("id:app-root");
    await app.press("id:nav-about");
    await app.waitFor("id:about-page");
    await app.waitFor("text:许愿池与开源仓库");
    await app.waitFor("text:校园网 Radius 超时可能解决方法");
    await app.waitFor("id:collapsible-qr-wechat");
    await app.press("id:collapsible-qr-wechat");
    await app.press("id:collapsible-qr-rednote");
    await app.press("id:collapsible-qr-bilibili");
  });
});
