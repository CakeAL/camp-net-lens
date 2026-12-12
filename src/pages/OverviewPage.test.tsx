import { describe, expect, open, test } from "nsh/test";
import { formatFlowMb, trafficTotals } from "../store/dailyUsage";

describe("OverviewPage", () => {
  test("keeps billed total separate from both protocols and counts uploads", () => {
    const totals = trafficTotals({ ipv4UpMb: 3, ipv4DownMb: 7, ipv6UpMb: 2, ipv6DownMb: 4, totalFlowMb: 10 });
    expect(totals.ipv4).toBe(10);
    expect(totals.ipv6).toBe(6);
    expect(totals.total).toBe(10);
  });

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
