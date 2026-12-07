import { describe, open, test } from "nsh/test";

describe("SettingsPage", () => {
  test("navigates to SettingsPage, opens GalleryPage, and switches accent preset", async () => {
    const app = await open("../../App.tsx", { platform: "macos", width: 1080, height: 720 });
    await app.waitFor("id:app-root");
    await app.press("id:nav-settings");
    await app.waitFor("id:settings-page");
    await app.waitFor("id:switch-auto-login-self");
    await app.waitFor("id:switch-window-vibrancy");
    await app.waitFor("id:btn-onedrive-auth");
    await app.waitFor("id:accent-blue");
    await app.press("id:btn-open-gallery");
    await app.waitFor("text:强调色预设切换");
  });
});
