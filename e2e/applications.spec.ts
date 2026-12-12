import { expect, test, type Page } from "@playwright/test";
import { signInAsNewUser } from "./sign-in";

async function addApplication(page: Page, title: string, company: string) {
  await page.getByRole("link", { name: "Add an application" }).click();
  await page.getByRole("textbox", { name: "Job title" }).fill(title);
  await page.getByRole("textbox", { name: "Company" }).fill(company);
  await page.getByRole("button", { name: "Add application" }).click();
  await expect(
    page.getByRole("heading", { name: "Your applications" }),
  ).toBeVisible();
}

test("a signed-in user adds an application, sees it first in the list and moves it to Interview", async ({
  context,
  page,
}) => {
  await signInAsNewUser(context);
  await page.goto("/");
  await expect(page.getByText("No applications yet.")).toBeVisible();

  await addApplication(page, "Data analyst", "Brackenfield Rail");
  await addApplication(page, "Backend engineer", "Tollbridge Freight");

  const rows = page.getByRole("main").getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Backend engineer");
  await expect(rows.first()).toContainText("Stage: Saved");

  await page
    .getByRole("link", { name: "Edit Backend engineer at Tollbridge Freight" })
    .click();
  await page.getByRole("combobox", { name: "Stage" }).selectOption("Interview");
  await page.getByRole("button", { name: "Save changes" }).click();

  await expect(rows.first()).toContainText("Stage: Interview");

  await page.reload();
  await expect(rows.first()).toContainText("Backend engineer");
  await expect(rows.first()).toContainText("Stage: Interview");
  await expect(rows.last()).toContainText("Stage: Saved");
});
