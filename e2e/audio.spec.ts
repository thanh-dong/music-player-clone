import { test, expect } from "@playwright/test";

async function devLogin(page) {
  await page.goto("/auth/dev-login");
  await page.waitForURL("/");
}

test.describe("Now Playing & Audio Streaming", () => {
  test.describe("INVALID", () => {
    test("TC-025: Now Playing bar is empty when no song is active", async ({
      page,
    }) => {
      await devLogin(page);
      // If nothing is streaming the now-playing bar should not be visible
      const nowPlaying = page.getByTestId("now-playing-bar");
      const isVisible = await nowPlaying.isVisible().catch(() => false);
      if (isVisible) {
        // Bar is present but should show empty/standby state
        await expect(page.getByText(/standby|no song/i)).toBeVisible({
          timeout: 5_000,
        });
      } else {
        // Bar is hidden — correct
        await expect(nowPlaying).not.toBeVisible();
      }
    });
  });

  test.describe("VALID", () => {
    test("TC-026: Now Playing bar shows current song info", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires admin to have started a broadcast; cannot guarantee streaming state in CI",
      );
    });

    test("TC-027: Audio plays through the browser", async ({ page }) => {
      test.fixme(
        true,
        "Cannot assert audio output in Playwright headless; requires manual verification",
      );
    });

    test("TC-028: Progress bar reflects playback position", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires an active broadcast; progress bar only advances during live streaming",
      );
    });

    test("TC-029: Next song auto-advances when current song finishes", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires two songs in queue and waiting for a song to finish — not suitable for CI",
      );
    });

    test("TC-030: Playback is synchronized across multiple users", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Multi-user real-time test; requires two independent browser contexts with active broadcast",
      );
    });
  });
});
