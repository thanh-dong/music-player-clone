import { test, expect } from "@playwright/test";

// TC-055 (navigation to history) partially covered in dashboard.test.ts

async function devLogin(page) {
  await page.goto("/auth/dev-login");
  await page.waitForURL("/");
}

test.describe("History", () => {
  test.describe("INVALID", () => {
    test("TC-054: History shows at most 30 past dates", async ({ page }) => {
      await devLogin(page);
      await page.goto("/history");

      await expect(
        page.getByRole("heading", { name: /history/i }),
      ).toBeVisible({ timeout: 10_000 });

      const dateItems = page.locator('[data-testid="history-date-item"]');
      const count = await dateItems.count();
      expect(count).toBeLessThanOrEqual(30);
    });
  });

  test.describe("VALID", () => {
    test("TC-056: Select a date and see songs from that day", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/history");

      await expect(
        page.getByRole("heading", { name: /history/i }),
      ).toBeVisible({ timeout: 10_000 });

      const dateItems = page.locator('[data-testid="history-date-item"]');
      const count = await dateItems.count();

      if (count === 0) {
        test.skip();
        return;
      }

      await dateItems.first().click();

      // After selecting a date, songs for that day should appear
      await expect(
        page.locator('[data-testid="history-song-item"]').first(),
      ).toBeVisible({ timeout: 10_000 });
    });
  });
});
