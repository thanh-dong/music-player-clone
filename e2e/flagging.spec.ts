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

test.describe("Flagging Songs", () => {
  test.describe("INVALID", () => {
    test("TC-031: Unflag option not available for songs user has not flagged", async ({
      page,
    }) => {
      await devLogin(page);
      await ensureSongInQueue(page);

      const queueItem = page.locator('[data-testid="queue-item"]').first();
      // Unflag button should not be present if the user has not flagged this song
      const unflagBtn = queueItem.getByRole("button", { name: /unflag/i });
      await expect(unflagBtn).not.toBeVisible();
    });
  });

  test.describe("VALID", () => {
    test("TC-032: Flag a song increases flag count", async ({ page }) => {
      await devLogin(page);
      await ensureSongInQueue(page);

      const queueItem = page.locator('[data-testid="queue-item"]').first();
      const flagBtn = queueItem.getByRole("button", { name: /flag/i });

      // Skip if song is already flagged by this user
      if (!(await flagBtn.isVisible())) {
        test.skip();
        return;
      }

      const countLocator = queueItem.getByTestId("flag-count");
      const before = Number((await countLocator.textContent()) ?? "0");

      await flagBtn.click();
      // Confirm dialog if present
      const confirmBtn = page.getByRole("button", { name: /confirm|submit/i });
      if (await confirmBtn.isVisible({ timeout: 1_000 }).catch(() => false)) {
        await confirmBtn.click();
      }

      await expect(countLocator).not.toHaveText(String(before), {
        timeout: 5_000,
      });
      const after = Number(await countLocator.textContent());
      expect(after).toBe(before + 1);
    });

    test("TC-033: Unflag a previously flagged song", async ({ page }) => {
      await devLogin(page);
      await ensureSongInQueue(page);

      const queueItem = page.locator('[data-testid="queue-item"]').first();

      // Flag it first if not already flagged
      const flagBtn = queueItem.getByRole("button", { name: /^flag$/i });
      if (await flagBtn.isVisible().catch(() => false)) {
        await flagBtn.click();
        const confirmBtn = page.getByRole("button", {
          name: /confirm|submit/i,
        });
        if (
          await confirmBtn.isVisible({ timeout: 1_000 }).catch(() => false)
        ) {
          await confirmBtn.click();
        }
        await page.waitForTimeout(500);
      }

      const countLocator = queueItem.getByTestId("flag-count");
      const before = Number((await countLocator.textContent()) ?? "0");

      const unflagBtn = queueItem.getByRole("button", { name: /unflag/i });
      await expect(unflagBtn).toBeVisible({ timeout: 5_000 });
      await unflagBtn.click();

      await expect(countLocator).not.toHaveText(String(before), {
        timeout: 5_000,
      });
      const after = Number(await countLocator.textContent());
      expect(after).toBe(before - 1);
    });

    test("TC-034: 5 flags auto-suspend the song", async ({ page }) => {
      test.fixme(
        true,
        "Requires 5 different users to flag the same song; cannot simulate with a single dev session",
      );
    });

    test("TC-035: Suspended song removed from active queue", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires a pre-suspended song; run after TC-034 or admin suspension setup",
      );
    });

    test("TC-036: Admin can view suspended songs in Flagged page", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/admin/flagged");
      await expect(page).toHaveURL("/admin/flagged");
      // Page should load without error
      await expect(
        page.getByRole("heading", { name: /flagged|suspended/i }),
      ).toBeVisible({ timeout: 10_000 });
    });

    test("TC-037: Admin reinstates a flagged song", async ({ page }) => {
      test.fixme(
        true,
        "Requires a pre-suspended song in /admin/flagged; run after TC-034",
      );
    });

    test("TC-038: Admin permanently removes a flagged song", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires a pre-suspended song in /admin/flagged; run after TC-034",
      );
    });

    test("TC-039: Song owner loses 5 points on suspension", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires 5 different users to flag a specific user's song; multi-user setup",
      );
    });
  });
});
