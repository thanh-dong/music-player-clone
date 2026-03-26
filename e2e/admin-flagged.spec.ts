import { test, expect } from "@playwright/test";

async function devLogin(page) {
  await page.goto("/auth/dev-login");
  await page.waitForURL("/");
}

test.describe("Admin: Flagged Songs", () => {
  test.describe("INVALID", () => {
    test("TC-067: Regular user cannot access admin flagged page", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires a non-admin dev-login fixture; /auth/dev-login always creates an admin",
      );
    });
  });

  test.describe("VALID", () => {
    test("TC-068: Admin sees list of suspended/flagged songs", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/admin/flagged");
      await expect(page).toHaveURL("/admin/flagged");
      await expect(
        page.getByRole("heading", { name: /flagged|suspended/i }),
      ).toBeVisible({ timeout: 10_000 });
    });

    test("TC-069: Admin views flag details for a song", async ({ page }) => {
      await devLogin(page);
      await page.goto("/admin/flagged");

      const flaggedItem = page
        .locator('[data-testid="flagged-song-item"]')
        .first();
      if (!(await flaggedItem.isVisible({ timeout: 3_000 }).catch(() => false))) {
        test.skip();
        return;
      }

      await flaggedItem.click();
      // Flag details (who flagged, reasons) should be visible after clicking
      await expect(
        page.getByTestId("flag-details"),
      ).toBeVisible({ timeout: 5_000 });
    });

    test("TC-070: Admin reinstates a flagged song to the active queue", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/admin/flagged");

      const flaggedItem = page
        .locator('[data-testid="flagged-song-item"]')
        .first();
      if (!(await flaggedItem.isVisible({ timeout: 3_000 }).catch(() => false))) {
        test.skip();
        return;
      }

      await flaggedItem
        .getByRole("button", { name: /reinstate/i })
        .click();

      const confirmBtn = page.getByRole("button", { name: /confirm|yes/i });
      if (await confirmBtn.isVisible({ timeout: 1_000 }).catch(() => false)) {
        await confirmBtn.click();
      }

      await expect(flaggedItem).not.toBeVisible({ timeout: 5_000 });
    });

    test("TC-071: Admin permanently removes a flagged song", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/admin/flagged");

      const flaggedItem = page
        .locator('[data-testid="flagged-song-item"]')
        .first();
      if (!(await flaggedItem.isVisible({ timeout: 3_000 }).catch(() => false))) {
        test.skip();
        return;
      }

      const titleText = await flaggedItem
        .getByTestId("song-title")
        .textContent()
        .catch(() => "");

      await flaggedItem
        .getByRole("button", { name: /remove permanently|delete/i })
        .click();

      const confirmBtn = page.getByRole("button", { name: /confirm|yes/i });
      if (await confirmBtn.isVisible({ timeout: 1_000 }).catch(() => false)) {
        await confirmBtn.click();
      }

      if (titleText) {
        await expect(
          page.getByText(new RegExp(titleText, "i")),
        ).not.toBeVisible({ timeout: 5_000 });
      }
    });

    test("TC-072: Bulk resolve multiple flagged songs", async ({ page }) => {
      test.fixme(
        true,
        "Requires multiple pre-suspended songs; run after TC-034 creates suspended songs",
      );
    });
  });
});
