import { test, expect } from "@playwright/test";

// TC-013 covered in dashboard.test.ts: "non-YouTube URL shows validation error"
// TC-015 covered in dashboard.test.ts: "adding a song via URL clears the input and updates queue count"
// TC-016 covered in dashboard.test.ts: "pasting a YouTube URL shows a preview card"

test.describe.configure({ mode: "serial" });

const VALID_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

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

test.describe("Song Submission", () => {
  test.describe("INVALID", () => {
    test("TC-010: Submit 6th song in a single day (daily limit)", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires a non-admin user with exactly 5 submissions today; admin has no daily limit",
      );
    });

    test("TC-011: Submit a blacklisted song", async ({ page }) => {
      test.fixme(
        true,
        "Requires a song to be pre-blacklisted via admin; run after admin-blacklist tests",
      );
    });

    test("TC-012: Submit a duplicate URL already in today's queue", async ({
      page,
    }) => {
      await devLogin(page);
      const input = page.getByPlaceholder(
        "Paste YouTube link or search songs",
      );

      // First submission (may already be in queue from a prior run — that's fine)
      await input.fill(VALID_URL);
      await page.getByRole("button", { name: /add song/i }).click();

      // Wait for either success or duplicate error
      await page.waitForTimeout(2_000);

      // Second submission — must be a duplicate now
      await input.fill(VALID_URL);
      await expect(page.getByAltText(/never gonna give you up/i)).toBeVisible({
        timeout: 15_000,
      });
      await page.getByRole("button", { name: /add song/i }).click();
      await expect(
        page.getByText(/already in today's queue/i),
      ).toBeVisible({ timeout: 10_000 });
    });

    test("TC-014: Submit a song of a blocked genre", async ({ page }) => {
      test.skip(
        !process.env.YOUTUBE_API_KEY,
        "Requires YOUTUBE_API_KEY for genre detection",
      );
      test.fixme(
        true,
        "Requires a genre to be pre-blocked via /admin/blacklist; run after admin-blacklist tests",
      );
    });
  });

  test.describe("VALID", () => {
    test("TC-017: Queue updates in real-time after submission", async ({
      page,
      browser,
    }) => {
      test.fixme(
        true,
        "Multi-user real-time test; requires two independent browser contexts",
      );
    });

    test("TC-018: Points awarded after song submission (+5)", async ({
      page,
    }) => {
      await devLogin(page);

      // Read current points — locate the points badge in the sidebar/header
      const pointsBadge = page
        .getByText(/\d+\s*pts?/i)
        .first();
      await pointsBadge.waitFor({ timeout: 10_000 });
      const before = await pointsBadge.textContent();
      const beforePts = Number(before?.match(/(\d+)/)?.[1] ?? 0);

      const input = page.getByPlaceholder(
        "Paste YouTube link or search songs",
      );
      // Use a unique video so it won't be a duplicate
      await input.fill("https://www.youtube.com/watch?v=9bZkp7q19f0");
      await page.getByRole("button", { name: /add song/i }).click();

      // Accept success (input clears) — if duplicate, skip assertion
      await expect(async () => {
        const val = await input.inputValue();
        const errVisible = await page
          .getByText(/already in today's queue/i)
          .isVisible();
        if (val !== "" && !errVisible) throw new Error("Waiting for result");
      }).toPass({ timeout: 10_000 });

      const afterVal = await input.inputValue();
      if (afterVal === "") {
        // Song was added — points should have increased by 5
        const after = await pointsBadge.textContent();
        const afterPts = Number(after?.match(/(\d+)/)?.[1] ?? 0);
        expect(afterPts).toBe(beforePts + 5);
      }
    });
  });
});
