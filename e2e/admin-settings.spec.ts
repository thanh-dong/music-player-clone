import { test, expect } from "@playwright/test";

test.describe.configure({ mode: "serial" });

async function devLogin(page) {
  await page.goto("/auth/dev-login");
  await page.waitForURL("/");
}

test.describe("Admin: Settings", () => {
  test.describe("INVALID", () => {
    test("TC-088: Upload YouTube cookies file exceeding 100KB is rejected", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/admin/settings");
      await expect(page).toHaveURL("/admin/settings");

      // Generate a >100KB buffer in memory and attempt upload
      const oversizedContent = "x".repeat(102_400 + 1); // 100KB + 1 byte
      const fileInput = page.locator('input[type="file"]').first();

      await fileInput.setInputFiles({
        name: "cookies.txt",
        mimeType: "text/plain",
        buffer: Buffer.from(oversizedContent),
      });

      await expect(
        page.getByText(/too large|size limit|100\s*kb/i),
      ).toBeVisible({ timeout: 5_000 });
    });

    test("TC-089: Invalid YouTube cookies file fails validation", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/admin/settings");

      const fileInput = page.locator('input[type="file"]').first();
      await fileInput.setInputFiles({
        name: "cookies.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("this is not a valid netscape cookie file"),
      });

      const validateBtn = page.getByRole("button", { name: /validate/i });
      if (await validateBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await validateBtn.click();
      }

      await expect(
        page.getByText(/invalid|failed|error/i),
      ).toBeVisible({ timeout: 10_000 });
    });
  });

  test.describe("VALID", () => {
    test("TC-090: Admin changes daily song limit and it takes effect", async ({
      page,
    }) => {
      await devLogin(page);
      await page.goto("/admin/settings");
      await expect(page).toHaveURL("/admin/settings");

      const limitInput = page.getByLabel(/daily.*limit|songs.*per.*day/i);
      await expect(limitInput).toBeVisible({ timeout: 10_000 });

      const current = await limitInput.inputValue();
      const newLimit = current === "3" ? "5" : "3";

      await limitInput.fill(newLimit);
      await page.getByRole("button", { name: /save|update/i }).click();

      await expect(
        page.getByText(/saved|updated|success/i),
      ).toBeVisible({ timeout: 5_000 });

      // Reload and confirm persisted
      await page.reload();
      await expect(limitInput).toHaveValue(newLimit);
    });

    test("TC-091: Admin uploads valid YouTube cookies file", async ({
      page,
    }) => {
      test.fixme(
        true,
        "Requires a real valid Netscape-format cookies file from a YouTube session; cannot generate in CI",
      );
    });
  });
});
