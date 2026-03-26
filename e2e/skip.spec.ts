import { test, expect } from "@playwright/test";

test.describe.configure({ mode: "serial" });

async function devLogin(page) {
  await page.goto("/auth/dev-login");
  await page.waitForURL("/");
  await page.waitForFunction(
    () => {
      const input = document.querySelector(
        'input[placeholder="Paste YouTube link or search songs"]',
      );
      return (
        !!input &&
        Object.keys(input).some(
          (k) =>
            k.startsWith("__reactFiber") || k.startsWith("__reactProps"),
        )
      );
    },
    { timeout: 10_000 },
  );
}

async function ensureSongInQueue(page) {
  const queueItem = page.locator('[data-testid="queue-item"]').first();
  const hasItem = await queueItem.isVisible().catch(() => false);
  if (!hasItem) {
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await expect(
      page.getByAltText(/never gonna give you up/i),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /add song/i }).click();
    await page.waitForTimeout(2_000);
  }
}

test.describe("Lucky Skip", () => {
  test.describe("INVALID", () => {
    test("TC-040: Skip button is disabled after weekly skip is used", async ({
      page,
    }) => {
      await devLogin(page);
      await ensureSongInQueue(page);

      // Use the skip first
      const queueItem = page.locator('[data-testid="queue-item"]').first();
      const skipBtn = queueItem.getByRole("button", { name: /lucky skip|skip/i });

      if (await skipBtn.isDisabled()) {
        // Already used this week — assert it stays disabled on all queue items
        const allSkipBtns = page.getByRole("button", {
          name: /lucky skip|skip/i,
        });
        const count = await allSkipBtns.count();
        for (let i = 0; i < count; i++) {
          await expect(allSkipBtns.nth(i)).toBeDisabled();
        }
        return;
      }

      await skipBtn.click();
      const confirmBtn = page.getByRole("button", { name: /confirm|yes/i });
      if (await confirmBtn.isVisible({ timeout: 1_000 }).catch(() => false)) {
        await confirmBtn.click();
      }
      await page.waitForTimeout(1_000);

      // After using the skip, all skip buttons on remaining items should be disabled
      const remainingSkipBtns = page.getByRole("button", {
        name: /lucky skip|skip/i,
      });
      const count = await remainingSkipBtns.count();
      for (let i = 0; i < count; i++) {
        await expect(remainingSkipBtns.nth(i)).toBeDisabled();
      }
    });
  });

  test.describe("VALID", () => {
    test("TC-041: Use skip removes song from queue", async ({ page }) => {
      await devLogin(page);
      await ensureSongInQueue(page);

      const statsBadge = page.getByText(/\d+ songs? in queue/);
      const beforeText = await statsBadge.textContent();
      const beforeCount = Number(beforeText?.match(/(\d+)/)?.[1] ?? 0);

      const queueItem = page.locator('[data-testid="queue-item"]').first();
      const skipBtn = queueItem.getByRole("button", {
        name: /lucky skip|skip/i,
      });

      if (await skipBtn.isDisabled()) {
        test.skip();
        return;
      }

      await skipBtn.click();
      const confirmBtn = page.getByRole("button", { name: /confirm|yes/i });
      if (await confirmBtn.isVisible({ timeout: 1_000 }).catch(() => false)) {
        await confirmBtn.click();
      }

      await expect(statsBadge).toHaveText(
        new RegExp(`${beforeCount - 1} songs? in queue`),
        { timeout: 10_000 },
      );
    });

    test("TC-042: Skip resets at the start of a new week", async ({ page }) => {
      test.fixme(
        true,
        "Cannot simulate start-of-week in automated test without manipulating server time",
      );
    });
  });
});
