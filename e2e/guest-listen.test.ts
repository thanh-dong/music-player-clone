import { test, expect } from "@playwright/test";

test.describe("Guest listening flow", () => {
  test.beforeEach(async ({ page }) => {
    // Clear guest session so each test starts fresh
    await page.goto("/login");
    await page.evaluate(() =>
      localStorage.removeItem("silentiumfm:guest-listener"),
    );
  });

  test("navigates to radio page after clicking Listen SilentiumFM", async ({
    page,
  }) => {
    await page.goto("/login");

    await page.getByRole("link", { name: /listen silentiumfm/i }).click();

    await expect(page).toHaveURL("/radio");
  });

  test("radio page shows guest identity", async ({ page }) => {
    await page.goto("/radio");

    await expect(
      page.getByText(/listening as/i),
    ).toBeVisible();
  });

  test("radio page shows now playing section", async ({ page }) => {
    await page.goto("/radio");

    // Status badge: LIVE or STANDBY
    await expect(
      page.getByText(/live|standby/i).first(),
    ).toBeVisible();
  });

  test("radio page shows audio start button", async ({ page }) => {
    await page.goto("/radio");

    await expect(
      page.getByRole("button", { name: /start listening|listening|unmute/i }),
    ).toBeVisible();
  });

  test("radio page shows login with Slack prompt", async ({ page }) => {
    await page.goto("/radio");

    await expect(
      page.getByRole("link", { name: /login with slack/i }),
    ).toBeVisible();
  });

  test("guest session persists on page reload", async ({ page }) => {
    await page.goto("/radio");

    // Grab the guest name rendered on first visit
    const guestNameLocator = page.getByText(/listening as/i);
    await guestNameLocator.waitFor();
    const firstText = await guestNameLocator.textContent();

    await page.reload();

    const reloadText = await guestNameLocator.textContent();
    expect(reloadText).toBe(firstText);
  });
});
