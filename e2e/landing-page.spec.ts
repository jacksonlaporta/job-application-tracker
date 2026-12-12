import { expect, test } from "@playwright/test";

test("a signed-out visitor sees the landing page and the way to sign in", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Track job applications in one place." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in or create an account" }),
  ).toBeVisible();
});
