import { test, expect } from "@playwright/test";

// TC-086 and TC-087 are covered in guest-listen.test.ts

async function devLogin(page) {
  await page.goto("/auth/dev-login");
  await page.waitForURL("/");
}

test.describe("Listeners (Jamming List)", () => {
  test.describe("INVALID", () => {
    test("TC-085: More than 3 listeners shows +N overflow indicator", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires 4+ concurrent users actively streaming; multi-user setup not automatable in isolation",
      );
    });
  });
});
