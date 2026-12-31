import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { InvalidCsvRow } from "../app/lib/csv-rows";
import { formatImportTime } from "../app/lib/import-time";
import { query } from "./database";
import { announcement, importRows, NEXT_READING, reasonsOf } from "./imports-page";
import { signInAsNewUser } from "./sign-in";

const FILE_PROBLEMS = [
  'The header has a column named "salary". The only columns are title, company, url, stage, applied_on and notes, written exactly like that.',
  'The header has no "company" column, which every file needs.',
  "The file has no rows. Write the column names in row 1, and one application in each row below it.",
];

const INVALID_ROWS: InvalidCsvRow[] = [
  {
    row: 3,
    reasons: [
      { column: "title", reason: "Enter the job title" },
      {
        column: "applied_on",
        reason: "Write the date as YYYY-MM-DD, such as 2026-12-19, for a day that exists",
      },
    ],
  },
  { row: 5, reasons: [{ column: null, reason: "The row has 2 cells, and the header has 6" }] },
  { row: 1001, reasons: [{ column: "company", reason: "Enter the company's name" }] },
];

type ImportDetails = {
  createdAt?: Date;
  state?: "InProgress" | "Finished" | "Refused";
  rowCount?: number;
  fileProblems?: string[];
  invalidRows?: InvalidCsvRow[];
};

async function createImport(
  userId: number,
  {
    createdAt = new Date(),
    state = "InProgress",
    rowCount,
    fileProblems,
    invalidRows,
  }: ImportDetails = {},
) {
  const [{ id }] = await query<{ id: number }>(
    `INSERT INTO imports
       (user_id, file_key, state, row_count, file_problems, invalid_rows, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     RETURNING id`,
    [
      userId,
      `${userId}/${randomUUID()}`,
      state,
      rowCount,
      fileProblems && JSON.stringify(fileProblems),
      invalidRows && JSON.stringify(invalidRows),
      createdAt.toISOString(),
    ],
  );

  return id;
}

function finishImports(...ids: number[]) {
  return query("UPDATE imports SET state = 'Finished', row_count = 3 WHERE id = ANY($1)", [ids]);
}

function minutesAgo(minutes: number) {
  return new Date(Date.now() - minutes * 60 * 1000);
}

function finishedText(createdAt: Date) {
  return `The import of ${formatImportTime(createdAt)} is finished: 3 applications.`;
}

async function openImports(page: Page) {
  await page.goto("/imports");
  await expect(page.getByRole("button", { name: "Upload file" })).toBeEnabled();
}

for (const path of ["/imports", "/imports/1", "/imports/new"]) {
  test(`signed out, ${path} leads to the landing page`, async ({ page }) => {
    await page.goto(path);

    await expect(page).toHaveURL("/");
    await expect(
      page.getByRole("heading", { name: "Track job applications in one place." }),
    ).toBeVisible();
  });
}

test("signed out, the address that the page reads the list from answers 401, with no list", async ({
  request,
}) => {
  const response = await request.get("/api/imports");

  expect(response.status()).toBe(401);
  expect(await response.text()).toBe("");
});

test("with no imports, the list says so", async ({ context, page }) => {
  await signInAsNewUser(context);

  await page.goto("/imports");

  await expect(page.getByText("No imports yet.", { exact: true })).toBeVisible();
  await expect(importRows(page)).toHaveCount(0);
});

test("the list shows each import by its date and time in London, with its state and what comes next to it", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const justNow = new Date();
  await createImport(userId, {
    createdAt: new Date("2026-07-01T14:05:00Z"),
    state: "Finished",
    rowCount: 1,
  });
  await createImport(userId, { createdAt: new Date("2026-12-17T08:00:00Z") });
  const refusedId = await createImport(userId, {
    createdAt: new Date("2026-12-18T14:05:00Z"),
    state: "Refused",
    fileProblems: FILE_PROBLEMS,
  });
  await createImport(userId, {
    createdAt: new Date("2026-12-19T09:30:00Z"),
    state: "Finished",
    rowCount: 3,
  });
  await createImport(userId, { createdAt: justNow });

  await page.goto("/imports");

  await expect(importRows(page)).toHaveText(
    [
      `${formatImportTime(justNow)} In progress`,
      "19 December 2026 at 09:30 GMT Finished 3 applications",
      "18 December 2026 at 14:05 GMT Refused See the reasons for the import of 18 December 2026 at 14:05 GMT",
      "17 December 2026 at 08:00 GMT Not finished Upload the file again.",
      "1 July 2026 at 15:05 BST Finished 1 application",
    ],
    { useInnerText: true },
  );

  await page
    .getByRole("link", { name: "See the reasons for the import of 18 December 2026 at 14:05 GMT" })
    .click();
  await expect(page).toHaveURL(`/imports/${refusedId}`);
});

test("the page of a refused import shows its date and time, and every problem of its file", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const id = await createImport(userId, {
    createdAt: new Date("2026-12-18T14:05:00Z"),
    state: "Refused",
    fileProblems: FILE_PROBLEMS,
  });

  await page.goto(`/imports/${id}`);

  await expect(page.getByRole("main")).toContainText("18 December 2026 at 14:05 GMT");
  await expect(reasonsOf(page).getByRole("listitem")).toHaveText(FILE_PROBLEMS);
});

test("the page of a refused import shows every invalid row with its number, and each reason with its column, or alone when it has none", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const id = await createImport(userId, { state: "Refused", invalidRows: INVALID_ROWS });

  await page.goto(`/imports/${id}`);

  await expect(reasonsOf(page)).toHaveText(
    [
      "Reasons",
      "Row 3",
      "title: Enter the job title",
      "applied_on: Write the date as YYYY-MM-DD, such as 2026-12-19, for a day that exists",
      "Row 5",
      "The row has 2 cells, and the header has 6",
      "Row 1001",
      "company: Enter the company's name",
    ].join(" "),
    { useInnerText: true },
  );
});

for (const [description, idFor] of [
  ["an import in progress", (userId: number) => createImport(userId)],
  [
    "a finished import",
    (userId: number) => createImport(userId, { state: "Finished", rowCount: 1 }),
  ],
  ["an id that no import has", async () => 2147483647],
  ["an id that is not a number", async () => "abc"],
  ["the old address of the upload page", async () => "new"],
] as const) {
  test(`${description} gives "Import not found", with the status 200`, async ({
    context,
    page,
  }) => {
    const userId = await signInAsNewUser(context);

    const response = await page.goto(`/imports/${await idFor(userId)}`);

    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Import not found" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to your imports" })).toBeVisible();
  });
}

test('another user\'s refused import gives "Import not found", with the status 200', async ({
  context,
  page,
}) => {
  const ownerId = await signInAsNewUser(context);
  const id = await createImport(ownerId, { state: "Refused", fileProblems: FILE_PROBLEMS });
  await page.goto(`/imports/${id}`);
  await expect(page.getByText(FILE_PROBLEMS[0])).toBeVisible();

  await signInAsNewUser(context);
  const response = await page.reload();

  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Import not found" })).toBeVisible();
  await expect(page.getByText(FILE_PROBLEMS[0])).toHaveCount(0);
});

test("the link back to the imports shows the list as it is now, and nothing is announced", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const id = await createImport(userId, { createdAt: minutesAgo(2) });
  await createImport(userId, {
    createdAt: minutesAgo(5),
    state: "Refused",
    fileProblems: FILE_PROBLEMS,
  });

  await openImports(page);
  await expect(importRows(page).first()).toContainText("In progress");
  await page.getByRole("link", { name: /^See the reasons/ }).click();
  await expect(reasonsOf(page)).toBeVisible();
  await finishImports(id);
  await page.getByRole("link", { name: "Back to your imports" }).click();

  await expect(importRows(page).first()).toContainText("Finished", { timeout: 3_000 });
  await expect(announcement(page)).toBeEmpty();
});

test("the browser's Back returns to the list as it was last read, and nothing is announced", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const id = await createImport(userId);

  await openImports(page);
  await query("UPDATE imports SET state = 'Refused', file_problems = $2 WHERE id = $1", [
    id,
    JSON.stringify(FILE_PROBLEMS),
  ]);
  await page.getByRole("link", { name: /^See the reasons/ }).click();
  await expect(reasonsOf(page)).toBeVisible();
  await page.goBack();

  await expect(importRows(page)).toContainText("Refused", { timeout: 3_000 });
  await expect(announcement(page)).toBeEmpty();
});

test("nothing is announced when the page opens, and then a change is, with the import's name and new state", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const createdAt = minutesAgo(2);
  const id = await createImport(userId, { createdAt });
  await createImport(userId, { createdAt: minutesAgo(5), state: "Finished", rowCount: 3 });

  await openImports(page);
  await expect(importRows(page).first()).toContainText("In progress");
  await expect(announcement(page)).toBeEmpty();
  await finishImports(id);

  await expect(announcement(page)).toHaveText(finishedText(createdAt), NEXT_READING);
  await expect(importRows(page).first()).toContainText("Finished");
});

test("two imports that change in the same reading are both announced", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const older = minutesAgo(5);
  const newer = minutesAgo(2);
  const olderId = await createImport(userId, { createdAt: older });
  const newerId = await createImport(userId, { createdAt: newer });

  await openImports(page);
  await finishImports(olderId, newerId);

  await expect(announcement(page)).toHaveText(
    `${finishedText(newer)} ${finishedText(older)}`,
    NEXT_READING,
  );
});

test("a change with the same text as the one before is announced again", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const createdAt = minutesAgo(2);
  const firstId = await createImport(userId, { createdAt });
  const secondId = await createImport(userId, { createdAt });

  await openImports(page);
  await finishImports(firstId);
  await expect(announcement(page)).toHaveText(finishedText(createdAt), NEXT_READING);
  const first = await announcement(page).locator("span").elementHandle();
  await finishImports(secondId);
  await expect(importRows(page).filter({ hasText: "Finished" })).toHaveCount(2, NEXT_READING);

  await expect(announcement(page)).toHaveText(finishedText(createdAt));
  expect(await first?.evaluate((element) => element.isConnected)).toBe(false);
});

test("an import that reaches 16 minutes while the page is open shows as not finished, and the readings stop", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  await createImport(userId, { createdAt: minutesAgo(15 + 50 / 60) });
  const requests: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  await page.clock.install();

  await openImports(page);
  await expect(importRows(page)).toContainText("In progress");
  await expect(importRows(page)).toContainText("Not finished", { timeout: 20_000 });
  expect(requests).toContain("/api/imports");

  requests.length = 0;
  await page.clock.runFor(60_000);
  await page.evaluate(() => fetch("/health"));

  expect(requests).toEqual(["/health"]);
});

test("with no network the page stays as it is, and the list is up to date again once the network is back", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const id = await createImport(userId);

  await openImports(page);
  await context.setOffline(true);
  await page.waitForEvent("requestfailed");
  await finishImports(id);
  await page.waitForEvent("requestfailed");

  await expect(page).toHaveURL("/imports");
  await expect(importRows(page)).toContainText("In progress");

  await context.setOffline(false);

  await expect(importRows(page)).toContainText("Finished", NEXT_READING);
});

test("a reading that the server answers with an error leaves the list as it is, and the next one updates it", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const id = await createImport(userId);
  await page.route(
    "/api/imports",
    (route) => route.fulfill({ status: 500, json: { message: "Internal Server Error" } }),
    { times: 1 },
  );

  await openImports(page);
  await finishImports(id);
  const refused = await page.waitForResponse("/api/imports");

  expect(refused.status()).toBe(500);
  await expect(importRows(page)).toContainText("In progress");
  await expect(importRows(page)).toContainText("Finished", NEXT_READING);
});

test("a reading with no answer after 5 seconds is given up, and the next one updates the list", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const id = await createImport(userId);
  await page.route("/api/imports", () => {}, { times: 1 });

  await openImports(page);
  await finishImports(id);
  const givenUp = await page.waitForEvent("requestfailed");

  expect(new URL(givenUp.url()).pathname).toBe("/api/imports");
  await expect(importRows(page)).toContainText("Finished", NEXT_READING);
});
