import { test, expect } from "@playwright/test";

test("login page loads", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle(/SilentiumFM|Music Player/i);
  await expect(page.getByRole("link", { name: /slack/i })).toBeVisible();
});
