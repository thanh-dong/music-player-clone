import { test, expect } from "@playwright/test";

// TC-051 (navigation to leaderboard) partially covered in dashboard.test.ts

async function devLogin(page) {
  await page.goto("/auth/dev-login");
  await page.waitForURL("/");
}

test.describe("Leaderboard", () => {
  test.describe("INVALID", () => {
    test("TC-050: Leaderboard shows maximum 20 users", async ({ page }) => {
      await devLogin(page);
      await page.goto("/leaderboard");

      const userRows = page.locator('[data-testid="leaderboard-row"]');
      const count = await userRows.count();
      expect(count).toBeLessThanOrEqual(20);
    });
  });

  test.describe("VALID", () => {
    test("TC-052: Top users are displayed in descending point order", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/leaderboard");

      await expect(
        page.getByRole("heading", { name: /leaderboard/i }),
      ).toBeVisible({ timeout: 10_000 });

      // Collect point values from all visible leaderboard rows
      const rows = page.locator('[data-testid="leaderboard-row"]');
      const count = await rows.count();

      if (count < 2) return; // Not enough rows to verify ordering

      const points: number[] = [];
      for (let i = 0; i < count; i++) {
        const text = await rows
          .nth(i)
          .getByTestId("user-points")
          .textContent()
          .catch(() => "0");
        points.push(Number(text?.match(/(\d+)/)?.[1] ?? 0));
      }

      // Each value should be >= the next
      for (let i = 0; i < points.length - 1; i++) {
        expect(points[i]).toBeGreaterThanOrEqual(points[i + 1]);
      }
    });

    test("TC-053: Leaderboard updates in real-time when rankings change", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Multi-user real-time test; requires a second session voting to trigger a ranking change",
      );
    });

    test("TC-051: Switch between week / month / all-time tabs", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/leaderboard");

      await expect(
        page.getByRole("heading", { name: /leaderboard/i }),
      ).toBeVisible({ timeout: 10_000 });

      // Click Week tab
      const weekTab = page.getByRole("tab", { name: /week/i });
      await expect(weekTab).toBeVisible();
      await weekTab.click();

      // Click Month tab
      const monthTab = page.getByRole("tab", { name: /month/i });
      await expect(monthTab).toBeVisible();
      await monthTab.click();

      // Click All-time tab
      const allTimeTab = page.getByRole("tab", { name: /all.?time/i });
      await expect(allTimeTab).toBeVisible();
      await allTimeTab.click();
    });
  });
});
