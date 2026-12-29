import { randomUUID } from "node:crypto";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { S3Client } from "@aws-sdk/client-s3";
import { SQSClient } from "@aws-sdk/client-sqs";
import {
  type QueueAnswer,
  s3Event,
  startFakeAws,
  type StoredFile,
} from "../../e2e/fake-aws-server";
import { runImportWorker } from "./import-worker";
import { logger } from "./logger";
import prisma from "./prisma";

const BUCKET = "imports-bucket";

const TEST_MESSAGE = JSON.stringify({ Service: "Amazon S3", Event: "s3:TestEvent" });

const VALID_FILE = csv("title,company", "Software Engineer,Comp1", "Data Analyst,Comp2");

const VALID_FILE_ROWS = [
  [2, "Software Engineer"],
  [3, "Data Analyst"],
];

const FILE_WITH_AN_INVALID_ROW = csv("title,company", "Software Engineer,Comp1", "Data Analyst,");

const FILE_THE_DATABASE_REFUSES = csv("title,company", "Refused by the database,Comp1");

let aws: Awaited<ReturnType<typeof startFakeAws>>;
let folder: string;
let heartbeatFile: string;
let stop: AbortController;
let run: Promise<void>;
let userId: number;

beforeEach(async () => {
  await prisma.user.deleteMany();
  const user = await prisma.user.create({
    data: { cognitoSub: "sub-owner", email: "sub-owner@example.com" },
  });
  userId = user.id;
  aws = await startFakeAws();
  folder = await mkdtemp(join(tmpdir(), "import-worker-"));
  heartbeatFile = join(folder, "import-worker-heartbeat");
  jest.spyOn(logger, "info").mockImplementation(() => {});
  jest.spyOn(logger, "error").mockImplementation(() => {});
});

afterEach(async () => {
  stop.abort();
  await aws.close();
  await run;
  await rm(folder, { recursive: true });
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function csv(...lines: string[]) {
  return new TextEncoder().encode(lines.join("\n"));
}

async function createImport(file?: StoredFile) {
  const { id, fileKey } = await prisma.import.create({
    data: { userId, fileKey: `${userId}/${randomUUID()}` },
  });

  if (file) {
    aws.files.set(`${BUCKET}/${fileKey}`, file);
  }

  return { id, fileKey, read: `read ${BUCKET}/${fileKey}`, message: announce(fileKey) };
}

function announce(...fileKeys: string[]) {
  return s3Event(...fileKeys.map((key) => ({ bucket: BUCKET, key })));
}

function startWorker(queueUrl = aws.queueUrl) {
  const connection = {
    region: "eu-west-2",
    endpoint: aws.address,
    credentials: { accessKeyId: "fake-access-key-id", secretAccessKey: "fake-secret-access-key" },
    maxAttempts: 1,
  };

  stop = new AbortController();
  run = runImportWorker({
    queue: new SQSClient(connection),
    storage: new S3Client(connection),
    queueUrl,
    heartbeatFile,
    stop: stop.signal,
    retryWaitMs: 10,
  });
}

async function workThrough(...answers: QueueAnswer[]) {
  aws.queue(...answers);
  startWorker();
  await aws.idle();
  stop.abort();
  await run;
}

function findImport(id: number) {
  return prisma.import.findUniqueOrThrow({
    where: { id },
    select: { state: true, rowCount: true, fileProblems: true, invalidRows: true },
  });
}

async function statesOfImports() {
  const imports = await prisma.import.findMany({ orderBy: { id: "asc" } });
  return imports.map(({ state }) => state);
}

async function savedRows(importId: number) {
  const applications = await prisma.application.findMany({
    where: { importId },
    orderBy: { rowNumber: "asc" },
  });
  return applications.map(({ rowNumber, title }) => [rowNumber, title]);
}

function requestsFor(action: "receive" | "read" | "delete") {
  return aws.requests.filter((request) => request.startsWith(action));
}

function loggedErrors() {
  return jest.mocked(logger.error).mock.calls.map(([event]) => event);
}

function loggedOutcomes() {
  return jest.mocked(logger.info).mock.calls;
}

async function givesASignOfLife() {
  return access(heartbeatFile).then(
    () => true,
    () => false,
  );
}

function watchSignsOfLife() {
  const signs: [string, boolean][] = [];

  aws.beforeAnswer = async (request) => {
    signs.push([request, await givesASignOfLife()]);
    await rm(heartbeatFile, { force: true });
  };

  return signs;
}

test("a valid file becomes one application for each row, and its message is deleted only when the import is finished", async () => {
  const { id, fileKey, read, message } = await createImport(VALID_FILE);
  const statesAtTheDelete: string[] = [];
  aws.beforeAnswer = async (request) => {
    if (request.startsWith("delete")) {
      statesAtTheDelete.push(...(await statesOfImports()));
    }
  };

  await workThrough({ message });

  expect(await savedRows(id)).toEqual(VALID_FILE_ROWS);
  expect(await findImport(id)).toMatchObject({ state: "Finished", rowCount: 2 });
  expect(statesAtTheDelete).toEqual(["Finished"]);
  expect([...requestsFor("read"), ...requestsFor("delete")]).toEqual([read, "delete delivery 1"]);
  expect(loggedOutcomes()).toEqual([["import.processed", { fileKey, outcome: "Finished" }]]);
});

test("a file with an invalid row refuses the import, and its message is deleted", async () => {
  const { id, fileKey, message } = await createImport(FILE_WITH_AN_INVALID_ROW);

  await workThrough({ message });

  expect(await findImport(id)).toMatchObject({
    state: "Refused",
    invalidRows: [{ row: 3, reasons: [{ column: "company", reason: "Enter the company's name" }] }],
  });
  expect(await savedRows(id)).toEqual([]);
  expect(requestsFor("delete")).toEqual(["delete delivery 1"]);
  expect(loggedOutcomes()).toEqual([["import.processed", { fileKey, outcome: "Refused" }]]);
});

test("a file that S3 no longer has refuses the import, asks for the file again, and its message is deleted", async () => {
  const { id, message } = await createImport();

  await workThrough({ message });

  expect(await findImport(id)).toMatchObject({
    state: "Refused",
    fileProblems: ["The file is no longer available. Upload it again."],
  });
  expect(requestsFor("delete")).toEqual(["delete delivery 1"]);
});

describe("a message that fails stays in the queue, and the next one is processed", () => {
  afterEach(async () => {
    await prisma.$executeRaw`ALTER TABLE applications DROP CONSTRAINT IF EXISTS forced_failure_check`;
  });

  test.each([
    [
      "S3 refuses to give the file",
      async () => (await createImport("refused")).message,
      "import.failed",
      ["InProgress", "Finished"],
    ],
    [
      "no import has the key",
      async () => {
        const fileKey = `${userId}/${randomUUID()}`;
        aws.files.set(`${BUCKET}/${fileKey}`, VALID_FILE);
        return announce(fileKey);
      },
      "import.failed",
      ["Finished"],
    ],
    [
      "the database refuses the save",
      async () => {
        await prisma.$executeRaw`ALTER TABLE applications ADD CONSTRAINT forced_failure_check CHECK (title <> 'Refused by the database')`;
        return (await createImport(FILE_THE_DATABASE_REFUSES)).message;
      },
      "import.failed",
      ["InProgress", "Finished"],
    ],
    ["the message cannot be read", async () => "not json", "import.message.failed", ["Finished"]],
  ])("when %s", async (_description, prepareFailure, event, states) => {
    const failing = await prepareFailure();
    const next = await createImport(VALID_FILE);

    await workThrough({ message: failing }, { message: next.message });

    expect(requestsFor("delete")).toEqual(["delete delivery 2"]);
    expect(await statesOfImports()).toEqual(states);
    expect(await savedRows(next.id)).toEqual(VALID_FILE_ROWS);
    expect(await prisma.application.count()).toBe(2);
    expect(loggedErrors()).toEqual([event]);
  });
});

test("the same message delivered twice saves each row once, and is deleted both times", async () => {
  const { id, fileKey, message } = await createImport(VALID_FILE);

  await workThrough({ message }, { message });

  expect(await savedRows(id)).toEqual(VALID_FILE_ROWS);
  expect(await findImport(id)).toMatchObject({ state: "Finished", rowCount: 2 });
  expect(requestsFor("delete")).toEqual(["delete delivery 1", "delete delivery 2"]);
  expect(loggedOutcomes()).toEqual([
    ["import.processed", { fileKey, outcome: "Finished" }],
    ["import.processed", { fileKey, outcome: "AlreadyProcessed" }],
  ]);
});

test("when the queue refuses to delete a message, the worker logs the error and goes on, and the next delivery saves nothing and is deleted", async () => {
  const { id, message } = await createImport(VALID_FILE);
  aws.refusedDeletes.add("delivery 1");

  await workThrough({ message }, { message });

  expect(requestsFor("delete")).toEqual(["delete delivery 1", "delete delivery 2"]);
  expect(await savedRows(id)).toEqual(VALID_FILE_ROWS);
  expect(loggedErrors()).toEqual(["import.message.delete.failed"]);
});

test("S3's test message is deleted, and S3 receives no request", async () => {
  await workThrough({ message: TEST_MESSAGE });

  expect(requestsFor("delete")).toEqual(["delete delivery 1"]);
  expect(requestsFor("read")).toEqual([]);
  expect(loggedErrors()).toEqual([]);
});

test("a message with two files is deleted only after both have ended", async () => {
  const first = await createImport(VALID_FILE);
  const second = await createImport(FILE_WITH_AN_INVALID_ROW);
  const statesAtTheDelete: string[] = [];
  aws.beforeAnswer = async (request) => {
    if (request.startsWith("delete")) {
      statesAtTheDelete.push(...(await statesOfImports()));
    }
  };

  await workThrough({ message: announce(first.fileKey, second.fileKey) });

  expect(requestsFor("read")).toEqual([first.read, second.read]);
  expect(requestsFor("delete")).toEqual(["delete delivery 1"]);
  expect(statesAtTheDelete).toEqual(["Finished", "Refused"]);
});

test("when the first of two files fails, the second is still processed, and the message is not deleted", async () => {
  const first = await createImport("refused");
  const second = await createImport(VALID_FILE);

  await workThrough({ message: announce(first.fileKey, second.fileKey) });

  expect(await savedRows(second.id)).toEqual(VALID_FILE_ROWS);
  expect(await statesOfImports()).toEqual(["InProgress", "Finished"]);
  expect(requestsFor("delete")).toEqual([]);
});

test("every request asks for one message: the first does not wait, and the others wait up to 20 seconds", async () => {
  const { message } = await createImport(VALID_FILE);

  await workThrough("no message", { message }, "no message");

  expect(requestsFor("receive")).toEqual([
    "receive 1, wait 0 s",
    "receive 1, wait 20 s",
    "receive 1, wait 20 s",
    "receive 1, wait 20 s",
  ]);
});

test("while the queue refuses the requests of the start, the worker logs the error, tries again and gives no sign of life", async () => {
  const { id, message } = await createImport(VALID_FILE);
  const signs = watchSignsOfLife();

  await workThrough("refused", "refused", "no message", { message });

  expect(signs.slice(0, 4)).toEqual([
    ["receive 1, wait 0 s", false],
    ["receive 1, wait 0 s", false],
    ["receive 1, wait 0 s", false],
    ["receive 1, wait 20 s", true],
  ]);
  expect(loggedErrors()).toEqual(["import.worker.start.failed", "import.worker.start.failed"]);
  expect(await savedRows(id)).toEqual(VALID_FILE_ROWS);
});

test("with no address for the queue, the worker stays running, names the missing variable and gives no sign of life", async () => {
  startWorker("");
  await wait(200);

  expect(loggedErrors().length).toBeGreaterThan(1);
  expect(jest.mocked(logger.error).mock.calls[0]).toEqual([
    "import.worker.start.failed",
    { error: new Error("IMPORTS_QUEUE_URL is not set.") },
  ]);
  expect(await givesASignOfLife()).toBe(false);
  expect(aws.requests).toEqual([]);
});

test("the sign of life is written again at each turn, with an empty queue and after an error of the queue", async () => {
  const signs = watchSignsOfLife();

  await workThrough("no message", "no message", "refused", "refused");

  expect(signs).toEqual([
    ["receive 1, wait 0 s", false],
    ["receive 1, wait 20 s", true],
    ["receive 1, wait 20 s", true],
    ["receive 1, wait 20 s", true],
    ["receive 1, wait 20 s", true],
  ]);
  expect(loggedErrors()).toEqual(["import.worker.turn.failed", "import.worker.turn.failed"]);
});

test.each<[string, StoredFile]>([
  ["ended", VALID_FILE],
  ["failed", "refused"],
])("the sign of life is written again after a file that has %s", async (_description, file) => {
  const first = await createImport(file);
  const second = await createImport(VALID_FILE);
  const signs = watchSignsOfLife();

  await workThrough({ message: announce(first.fileKey, second.fileKey) });

  expect(signs.slice(0, 3)).toEqual([
    ["receive 1, wait 0 s", false],
    [first.read, true],
    [second.read, true],
  ]);
});

test("the sign of life is written after the last file, before its message is deleted", async () => {
  const { read, message } = await createImport(VALID_FILE);
  const signs = watchSignsOfLife();

  await workThrough({ message });

  expect(signs).toEqual([
    ["receive 1, wait 0 s", false],
    [read, true],
    ["delete delivery 1", true],
    ["receive 1, wait 20 s", true],
  ]);
});

test("while S3 does not answer, the sign of life is not written again", async () => {
  const { id, message } = await createImport(VALID_FILE);
  const reading = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<void>();
  aws.beforeAnswer = async (request) => {
    if (request.startsWith("read")) {
      await rm(heartbeatFile);
      reading.resolve();
      await answer.promise;
    }
  };

  aws.queue("no message", { message });
  startWorker();
  await reading.promise;
  await wait(200);

  expect(await givesASignOfLife()).toBe(false);

  answer.resolve();
  await aws.idle();

  expect(await givesASignOfLife()).toBe(true);
  expect(await savedRows(id)).toEqual(VALID_FILE_ROWS);
});
