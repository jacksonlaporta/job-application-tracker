import { expect, type Page, type Request, type Route } from "@playwright/test";
import { Client } from "pg";
import { BUCKET_ADDRESS, FAKE_AWS_ENVIRONMENT } from "./fake-aws";
import { s3Event } from "./fake-aws-server";
import { signInAsNewUser } from "./sign-in";
import { test } from "./worker-process";

const CSV = "title,company\nData analyst,Brackenfield Rail\n";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

async function importsOf(userId: number) {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });

  await client.connect();

  try {
    const result = await client.query<{ file_key: string; state: string }>(
      "SELECT file_key, state FROM imports WHERE user_id = $1 ORDER BY id",
      [userId],
    );

    return result.rows;
  } finally {
    await client.end();
  }
}

async function standInForS3(page: Page, answer: (route: Route) => Promise<void>) {
  const requests: Request[] = [];

  await page.route(/amazonaws\.com/, async (route) => {
    requests.push(route.request());
    await answer(route);
  });

  return requests;
}

function answerWith(status: number) {
  return async (route: Route) =>
    route.fulfill({
      status,
      headers: {
        "access-control-allow-origin": (await route.request().headerValue("origin")) ?? "",
      },
    });
}

function watchPosts(page: Page) {
  const posts: string[] = [];

  page.on("request", (request) => {
    if (request.method() === "POST") {
      posts.push(request.url());
    }
  });

  return posts;
}

async function formOf(request: Request) {
  const body = request.postDataBuffer();

  if (!body) {
    throw new Error("The upload had no body.");
  }

  return new Response(new Uint8Array(body), {
    headers: { "content-type": (await request.headerValue("content-type")) ?? "" },
  }).formData();
}

async function chooseFile(page: Page, name: string, buffer: Buffer) {
  await page
    .getByLabel("CSV file", { exact: true })
    .setInputFiles({ name, mimeType: "text/csv", buffer });
}

test("a signed-in user uploads a CSV file straight to S3, under the key of their new import", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const uploads = await standInForS3(page, answerWith(204));

  await page.goto("/imports/new");
  await expect(page.getByRole("heading", { name: "Import applications" })).toBeVisible();
  await chooseFile(page, "applications.csv", Buffer.from(CSV));
  await page.getByRole("button", { name: "Upload file" }).click();

  await expect(
    page.getByText("Received applications.csv. The import is in progress."),
  ).toBeVisible();

  const imports = await importsOf(userId);
  expect(imports).toEqual([
    { file_key: expect.stringMatching(new RegExp(`^${userId}/${UUID}$`)), state: "InProgress" },
  ]);
  expect(uploads.map((request) => [request.method(), request.url()])).toEqual([
    ["POST", BUCKET_ADDRESS],
  ]);

  const form = await formOf(uploads[0]);
  const file = form.get("file");
  expect(form.get("key")).toBe(imports[0].file_key);
  expect([...form.keys()].at(-1)).toBe("file");
  expect(typeof file === "string" ? file : [file?.name, await file?.text()]).toEqual([
    "applications.csv",
    CSV,
  ]);
});

test("the worker saves an uploaded file, and its applications appear in the list in the order of the file", async ({
  context,
  page,
  aws,
  startWorker,
}) => {
  const bucket = FAKE_AWS_ENVIRONMENT.IMPORTS_BUCKET;
  const userId = await signInAsNewUser(context);
  const uploads = await standInForS3(page, answerWith(204));
  await startWorker();

  await page.goto("/imports/new");
  await chooseFile(
    page,
    "applications.csv",
    Buffer.from(
      "title,company\nData analyst,Brackenfield Rail\nBackend engineer,Tollbridge Freight\nDesigner,Oakmere Studio\n",
    ),
  );
  await page.getByRole("button", { name: "Upload file" }).click();
  await expect(
    page.getByText("Received applications.csv. The import is in progress."),
  ).toBeVisible();

  const form = await formOf(uploads[0]);
  const key = String(form.get("key"));
  aws.files.set(`${bucket}/${key}`, await new Response(form.get("file")).bytes());
  aws.queue({ message: s3Event({ bucket, key }) });
  await aws.idle();

  expect(await importsOf(userId)).toEqual([{ file_key: key, state: "Finished" }]);
  expect(aws.requests).toContain("credentials");
  expect(aws.requests).toContain("delete delivery 1");

  await page.goto("/");
  await expect(page.getByRole("main").getByRole("listitem")).toContainText([
    "Data analyst",
    "Backend engineer",
    "Designer",
  ]);
});

for (const [description, answer] of [
  ["answers 403", answerWith(403)],
  ["does not answer, as after a CORS error", (route: Route) => route.abort("failed")],
] as const) {
  test(`when S3 ${description}, the page says that the file could not be sent`, async ({
    context,
    page,
  }) => {
    const userId = await signInAsNewUser(context);
    const uploads = await standInForS3(page, answer);

    await page.goto("/imports/new");
    await chooseFile(page, "applications.csv", Buffer.from(CSV));
    await page.getByRole("button", { name: "Upload file" }).click();

    await expect(
      page.getByText("The file could not be sent. Please try again."),
    ).toBeVisible();
    expect(uploads).toHaveLength(1);
    expect(await importsOf(userId)).toEqual([
      { file_key: expect.stringMatching(new RegExp(`^${userId}/`)), state: "InProgress" },
    ]);
  });
}

test("with no file chosen, the page asks for one and sends nothing", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const posts = watchPosts(page);
  await standInForS3(page, answerWith(204));

  await page.goto("/imports/new");
  await page.getByRole("button", { name: "Upload file" }).click();

  await expect(page.getByText("Choose a CSV file.")).toBeVisible();
  expect(posts).toEqual([]);
  expect(await importsOf(userId)).toEqual([]);
});

test("a file of 1,048,577 bytes is refused on the page, and nothing is sent", async ({
  context,
  page,
}) => {
  const userId = await signInAsNewUser(context);
  const posts = watchPosts(page);
  const uploads = await standInForS3(page, answerWith(204));

  await page.goto("/imports/new");
  await chooseFile(page, "too-large.csv", Buffer.alloc(1_048_577, "a"));
  await page.getByRole("button", { name: "Upload file" }).click();

  await expect(page.getByText("Choose a file of 1 MB or less.")).toBeVisible();
  expect(uploads).toEqual([]);
  expect(posts).toEqual([]);
  expect(await importsOf(userId)).toEqual([]);
});
