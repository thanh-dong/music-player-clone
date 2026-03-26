/// <reference types="node" />
import { test, expect } from "@playwright/test";

// Run serially: tests share the same server DB, and Socket.IO broadcasts from
// one parallel worker cause real-time re-renders in another, corrupting state.
test.describe.configure({ mode: "serial" });

test.describe("Dashboard", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/auth/dev-login");
    await page.waitForURL("/");
    // Wait for React to finish hydrating by confirming event handlers are attached
    await page.waitForFunction(
      () => {
        const input = document.querySelector(
          'input[placeholder="Paste YouTube link or search songs"]',
        );
        return (
          !!input &&
          Object.keys(input).some(
            (k) => k.startsWith("__reactFiber") || k.startsWith("__reactProps"),
          )
        );
      },
      { timeout: 10_000 },
    );
  });

  // ── Auth ────────────────────────────────────────────────────────────

  test("dev login redirects to dashboard", async ({ page }) => {
    await expect(page).toHaveURL("/");
    await expect(page).toHaveTitle(/SilentiumFM|Music Player/i);
  });

  // ── Header ──────────────────────────────────────────────────────────

  test("shows greeting in header", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: /good (morning|afternoon|evening)/i }),
    ).toBeVisible();
  });

  test("shows office subtitle in header", async ({ page }) => {
    await expect(
      page.getByText("Here's what's playing at the office today"),
    ).toBeVisible();
  });

  test("songs added stat badge is hidden for admin users (no daily limit)", async ({ page }) => {
    // Admin users have no daily song limit, so the X/Y added badge is not shown
    await expect(page.getByText(/\d+\/\d+ added/)).not.toBeVisible();
  });

  test("shows songs in queue stat badge", async ({ page }) => {
    await expect(page.getByText(/\d+ songs? in queue/)).toBeVisible();
  });

  test("shows jamming listeners button", async ({ page }) => {
    await expect(page.getByRole("button", { name: /jamming/i })).toBeVisible();
  });

  test("listeners button opens dropdown", async ({ page }) => {
    await page.getByRole("button", { name: /jamming/i }).click();
    await expect(page.getByText("No one is jamming right now")).toBeVisible();
  });

  test("jamming count on button matches user list in dropdown", async ({ page }) => {
    const btn = page.getByRole("button", { name: /jamming/i });
    const btnText = await btn.textContent();

    // Parse the count from e.g. "3 Jamming"
    const match = btnText?.match(/(\d+)\s+jamming/i);
    const countFromButton = match ? Number(match[1]) : 0;

    await btn.click();

    if (countFromButton === 0) {
      await expect(page.getByText(/no one is jamming right now/i)).toBeVisible();
    } else {
      const items = page.locator("ul > li");
      await expect(items).toHaveCount(countFromButton);
    }
  });

  // ── Add Song section ─────────────────────────────────────────────────

  test("shows add song input", async ({ page }) => {
    await expect(
      page.getByPlaceholder("Paste YouTube link or search songs"),
    ).toBeVisible();
  });

  test("shows Add Song button", async ({ page }) => {
    await expect(page.getByRole("button", { name: /add song/i })).toBeVisible();
  });

  test("shows Import Playlist button for admin", async ({ page }) => {
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("https://www.youtube.com/playlist?list=PLtest123");
    await expect(
      page.getByRole("button", { name: /import playlist/i }),
    ).toBeVisible();
  });

  // ── Search songs (requires YOUTUBE_API_KEY) ───────────────────────────

  test("typing a keyword opens the search dropdown", async ({ page }) => {
    test.skip(!process.env.YOUTUBE_API_KEY, "Requires YOUTUBE_API_KEY to be configured");
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("lofi");
    const listbox = page.getByRole("listbox", { name: /search results/i });
    await expect(listbox).toBeVisible({ timeout: 10_000 });
  });

  test("search results show title and channel", async ({ page }) => {
    test.skip(!process.env.YOUTUBE_API_KEY, "Requires YOUTUBE_API_KEY to be configured");
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("lofi");
    const listbox = page.getByRole("listbox", { name: /search results/i });
    await expect(listbox).toBeVisible({ timeout: 10_000 });
    // Wait for spinner to disappear (results loaded)
    await expect(page.locator("[aria-live='polite']")).not.toBeVisible({ timeout: 10_000 });
    const firstOption = listbox.getByRole("option").first();
    await expect(firstOption).toBeVisible();
    // Each result has a thumbnail image
    await expect(firstOption.locator("img")).toBeVisible();
  });

  test("clicking a search result fills the input with a YouTube URL", async ({ page }) => {
    test.skip(!process.env.YOUTUBE_API_KEY, "Requires YOUTUBE_API_KEY to be configured");
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("lofi");
    const listbox = page.getByRole("listbox", { name: /search results/i });
    await expect(listbox).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("[aria-live='polite']")).not.toBeVisible({ timeout: 10_000 });
    await listbox.getByRole("option").first().click();
    const value = await input.inputValue();
    expect(value).toMatch(/youtube\.com\/watch/);
  });

  test("keyboard arrow keys navigate search results", async ({ page }) => {
    test.skip(!process.env.YOUTUBE_API_KEY, "Requires YOUTUBE_API_KEY to be configured");
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("lofi");
    const listbox = page.getByRole("listbox", { name: /search results/i });
    await expect(listbox).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("[aria-live='polite']")).not.toBeVisible({ timeout: 10_000 });
    // Arrow down selects the second option
    await input.press("ArrowDown");
    const second = listbox.getByRole("option").nth(1);
    await expect(second).toHaveAttribute("aria-selected", "true");
  });

  test("pressing Escape closes the search dropdown", async ({ page }) => {
    test.skip(!process.env.YOUTUBE_API_KEY, "Requires YOUTUBE_API_KEY to be configured");
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("lofi");
    const listbox = page.getByRole("listbox", { name: /search results/i });
    await expect(listbox).toBeVisible({ timeout: 10_000 });
    await input.press("Escape");
    await expect(listbox).not.toBeVisible();
  });

  test("non-YouTube URL shows validation error", async ({ page }) => {
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("https://soundcloud.com/some-track");
    await expect(page.getByText("Please paste a valid YouTube URL")).toBeVisible();
  });

  // ── Playlist Queue section (passive checks before state-modifying tests) ──

  test("shows Playlist Queue heading", async ({ page }) => {
    await expect(page.getByText("Playlist Queue")).toBeVisible();
  });

  test("shows view filter dropdown defaulting to All", async ({ page }) => {
    await expect(page.getByRole("button", { name: /^all$/i })).toBeVisible();
  });

  test("view filter dropdown opens with All/Queue/Played options", async ({ page }) => {
    await page.getByRole("button", { name: /^all$/i }).click();
    // Accessible name computation omits the visual dot span, use hasText filter instead
    await expect(page.locator("button").filter({ hasText: /^Queue$/ })).toBeVisible();
    await expect(page.locator("button").filter({ hasText: /^Played$/ })).toBeVisible();
  });


  // ── Add song via YouTube URL (state-modifying) ────────────────────────

  test("pasting a YouTube URL shows a preview card", async ({ page }) => {
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    // Preview card should appear once the debounce + fetch completes
    await expect(page.getByAltText(/never gonna give you up/i)).toBeVisible({ timeout: 15_000 });
  });

  test("Add Song button is enabled after a valid preview loads", async ({ page }) => {
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await expect(page.getByAltText(/never gonna give you up/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /add song/i })).toBeEnabled();
  });

  test("adding a song via URL clears the input and updates queue count", async ({ page }) => {
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    await expect(page.getByAltText(/never gonna give you up/i)).toBeVisible({ timeout: 15_000 });

    const statsBadge = page.getByText(/\d+ songs? in queue/);
    const beforeText = await statsBadge.textContent();
    const beforeCount = Number(beforeText?.match(/(\d+)/)?.[1] ?? 0);

    await page.getByRole("button", { name: /add song/i }).click();

    // Either the song is new (input clears + count increases) or it's a duplicate
    // (error shown). Both are valid outcomes against a persistent test DB.
    await expect(async () => {
      const val = await input.inputValue();
      const errVisible = await page
        .getByText("Song already in today's queue")
        .isVisible();
      if (val !== "" && !errVisible) {
        throw new Error(`Expected input to clear or duplicate error, got: ${val}`);
      }
    }).toPass({ timeout: 10_000 });

    // If input cleared the song was added — verify count increased
    const afterVal = await input.inputValue();
    if (afterVal === "") {
      await expect(statsBadge).toHaveText(
        new RegExp(`${beforeCount + 1} songs? in queue`),
        { timeout: 10_000 },
      );
    }
  });

  test("added song appears in the playlist queue", async ({ page }) => {
    const input = page.getByPlaceholder("Paste YouTube link or search songs");
    await input.fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    // Wait for Add Song button to become enabled (preview loaded)
    await expect(page.getByRole("button", { name: /add song/i })).toBeEnabled({ timeout: 20_000 });

    await page.getByRole("button", { name: /add song/i }).click();

    // Accept both success (input clears) and duplicate (song already in queue)
    await expect(async () => {
      const val = await input.inputValue();
      const errVisible = await page
        .getByText("Song already in today's queue")
        .isVisible();
      if (val !== "" && !errVisible) {
        throw new Error(`Expected input to clear or duplicate error, got: ${val}`);
      }
    }).toPass({ timeout: 10_000 });

    // Either way the song title should already be in the queue table
    await expect(
      page.getByText(/never gonna give you up/i).last(),
    ).toBeVisible({ timeout: 10_000 });
  });

  // ── Sidebar navigation ────────────────────────────────────────────────

  test("shows sidebar with main navigation links", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link", { name: /dashboard/i })).toBeVisible();
    await expect(nav.getByRole("link", { name: /leaderboard/i })).toBeVisible();
    await expect(nav.getByRole("link", { name: /history/i })).toBeVisible();
  });

  test("shows admin link in sidebar for admin user", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    // Admin nav item is labelled "Settings" and points to /admin
    await expect(nav.getByRole("link", { name: /settings/i })).toBeVisible();
  });

  test("sidebar dashboard link is active on dashboard page", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const dashboardLink = nav.getByRole("link", { name: /dashboard/i });
    await expect(dashboardLink).toHaveAttribute("aria-current", "page");
  });

  test("can navigate to leaderboard from sidebar", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await nav.getByRole("link", { name: /leaderboard/i }).click();
    await page.waitForURL("/leaderboard", { timeout: 10_000 });
    await expect(page).toHaveURL("/leaderboard");
  });

  test("can navigate to history from sidebar", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await nav.getByRole("link", { name: /history/i }).click();
    await page.waitForURL("/history", { timeout: 10_000 });
    await expect(page).toHaveURL("/history");
  });

  // ── Logout ────────────────────────────────────────────────────────────

  test("logout button is visible in sidebar", async ({ page }) => {
    await expect(page.getByRole("button", { name: /logout/i })).toBeVisible();
  });

  test("clicking logout redirects to login page", async ({ page }) => {
    await page.getByRole("button", { name: /logout/i }).click();
    await page.waitForURL("/login", { timeout: 10_000 });
    await expect(page).toHaveURL("/login");
  });

  test("after logout the dashboard is no longer accessible", async ({ page }) => {
    await page.getByRole("button", { name: /logout/i }).click();
    await page.waitForURL("/login", { timeout: 10_000 });

    await page.goto("/");
    await page.waitForURL("/login", { timeout: 10_000 });
    await expect(page).toHaveURL("/login");
  });
});
