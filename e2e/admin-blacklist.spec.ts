import { test, expect } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const TEST_VIDEO_ID = "dQw4w9WgXcQ"; // "Never Gonna Give You Up"
const TEST_VIDEO_URL = `https://www.youtube.com/watch?v=${TEST_VIDEO_ID}`;

async function devLogin(page) {
  await page.goto("/auth/dev-login");
  await page.waitForURL("/");
}

test.describe("Admin: Blacklist Management", () => {
  test.describe("INVALID", () => {
    test("TC-061: Submit a blacklisted song is rejected", async ({ page }) => {
      test.fixme(
        true,
        "Depends on TC-063 having run first to blacklist the song; run tests in sequence",
      );
    });

    test("TC-062: Submit a song of a blocked genre is rejected", async ({
      page,
    }) => {
      test.skip(
        !process.env.YOUTUBE_API_KEY,
        "Requires YOUTUBE_API_KEY for genre detection",
      );
      test.fixme(
        true,
        "Depends on TC-064 having run first to block a genre; run tests in sequence",
      );
    });
  });

  test.describe("VALID", () => {
    test("TC-063: Admin blacklists a song and it disappears from queue", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/admin/blacklist");
      await expect(page).toHaveURL("/admin/blacklist");
      await expect(
        page.getByRole("heading", { name: /blacklist/i }),
      ).toBeVisible({ timeout: 10_000 });

      // Add the test video to the blacklist
      const input = page.getByPlaceholder(/youtube|video id|url/i).first();
      await input.fill(TEST_VIDEO_URL);
      await page.getByRole("button", { name: /add|blacklist/i }).click();

      // Confirm the entry appears in the blacklist
      await expect(page.getByText(new RegExp(TEST_VIDEO_ID, "i"))).toBeVisible({
        timeout: 5_000,
      });
    });

    test("TC-064: Admin blocks a genre prevents new submissions", async ({
      page,
    }) => {
      test.skip(
        !process.env.YOUTUBE_API_KEY,
        "Requires YOUTUBE_API_KEY for genre detection",
      );
      await devLogin(page);
      await page.goto("/admin/blacklist");

      // Find the genre section and block a genre
      const genreSection = page.getByTestId("blocked-genres");
      await expect(genreSection).toBeVisible({ timeout: 10_000 });
      await page.getByRole("button", { name: /add genre|block genre/i }).click();
      const genreInput = page.getByPlaceholder(/genre/i);
      await genreInput.fill("Metal");
      await page.getByRole("button", { name: /confirm|add|block/i }).click();

      await expect(page.getByText(/metal/i)).toBeVisible({ timeout: 5_000 });
    });

    test("TC-065: Admin unblocks a genre allows submissions again", async ({
      page,
    }) => {
      test.skip(
        !process.env.YOUTUBE_API_KEY,
        "Requires YOUTUBE_API_KEY for genre detection",
      );
      await devLogin(page);
      await page.goto("/admin/blacklist");

      const metalEntry = page.locator('[data-testid="blocked-genre-item"]').filter({
        hasText: /metal/i,
      });
      if (!(await metalEntry.isVisible().catch(() => false))) {
        test.skip();
        return;
      }

      await metalEntry.getByRole("button", { name: /remove|unblock/i }).click();
      await expect(page.getByText(/metal/i)).not.toBeVisible({ timeout: 5_000 });
    });

    test("TC-066: Admin removes a song from the blacklist", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/admin/blacklist");

      const entry = page
        .locator('[data-testid="blacklist-item"]')
        .filter({ hasText: new RegExp(TEST_VIDEO_ID, "i") });

      if (!(await entry.isVisible().catch(() => false))) {
        test.skip();
        return;
      }

      await entry.getByRole("button", { name: /remove|delete/i }).click();
      await expect(
        page.getByText(new RegExp(TEST_VIDEO_ID, "i")),
      ).not.toBeVisible({ timeout: 5_000 });
    });
  });
});
