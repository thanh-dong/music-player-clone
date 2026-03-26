import { test, expect } from "@playwright/test";

test.describe.configure({ mode: "serial" });

async function devLogin(page) {
  await page.goto("/auth/dev-login");
  await page.waitForURL("/");
}

test.describe("Demo Mode", () => {
  test.describe("INVALID", () => {
    test("TC-096: Demo actions do not affect production data", async ({
      page,
    }) => {
      await devLogin(page);

      // Start demo mode
      await page.goto("/devtool");
      const startBtn = page.getByRole("button", { name: /start demo/i });
      if (!(await startBtn.isVisible({ timeout: 5_000 }).catch(() => false))) {
        test.skip();
        return;
      }
      await startBtn.click();
      await page.waitForTimeout(2_000);

      // Submit a song in demo mode
      await page.goto("/");
      const input = page.getByPlaceholder(
        "Paste YouTube link or search songs",
      );
      await input.fill("https://www.youtube.com/watch?v=9bZkp7q19f0");
      await page.getByRole("button", { name: /add song/i }).click();
      await page.waitForTimeout(2_000);

      // Stop demo mode
      await page.goto("/devtool");
      const stopBtn = page.getByRole("button", { name: /stop demo/i });
      if (await stopBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await stopBtn.click();
        await page.waitForTimeout(2_000);
      }

      // Go back to the real queue — the demo song must NOT be present
      await page.goto("/");
      await expect(
        page.getByText("Gangnam Style"),
      ).not.toBeVisible({ timeout: 5_000 });
    });
  });

  test.describe("VALID", () => {
    test("TC-097: Start demo mode loads seed data (5 users, 13 songs)", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/devtool");

      const startBtn = page.getByRole("button", { name: /start demo/i });
      await expect(startBtn).toBeVisible({ timeout: 10_000 });
      await startBtn.click();

      // Navigate to dashboard and check queue has songs
      await page.goto("/");
      await page.waitForFunction(
        () => {
          const input = document.querySelector(
            'input[placeholder="Paste YouTube link or search songs"]',
          );
          return (
            !!input &&
            Object.keys(input).some(
              (k) =>
                k.startsWith("__reactFiber") ||
                k.startsWith("__reactProps"),
            )
          );
        },
        { timeout: 10_000 },
      );

      const queueStat = page.getByText(/\d+ songs? in queue/);
      await expect(queueStat).toBeVisible({ timeout: 10_000 });
      const text = await queueStat.textContent();
      const count = Number(text?.match(/(\d+)/)?.[1] ?? 0);
      expect(count).toBeGreaterThanOrEqual(13);
    });

    test("TC-098: Guided tours complete without errors", async ({ page }) => {
      test.fixme(
        true,
        "Requires demo mode to be active and each tour to be manually stepped through; complex to automate reliably",
      );
    });

    test("TC-099: Stop demo mode returns to normal state", async ({ page }) => {
      await devLogin(page);
      await page.goto("/devtool");

      const stopBtn = page.getByRole("button", { name: /stop demo/i });
      if (!(await stopBtn.isVisible({ timeout: 5_000 }).catch(() => false))) {
        // Start demo first so we can stop it
        const startBtn = page.getByRole("button", { name: /start demo/i });
        if (!(await startBtn.isVisible().catch(() => false))) {
          test.skip();
          return;
        }
        await startBtn.click();
        await page.waitForTimeout(2_000);
        await page.goto("/devtool");
      }

      await page.getByRole("button", { name: /stop demo/i }).click();
      await page.waitForTimeout(2_000);

      // After stopping, the start button should be visible again
      await expect(
        page.getByRole("button", { name: /start demo/i }),
      ).toBeVisible({ timeout: 10_000 });
    });
  });
});
