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

test("a signed-in user gives an application a date and notes, changes both and removes both", async ({
  context,
  page,
}) => {
  const date = page.getByRole("textbox", { name: "Date applied (optional)" });
  const notes = page.getByRole("textbox", { name: "Notes (optional)" });
  const row = page.getByRole("main").getByRole("listitem");
  const editLink = page.getByRole("link", {
    name: "Edit Backend engineer at Tollbridge Freight",
  });
  const save = page.getByRole("button", { name: "Save changes" });

  await signInAsNewUser(context);
  await page.goto("/applications/new");
  await page.getByRole("textbox", { name: "Job title" }).fill("Backend engineer");
  await page.getByRole("textbox", { name: "Company" }).fill("Tollbridge Freight");
  await date.fill("2026-12-19");
  await notes.fill("Spoke to the recruiter.\nAsked about testing.");
  await page.getByRole("button", { name: "Add application" }).click();

  await expect(row).toContainText("Applied on 19 December 2026");
  await expect(row).not.toContainText("Spoke to the recruiter.");

  await editLink.click();
  await expect(date).toHaveValue("2026-12-19");
  await expect(notes).toHaveValue(
    "Spoke to the recruiter.\nAsked about testing.",
  );
  await date.fill("2026-07-01");
  await notes.fill("Second interview on Thursday.");
  await save.click();

  await expect(row).toContainText("Applied on 1 July 2026");

  await editLink.click();
  await expect(notes).toHaveValue("Second interview on Thursday.");
  await date.fill("");
  await notes.fill("");
  await save.click();

  await expect(row).toBeVisible();
  await expect(row).not.toContainText("Applied on");

  await editLink.click();
  await expect(date).toHaveValue("");
  await expect(notes).toHaveValue("");
});
