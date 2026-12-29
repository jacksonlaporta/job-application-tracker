import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import { expect } from "@playwright/test";
import { Client, type QueryResultRow } from "pg";
import { FAKE_AWS_ENVIRONMENT } from "./fake-aws";
import { s3Event } from "./fake-aws-server";
import { test, type WorkerProcess } from "./worker-process";

const BUCKET = FAKE_AWS_ENVIRONMENT.IMPORTS_BUCKET;

async function query<Row extends QueryResultRow>(text: string, values: string[]) {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });

  await client.connect();

  try {
    return (await client.query<Row>(text, values)).rows;
  } finally {
    await client.end();
  }
}

async function createImport() {
  const name = `e2e-${randomUUID()}`;
  const [created] = await query<{ file_key: string }>(
    `WITH owner AS (INSERT INTO users (cognito_sub, email) VALUES ($1, $2) RETURNING id)
     INSERT INTO imports (user_id, file_key, updated_at)
     SELECT id, id || '/' || $1, now() FROM owner
     RETURNING file_key`,
    [name, `${name}@example.com`],
  );

  return created.file_key;
}

function databaseAt(port: number) {
  return `postgresql://tracker:not-a-password@127.0.0.1:${port}/tracker`;
}

async function listen() {
  const server = createServer();

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  return { server, databaseUrl: databaseAt((server.address() as AddressInfo).port) };
}

async function databaseThatIsNotThere() {
  const { server, databaseUrl } = await listen();

  server.close();
  await once(server, "close");

  return databaseUrl;
}

async function expectToStopAtOnce(worker: WorkerProcess) {
  const askedAt = performance.now();

  worker.askToStop();

  expect(await worker.exit).toEqual([0, null]);
  expect(performance.now() - askedAt).toBeLessThan(2_000);
}

test("with nothing listening at the database's address, the worker stays running, logs the error every 5 seconds, gives no sign of life and sends no request to the queue", async ({
  aws,
  startWorker,
}) => {
  aws.queue("no message", "no message", "no message");
  const worker = await startWorker(await databaseThatIsNotThere());

  await expect.poll(() => worker.logs.length, { timeout: 20_000 }).toBe(2);

  const [first, second] = worker.logs;
  expect([first.event, second.event]).toEqual([
    "import.worker.start.failed",
    "import.worker.start.failed",
  ]);
  expect(Date.parse(second.time) - Date.parse(first.time)).toBeGreaterThan(4_900);
  expect(worker.isRunning()).toBe(true);
  expect(await worker.givesASignOfLife()).toBe(false);
  expect(aws.requests).toEqual([]);
});

test("on SIGTERM while it waits for a message, the worker exits with code 0", async ({
  aws,
  startWorker,
}) => {
  aws.queue("no message");
  const worker = await startWorker();
  await aws.idle();

  expect(aws.requests.at(-1)).toBe("receive 1, wait 20 s");
  await expectToStopAtOnce(worker);
});

test("on SIGTERM while it waits to try the database again, the worker exits with code 0", async ({
  startWorker,
}) => {
  const worker = await startWorker(await databaseThatIsNotThere());
  await expect.poll(() => worker.logs.length, { timeout: 10_000 }).toBe(1);

  await expectToStopAtOnce(worker);
});

test("on SIGTERM while the database accepts the connection and does not answer, the worker exits with code 0", async ({
  startWorker,
}) => {
  const { server, databaseUrl } = await listen();
  const connection = once(server, "connection");
  const worker = await startWorker(databaseUrl);
  await connection;

  await expectToStopAtOnce(worker);
  server.close();
});

test("on SIGTERM in the middle of a file, the worker ends the import, deletes the message, asks for no other and exits with code 0", async ({
  aws,
  startWorker,
}) => {
  const fileKey = await createImport();
  aws.files.set(
    `${BUCKET}/${fileKey}`,
    Buffer.from("title,company\nData analyst,Brackenfield Rail\n"),
  );
  const reading = new Promise<void>((resolve) => {
    aws.beforeAnswer = async (request) => {
      if (request.startsWith("read")) {
        resolve();
        await wait(500);
      }
    };
  });
  aws.queue({ message: s3Event({ bucket: BUCKET, key: fileKey }) });

  const worker = await startWorker();
  await reading;
  worker.askToStop();

  expect(await worker.exit).toEqual([0, null]);
  expect(aws.requests.filter((request) => request !== "credentials")).toEqual([
    "receive 1, wait 0 s",
    `read ${BUCKET}/${fileKey}`,
    "delete delivery 1",
  ]);
  expect(
    await query("SELECT state, row_count FROM imports WHERE file_key = $1", [fileKey]),
  ).toEqual([{ state: "Finished", row_count: 1 }]);
});
