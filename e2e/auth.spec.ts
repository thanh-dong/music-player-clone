import { test, expect } from "@playwright/test";

// TC-001 covered in dashboard.test.ts: "after logout the dashboard is no longer accessible"
// TC-007 covered in login.test.ts: "login page loads"
// TC-008 covered in dashboard.test.ts: implied by dev-login redirect

test.describe("Authentication (Slack OAuth)", () => {
  test.describe("INVALID", () => {
    test("TC-002: Access history without login", async ({ page }) => {
      await page.goto("/history");
      await expect(page).toHaveURL(/\/login/);
    });

    test("TC-003: Access leaderboard without login", async ({ page }) => {
      await page.goto("/leaderboard");
      await expect(page).toHaveURL(/\/login/);
    });

    test("TC-004: Access admin page as regular user", async ({ page }) => {
      test.fixme(
        true,
        "Requires a non-admin dev-login fixture; /auth/dev-login always creates an admin",
      );
    });

    test("TC-005: Access admin users page as regular user", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires a non-admin dev-login fixture; /auth/dev-login always creates an admin",
      );
    });

    test("TC-006: Session expired after 8 hours of inactivity", async ({
      page,
    }) => {
      test.fixme(true, "Cannot simulate 8-hour session expiry in automated test");
    });
  });

  test.describe("VALID", () => {
    test("TC-009: Session auto-renews when under 1 hour remains", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Cannot forge a near-expiry session token in automated test",
      );
    });
  });
});
