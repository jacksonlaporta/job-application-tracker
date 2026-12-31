import { randomUUID } from "node:crypto";
import { S3Client } from "@aws-sdk/client-s3";
import type { Prisma } from "../generated/prisma/client";
import { readCsvRows } from "./csv-rows";
import { findRefusedImport, listImports, startImport, type StartedImport } from "./imports";
import prisma from "./prisma";

type ImportDetails = Omit<Prisma.ImportUncheckedCreateInput, "userId" | "fileKey">;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

const signingClient = new S3Client({
  region: "eu-west-2",
  credentials: {
    accessKeyId: "integration-test-access-key-id",
    secretAccessKey: "integration-test-secret-access-key",
  },
});

const failingClient = new S3Client({
  region: "eu-west-2",
  credentials: () => Promise.reject(new Error("The credentials could not be loaded.")),
});

const FILE_PROBLEMS = ["The file has no rows."];

const INVALID_ROWS = [
  { row: 2, reasons: [{ column: "company", reason: "Enter the company's name" }] },
];

beforeEach(async () => {
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function createUser(identifier: string) {
  return prisma.user.create({
    data: { cognitoSub: identifier, email: `${identifier}@example.com` },
  });
}

function fileKey(userId: number) {
  return `imports/${userId}/${randomUUID()}.csv`;
}

function createImport(userId: number, details: ImportDetails = {}) {
  return prisma.import.create({
    data: { userId, fileKey: fileKey(userId), ...details },
  });
}

function saveRow(userId: number, importId: number | null, rowNumber: number | null) {
  return prisma.application.create({
    data: { title: "Software Engineer", company: "Comp1", userId, importId, rowNumber },
  });
}

function signedKeyOf(started: StartedImport) {
  if (!started.ok) {
    throw new Error(`startImport refused: ${started.message}`);
  }

  return started.fields.key;
}

function importsOf(userId: number) {
  return prisma.import.findMany({
    where: { userId },
    orderBy: { id: "asc" },
    select: { fileKey: true, state: true },
  });
}

function secondsAgo(seconds: number) {
  return new Date(Date.now() - seconds * 1000);
}

function refusalOf(file: string) {
  const result = readCsvRows(new TextEncoder().encode(file));

  if (result.ok) {
    throw new Error("readCsvRows accepted the file");
  }

  return "fileProblems" in result
    ? { fileProblems: result.fileProblems }
    : { invalidRows: result.invalidRows };
}

test("the database refuses the same row of the same import saved twice", async () => {
  const user = await createUser("sub-owner");
  const csvImport = await createImport(user.id);
  await saveRow(user.id, csvImport.id, 2);

  await expect(saveRow(user.id, csvImport.id, 2)).rejects.toThrow(
    "applications_import_id_row_number_key",
  );
  expect(
    await prisma.application.count({ where: { importId: csvImport.id, rowNumber: 2 } }),
  ).toBe(1);
});

test("the database accepts two rows of the same import", async () => {
  const user = await createUser("sub-owner");
  const csvImport = await createImport(user.id);

  await saveRow(user.id, csvImport.id, 2);
  await saveRow(user.id, csvImport.id, 3);

  expect(await prisma.application.count({ where: { importId: csvImport.id } })).toBe(2);
});

test("the database accepts the same row number in two imports", async () => {
  const user = await createUser("sub-owner");
  const first = await createImport(user.id);
  const second = await createImport(user.id);

  await saveRow(user.id, first.id, 2);
  await saveRow(user.id, second.id, 2);

  expect(await prisma.application.count({ where: { rowNumber: 2 } })).toBe(2);
});

test("the database accepts two applications with neither an import nor a row number", async () => {
  const user = await createUser("sub-owner");

  await saveRow(user.id, null, null);
  await saveRow(user.id, null, null);

  expect(await prisma.application.count({ where: { userId: user.id } })).toBe(2);
});

test.each([
  ["an import and no row number", true, null],
  ["a row number and no import", false, 2],
])(
  "the database refuses an application with %s",
  async (_description, withImport, rowNumber) => {
    const user = await createUser("sub-owner");
    const csvImport = await createImport(user.id);

    await expect(
      saveRow(user.id, withImport ? csvImport.id : null, rowNumber),
    ).rejects.toThrow("application_import_row_check");
  },
);

test("the database refuses a row of an import that another user owns", async () => {
  const owner = await createUser("sub-owner");
  const otherUser = await createUser("sub-other-user");
  const ownersImport = await createImport(owner.id);

  await expect(saveRow(otherUser.id, ownersImport.id, 2)).rejects.toThrow(
    "applications_import_id_user_id_fkey",
  );
  expect(await prisma.application.count()).toBe(0);
});

test("the database refuses to delete an import that has applications", async () => {
  const user = await createUser("sub-owner");
  const csvImport = await createImport(user.id);
  const application = await saveRow(user.id, csvImport.id, 2);

  await expect(prisma.import.delete({ where: { id: csvImport.id } })).rejects.toThrow(
    "applications_import_id_user_id_fkey",
  );
  expect(await prisma.import.findUnique({ where: { id: csvImport.id } })).not.toBeNull();
  expect(
    await prisma.application.findUnique({ where: { id: application.id } }),
  ).not.toBeNull();
});

test("deleting a user deletes their imports and the applications of those imports, and leaves another user's", async () => {
  const user = await createUser("sub-owner");
  const otherUser = await createUser("sub-other-user");
  const usersImport = await createImport(user.id);
  const otherImport = await createImport(otherUser.id);
  await saveRow(user.id, usersImport.id, 2);
  const otherApplication = await saveRow(otherUser.id, otherImport.id, 2);

  await prisma.user.delete({ where: { id: user.id } });

  expect(await prisma.import.findMany({ select: { id: true } })).toEqual([
    { id: otherImport.id },
  ]);
  expect(await prisma.application.findMany({ select: { id: true } })).toEqual([
    { id: otherApplication.id },
  ]);
});

test("a new import is in progress, with its owner and its file key, and no row count and no reason", async () => {
  const user = await createUser("sub-owner");
  const key = fileKey(user.id);

  const { id } = await prisma.import.create({ data: { userId: user.id, fileKey: key } });

  expect(await prisma.import.findUniqueOrThrow({ where: { id } })).toMatchObject({
    userId: user.id,
    fileKey: key,
    state: "InProgress",
    rowCount: null,
    fileProblems: null,
    invalidRows: null,
  });
});

test("a new import written in SQL is in progress too", async () => {
  const user = await createUser("sub-owner");
  const key = fileKey(user.id);

  await prisma.$executeRaw`INSERT INTO imports (user_id, file_key, updated_at) VALUES (${user.id}, ${key}, now())`;

  expect(
    await prisma.import.findUniqueOrThrow({ where: { fileKey: key }, select: { state: true } }),
  ).toEqual({ state: "InProgress" });
});

test.each([
  ["the same user", false],
  ["another user", true],
])(
  "the database refuses a second import with the same file key, from %s",
  async (_description, fromOtherUser) => {
    const owner = await createUser("sub-owner");
    const otherUser = await createUser("sub-other-user");
    const { fileKey: key } = await createImport(owner.id);

    await expect(
      prisma.import.create({
        data: { userId: (fromOtherUser ? otherUser : owner).id, fileKey: key },
      }),
    ).rejects.toThrow("imports_file_key_key");
  },
);

test.each<[string, ImportDetails]>([
  ["a finished import with a row count of 1", { state: "Finished", rowCount: 1 }],
  ["a finished import with a row count of 1,000", { state: "Finished", rowCount: 1000 }],
  ["a refused import with only file problems", { state: "Refused", fileProblems: FILE_PROBLEMS }],
  ["a refused import with only invalid rows", { state: "Refused", invalidRows: INVALID_ROWS }],
])("the state check accepts %s", async (_description, details) => {
  const user = await createUser("sub-owner");

  const { id } = await createImport(user.id, details);

  expect(await prisma.import.findUniqueOrThrow({ where: { id } })).toMatchObject(details);
});

test.each<[string, ImportDetails]>([
  ["an import in progress with a row count", { rowCount: 2 }],
  ["an import in progress with file problems", { fileProblems: FILE_PROBLEMS }],
  ["an import in progress with invalid rows", { invalidRows: INVALID_ROWS }],
  ["a finished import with no row count", { state: "Finished" }],
  ["a finished import with a row count of 0", { state: "Finished", rowCount: 0 }],
  [
    "a finished import with file problems",
    { state: "Finished", rowCount: 2, fileProblems: FILE_PROBLEMS },
  ],
  [
    "a finished import with invalid rows",
    { state: "Finished", rowCount: 2, invalidRows: INVALID_ROWS },
  ],
  ["a refused import with no reason", { state: "Refused" }],
  [
    "a refused import with both reasons",
    { state: "Refused", fileProblems: FILE_PROBLEMS, invalidRows: INVALID_ROWS },
  ],
  [
    "a refused import with a row count",
    { state: "Refused", rowCount: 2, fileProblems: FILE_PROBLEMS },
  ],
])("the state check refuses %s", async (_description, details) => {
  const user = await createUser("sub-owner");

  await expect(createImport(user.id, details)).rejects.toThrow("import_state_check");
});

test.each([
  ["its file problems", "fileProblems", "title;company\nBarista;Café\n"],
  [
    "its invalid rows",
    "invalidRows",
    "title,company,stage\nBarista,,Applied\nDeveloper,Acme,Offer\nTester\n",
  ],
])(
  "a refused import keeps %s exactly as readCsvRows gives them",
  async (_description, column, file) => {
    const user = await createUser("sub-owner");
    const refusal = refusalOf(file);

    const { id } = await createImport(user.id, { state: "Refused", ...refusal });

    expect(Object.keys(refusal)).toEqual([column]);
    expect(
      await prisma.import.findUniqueOrThrow({
        where: { id },
        select: { fileProblems: true, invalidRows: true },
      }),
    ).toEqual({ fileProblems: null, invalidRows: null, ...refusal });
  },
);

describe("listImports", () => {
  test("gives the user's 20 most recent imports, newest first, and none of another user", async () => {
    const user = await createUser("sub-owner");
    const otherUser = await createUser("sub-other-user");
    const ids: number[] = [];

    for (let minutes = 1; minutes <= 21; minutes += 1) {
      const { id } = await createImport(user.id, { createdAt: secondsAgo(minutes * 60) });
      ids.push(id);
    }

    await createImport(otherUser.id);

    expect((await listImports(user.id)).map(({ id }) => id)).toEqual(ids.slice(0, 20));
  });

  test("shows an import in progress as not finished once it is 16 minutes old, and does not store it", async () => {
    const user = await createUser("sub-owner");
    await createImport(user.id, { createdAt: secondsAgo(16 * 60 + 10) });
    await createImport(user.id, { createdAt: secondsAgo(16 * 60 - 10) });

    expect(await listImports(user.id)).toMatchObject([
      { state: "In progress" },
      { state: "Not finished" },
    ]);
    expect(await importsOf(user.id)).toMatchObject([
      { state: "InProgress" },
      { state: "InProgress" },
    ]);
  });

  test("gives no import to a user who has none, while another user has one", async () => {
    const user = await createUser("sub-owner");
    const otherUser = await createUser("sub-other-user");
    await createImport(otherUser.id);

    expect(await listImports(user.id)).toEqual([]);
  });
});

describe("findRefusedImport", () => {
  const createdAt = new Date("2026-12-31T14:05:00Z");

  test.each<[string, ImportDetails, object]>([
    ["the problems of its file", { fileProblems: FILE_PROBLEMS }, { invalidRows: [] }],
    ["its invalid rows", { invalidRows: INVALID_ROWS }, { fileProblems: [] }],
  ])("gives the user %s, for their own refused import", async (_description, reasons, empty) => {
    const user = await createUser("sub-owner");
    const { id } = await createImport(user.id, { state: "Refused", createdAt, ...reasons });

    expect(await findRefusedImport(id, user.id)).toEqual({ createdAt, ...reasons, ...empty });
  });

  test.each<[string, ImportDetails]>([
    ["in progress", {}],
    ["finished", { state: "Finished", rowCount: 1 }],
  ])("an import that is %s reads like a missing one", async (_description, details) => {
    const user = await createUser("sub-owner");
    const { id } = await createImport(user.id, details);

    expect(await findRefusedImport(id, user.id)).toBeNull();
  });

  test("another user's refused import reads like a missing one", async () => {
    const owner = await createUser("sub-owner");
    const otherUser = await createUser("sub-other-user");
    const { id } = await createImport(owner.id, { state: "Refused", fileProblems: FILE_PROBLEMS });

    expect(await findRefusedImport(id, otherUser.id)).toBeNull();
    expect(await findRefusedImport(id + 1, otherUser.id)).toBeNull();
  });
});

describe("startImport", () => {
  const originalBucket = process.env.IMPORTS_BUCKET;

  beforeEach(() => {
    process.env.IMPORTS_BUCKET = "integration-test-bucket";
  });

  afterEach(() => {
    if (originalBucket === undefined) {
      delete process.env.IMPORTS_BUCKET;
    } else {
      process.env.IMPORTS_BUCKET = originalBucket;
    }
  });

  test("signs a form for a key of the user's id, a slash and a UUID, and records the import in progress with that key", async () => {
    const user = await createUser("sub-owner");

    const started = await startImport(user.id, signingClient);
    const key = signedKeyOf(started);

    expect(started).toMatchObject({
      url: "https://integration-test-bucket.s3.eu-west-2.amazonaws.com/",
    });
    expect(key).toMatch(new RegExp(`^${user.id}/${UUID}$`));
    expect(await importsOf(user.id)).toEqual([{ fileKey: key, state: "InProgress" }]);
  });

  test("gives two imports of the same user different keys", async () => {
    const user = await createUser("sub-owner");

    const first = signedKeyOf(await startImport(user.id, signingClient));
    const second = signedKeyOf(await startImport(user.id, signingClient));

    expect(first).not.toBe(second);
    expect(await importsOf(user.id)).toEqual([
      { fileKey: first, state: "InProgress" },
      { fileKey: second, state: "InProgress" },
    ]);
  });

  test("records no import when the signing fails", async () => {
    const user = await createUser("sub-owner");

    await expect(startImport(user.id, failingClient)).rejects.toThrow(
      "The credentials could not be loaded.",
    );
    expect(await importsOf(user.id)).toEqual([]);
  });

  test.each([
    ["missing", undefined],
    ["empty", ""],
  ])(
    "answers that importing is not available, and records no import, when the bucket's name is %s",
    async (_description, bucket) => {
      const user = await createUser("sub-owner");

      if (bucket === undefined) {
        delete process.env.IMPORTS_BUCKET;
      } else {
        process.env.IMPORTS_BUCKET = bucket;
      }

      expect(await startImport(user.id, signingClient)).toEqual({
        ok: false,
        message: "Importing from a CSV file is not available here.",
      });
      expect(await importsOf(user.id)).toEqual([]);
    },
  );
});
