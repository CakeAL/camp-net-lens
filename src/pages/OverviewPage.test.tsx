import { describe, expect, open, test } from "nsh/test";
import { formatFlowMb } from "./OverviewPage";

describe("OverviewPage", () => {
  test("formats MB values into readable MB and GB units", () => {
    expect(formatFlowMb(0)).toBe("0 MB");
    expect(formatFlowMb(512)).toBe("512 MB");
    expect(formatFlowMb(2048)).toBe("2.00 GB");
  });

  test("renders LoginCard with self-service and Portal Wi-Fi buttons when signed out", async () => {
    const app = await open("../../App.tsx", { platform: "macos", width: 1080, height: 720 });
    await app.waitFor("id:overview-page");
    await app.waitFor("id:btn-self-login");
    await app.waitFor("id:btn-portal-login");
  });
});
