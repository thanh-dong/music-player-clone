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

test.describe("Voting", () => {
  test.describe("INVALID", () => {
    test("TC-019: Vote on own song (self-vote behaviour)", async ({ page }) => {
      await devLogin(page);
      await ensureSongInQueue(page);

      // Find own song in the queue (submitted by the dev-login user)
      const ownSong = page
        .locator('[data-testid="queue-item"]')
        .filter({ hasText: /never gonna give you up/i })
        .first();

      const voteBtn = ownSong.getByRole("button", { name: /vote|upvote/i });
      const isDisabled = await voteBtn.isDisabled().catch(() => false);
      const isVisible = await voteBtn.isVisible().catch(() => false);

      // Self-voting should either be disabled or absent per business rules
      expect(isDisabled || !isVisible).toBe(true);
    });
  });

  test.describe("VALID", () => {
    test("TC-020: Vote on a song increases vote count", async ({ page }) => {
      await devLogin(page);
      await ensureSongInQueue(page);

      const queueItem = page.locator('[data-testid="queue-item"]').first();
      const voteBtn = queueItem.getByRole("button", { name: /vote|upvote/i });

      // Skip if button is disabled (own song)
      if (await voteBtn.isDisabled()) {
        test.skip();
        return;
      }

      const countLocator = queueItem.getByTestId("vote-count");
      const before = Number((await countLocator.textContent()) ?? "0");

      await voteBtn.click();

      await expect(countLocator).not.toHaveText(String(before), {
        timeout: 5_000,
      });
      const after = Number(await countLocator.textContent());
      expect(after).toBe(before + 1);
    });

    test("TC-021: Toggle vote off (unvote)", async ({ page }) => {
      await devLogin(page);
      await ensureSongInQueue(page);

      const queueItem = page.locator('[data-testid="queue-item"]').first();
      const voteBtn = queueItem.getByRole("button", { name: /vote|upvote/i });

      if (await voteBtn.isDisabled()) {
        test.skip();
        return;
      }

      const countLocator = queueItem.getByTestId("vote-count");

      // Vote on
      await voteBtn.click();
      await page.waitForTimeout(500);
      const afterVote = Number(await countLocator.textContent());

      // Vote off
      await voteBtn.click();
      await expect(countLocator).not.toHaveText(String(afterVote), {
        timeout: 5_000,
      });
      const afterUnvote = Number(await countLocator.textContent());
      expect(afterUnvote).toBe(afterVote - 1);
    });

    test("TC-022: Queue reorders by vote count after voting", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires at least two songs with different vote counts in queue to verify reordering",
      );
    });

    test("TC-023: Song owner receives +2 points per vote", async ({ page }) => {
      test.fixme(
        true,
        "Multi-user test: requires User A to vote on User B's song and observe User B's points",
      );
    });

    test("TC-024: Voting updates real-time for all users", async ({ page }) => {
      test.fixme(
        true,
        "Multi-user real-time test; requires two independent browser contexts",
      );
    });
  });
});
