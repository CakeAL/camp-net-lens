import { expect, open, test } from "nsh/test";

test("renders bootstrap shell", async () => {
  const app = await open("./App.tsx");
  expect(app.texts()).toContain("Camp Net Lens v0.1.0");
});
