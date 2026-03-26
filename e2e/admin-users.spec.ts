import { test, expect } from "@playwright/test";

test.describe.configure({ mode: "serial" });

async function devLogin(page) {
  await page.goto("/auth/dev-login");
  await page.waitForURL("/");
}

test.describe("Admin: User Management", () => {
  test.describe("INVALID", () => {
    test("TC-057: Regular user cannot access admin user management page", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires a non-admin dev-login fixture; /auth/dev-login always creates an admin",
      );
    });
  });

  test.describe("VALID", () => {
    test("TC-058: Admin sees all registered users", async ({ page }) => {
      await devLogin(page);
      await page.goto("/admin/users");
      await expect(page).toHaveURL("/admin/users");
      await expect(
        page.getByRole("heading", { name: /users/i }),
      ).toBeVisible({ timeout: 10_000 });
      // At least the dev-login user should be listed
      const rows = page.locator('[data-testid="user-row"]');
      await expect(rows.first()).toBeVisible({ timeout: 10_000 });
    });

    test("TC-059: Admin grants admin access to a regular user", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires a second non-admin user to be present in the system to toggle",
      );
    });

    test("TC-060: Admin revokes admin access from another admin", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires a second admin user to be present; revoking own admin is not safe to automate",
      );
    });
  });
});
