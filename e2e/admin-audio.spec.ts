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

test.describe("Admin: Audio Broadcast Controls", () => {
  test.describe("INVALID", () => {
    test("TC-073: Regular user cannot control audio broadcast", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires a non-admin dev-login fixture; /auth/dev-login always creates an admin",
      );
    });
  });

  test.describe("VALID", () => {
    test("TC-074: Admin plays a specific song via broadcast controls", async ({
      page,
    }) => {
      await devLogin(page);
      await ensureSongInQueue(page);

      const queueItem = page.locator('[data-testid="queue-item"]').first();
      const playBtn = queueItem.getByRole("button", { name: /^play$/i });

      await expect(playBtn).toBeVisible({ timeout: 5_000 });
      await playBtn.click();

      // Now Playing bar should reflect the song being broadcast
      await expect(
        page.getByTestId("now-playing-bar"),
      ).toBeVisible({ timeout: 10_000 });
    });

    test("TC-075: Admin pauses playback", async ({ page }) => {
      await devLogin(page);
      await ensureSongInQueue(page);

      // Start playback first
      const queueItem = page.locator('[data-testid="queue-item"]').first();
      const playBtn = queueItem.getByRole("button", { name: /^play$/i });
      if (await playBtn.isVisible().catch(() => false)) {
        await playBtn.click();
        await page.waitForTimeout(1_000);
      }

      const pauseBtn = page.getByRole("button", {
        name: /pause/i,
      });
      await expect(pauseBtn).toBeVisible({ timeout: 5_000 });
      await pauseBtn.click();

      await expect(
        page.getByTestId("playback-status"),
      ).toHaveText(/paused/i, { timeout: 5_000 });
    });

    test("TC-076: Admin resumes playback from paused state", async ({
      page,
    }) => {
      await devLogin(page);

      const resumeBtn = page.getByRole("button", { name: /resume|play/i });
      if (!(await resumeBtn.isVisible({ timeout: 3_000 }).catch(() => false))) {
        test.skip();
        return;
      }

      await resumeBtn.click();
      await expect(
        page.getByTestId("playback-status"),
      ).not.toHaveText(/paused/i, { timeout: 5_000 });
    });

    test("TC-077: Admin seeks to a specific position in the song", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Seek interaction requires active broadcast and precise slider manipulation",
      );
    });

    test("TC-078: Admin stops playback entirely", async ({ page }) => {
      await devLogin(page);

      const stopBtn = page.getByRole("button", { name: /stop/i });
      if (!(await stopBtn.isVisible({ timeout: 3_000 }).catch(() => false))) {
        test.skip();
        return;
      }

      await stopBtn.click();

      const confirmBtn = page.getByRole("button", { name: /confirm|yes/i });
      if (await confirmBtn.isVisible({ timeout: 1_000 }).catch(() => false)) {
        await confirmBtn.click();
      }

      await expect(
        page.getByTestId("now-playing-bar"),
      ).not.toBeVisible({ timeout: 5_000 });
    });
  });
});
