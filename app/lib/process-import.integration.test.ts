import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { removeApplication, setApplicationDetails } from "./applications";
import { readCsvRows } from "./csv-rows";
import prisma from "./prisma";
import { processImport } from "./process-import";

const NUL_CHARACTER =
  'The file has a character that cannot be saved (code 0), which usually means that it was not saved as UTF-8. Save it as UTF-8, such as "CSV UTF-8 (Comma delimited)" in Excel.';

const ALLOWED_COLUMNS =
  "The only columns are title, company, url, stage, applied_on and notes, written exactly like that.";

const VALID_FILE = csv(
  "title,company",
  "Software Engineer,Comp1",
  "Data Analyst,Comp2",
  "Designer,Comp3",
);

const VALID_FILE_ROWS = [
  [2, "Software Engineer"],
  [3, "Data Analyst"],
  [4, "Designer"],
];

const FILE_WITH_A_PROBLEM = csv("title;company", "Software Engineer;Comp1");

const FILE_WITH_AN_INVALID_ROW = csv(
  "title,company,stage",
  "Software Engineer,Comp1,Applied",
  "Data Analyst,,Offer",
  "Designer,Comp3,Saved",
);

const MISSING_FILE_REFUSAL = {
  fileProblems: ["The file is no longer available. Upload it again."],
};

const LATE_REFUSAL = {
  fileProblems: [
    "The import did not finish within 15 minutes, so no application was saved. Upload the file again.",
  ],
};

const JUST_IN_TIME_MS = (14 * 60 + 50) * 1000;

const LATE_MS = (15 * 60 + 10) * 1000;

beforeEach(async () => {
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function csv(...lines: string[]) {
  return new TextEncoder().encode(lines.join("\n"));
}

function createUser(identifier: string) {
  return prisma.user.create({
    data: { cognitoSub: identifier, email: `${identifier}@example.com` },
  });
}

function createImport(userId: number, keyUserId = userId) {
  return prisma.import.create({
    data: { userId, fileKey: `${keyUserId}/${randomUUID()}` },
  });
}

function setAge(id: number, ageMs: number) {
  return prisma.import.update({
    where: { id },
    data: { createdAt: new Date(Date.now() - ageMs) },
  });
}

function findImport(id: number) {
  return prisma.import.findUniqueOrThrow({
    where: { id },
    select: { state: true, rowCount: true, fileProblems: true, invalidRows: true },
  });
}

function applicationsOf(importId: number) {
  return prisma.application.findMany({ where: { importId }, orderBy: { rowNumber: "asc" } });
}

async function savedRows(importId: number) {
  const applications = await applicationsOf(importId);
  return applications.map(({ rowNumber, title }) => [rowNumber, title]);
}

async function everythingStored() {
  return {
    imports: await prisma.import.findMany({ orderBy: { id: "asc" } }),
    applications: await prisma.application.findMany({ orderBy: { id: "asc" } }),
  };
}

function refusalOf(file: Uint8Array) {
  const result = readCsvRows(file);

  if (result.ok) {
    throw new Error("readCsvRows accepted the file");
  }

  return "fileProblems" in result
    ? { fileProblems: result.fileProblems }
    : { invalidRows: result.invalidRows };
}

async function waitForBlockedQueries(count: number) {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const [{ blocked }] = await prisma.$queryRaw<[{ blocked: number }]>`
      SELECT count(*)::int AS blocked
      FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
    `;

    if (blocked === count) {
      return;
    }

    await wait(20);
  }

  throw new Error(`${count} queries never waited for a lock at the same time`);
}

function dropForcedFailures() {
  return prisma.$transaction([
    prisma.$executeRaw`ALTER TABLE applications DROP CONSTRAINT IF EXISTS forced_failure_check`,
    prisma.$executeRaw`ALTER TABLE imports DROP CONSTRAINT IF EXISTS forced_failure_check`,
  ]);
}

test("a valid file becomes one application for each row, with its fields and its row number, and finishes the import with their number", async () => {
  const user = await createUser("sub-owner");
  const { id, fileKey } = await createImport(user.id);
  const file = csv(
    "title,company,url,stage,applied_on,notes",
    'Software Engineer,Comp1,https://example.com/jobs/1,Applied,2026-12-19,"Spoke to the recruiter.\nAsked about testing."',
    ",,,,,",
    "Data Analyst,Comp2,,,,",
  );

  expect(await processImport(fileKey, file)).toBe("Finished");

  const applications = await applicationsOf(id);
  expect(applications).toHaveLength(2);
  expect(applications[0]).toMatchObject({
    rowNumber: 2,
    title: "Software Engineer",
    company: "Comp1",
    url: "https://example.com/jobs/1",
    stage: "Applied",
    appliedOn: new Date("2026-12-19"),
    notes: "Spoke to the recruiter.\nAsked about testing.",
  });
  expect(applications[1]).toMatchObject({
    rowNumber: 4,
    title: "Data Analyst",
    company: "Comp2",
    url: null,
    stage: "Saved",
    appliedOn: null,
    notes: null,
  });
  expect(await findImport(id)).toEqual({
    state: "Finished",
    rowCount: 2,
    fileProblems: null,
    invalidRows: null,
  });
});

test("the applications belong to the import's owner, even when the file key starts with another user's id", async () => {
  const owner = await createUser("sub-owner");
  const otherUser = await createUser("sub-other-user");
  const { fileKey } = await createImport(owner.id, otherUser.id);

  expect(await processImport(fileKey, VALID_FILE)).toBe("Finished");

  expect(await prisma.application.count({ where: { userId: owner.id } })).toBe(3);
  expect(await prisma.application.count({ where: { userId: otherUser.id } })).toBe(0);
});

test("the first and the last day that a date can have are saved, and PostgreSQL gives the same days back", async () => {
  const user = await createUser("sub-owner");
  const { id, fileKey } = await createImport(user.id);
  const file = csv(
    "title,company,applied_on",
    "Software Engineer,Comp1,0001-01-01",
    "Data Analyst,Comp2,9999-12-31",
  );

  expect(await processImport(fileKey, file)).toBe("Finished");

  expect(
    await prisma.$queryRaw`SELECT applied_on::text AS day FROM applications WHERE import_id = ${id} ORDER BY row_number`,
  ).toEqual([{ day: "0001-01-01" }, { day: "9999-12-31" }]);
  expect((await applicationsOf(id)).map(({ appliedOn }) => appliedOn)).toEqual([
    new Date("0001-01-01"),
    new Date("9999-12-31"),
  ]);
});

test.each([
  ["a problem", "fileProblems", FILE_WITH_A_PROBLEM],
  ["one invalid row among valid ones", "invalidRows", FILE_WITH_AN_INVALID_ROW],
])(
  "a file with %s refuses the import, with exactly what readCsvRows gives, and saves no application",
  async (_description, column, file) => {
    const user = await createUser("sub-owner");
    const { id, fileKey } = await createImport(user.id);
    const refusal = refusalOf(file);

    expect(await processImport(fileKey, file)).toBe("Refused");

    expect(Object.keys(refusal)).toEqual([column]);
    expect(await findImport(id)).toEqual({
      state: "Refused",
      rowCount: null,
      fileProblems: null,
      invalidRows: null,
      ...refusal,
    });
    expect(await prisma.application.count()).toBe(0);
  },
);

test("a file with several invalid rows refuses the import, and every invalid row is saved with all its reasons, in order", async () => {
  const user = await createUser("sub-owner");
  const { id, fileKey } = await createImport(user.id);
  const file = csv(
    "title,company,url,stage,applied_on,notes",
    "Software Engineer,Comp1,,,,",
    ",Comp2,ftp://example.com/jobs/1,,,",
    "Data Analyst,Comp3,,,,",
    "Designer,,,applied,19/12/2026,",
    "Tester,Comp5",
  );

  expect(await processImport(fileKey, file)).toBe("Refused");

  expect(await findImport(id)).toEqual({
    state: "Refused",
    rowCount: null,
    fileProblems: null,
    invalidRows: [
      {
        row: 3,
        reasons: [
          { column: "title", reason: "Enter the job title" },
          {
            column: "url",
            reason:
              "Enter a URL that starts with http:// or https://, such as https://example.com/jobs/123",
          },
        ],
      },
      {
        row: 5,
        reasons: [
          { column: "company", reason: "Enter the company's name" },
          {
            column: "stage",
            reason:
              "Use Saved, Applied, Interview or Closed, written exactly like that, or leave the cell empty for Saved",
          },
          {
            column: "applied_on",
            reason: "Write the date as YYYY-MM-DD, such as 2026-12-19, for a day that exists",
          },
        ],
      },
      {
        row: 6,
        reasons: [{ column: null, reason: "The row has 2 cells, and the header has 6" }],
      },
    ],
  });
  expect(await prisma.application.count()).toBe(0);
});

test("a file with nine problems refuses the import, and the nine reasons are saved, in order", async () => {
  const user = await createUser("sub-owner");
  const { id, fileKey } = await createImport(user.id);
  const file = csv("salary,,notes,notes,url,url,stage,stage,applied_on,applied_on");

  expect(await processImport(fileKey, file)).toBe("Refused");

  expect(await findImport(id)).toEqual({
    state: "Refused",
    rowCount: null,
    fileProblems: [
      `The header has a column named "salary". ${ALLOWED_COLUMNS}`,
      'The header has no "title" column, which every file needs.',
      'The header has no "company" column, which every file needs.',
      `The header has a column with no name. ${ALLOWED_COLUMNS}`,
      'The header has more than one "notes" column.',
      'The header has more than one "url" column.',
      'The header has more than one "stage" column.',
      'The header has more than one "applied_on" column.',
      "The file has no rows. Write the column names in row 1, and one application in each row below it.",
    ],
    invalidRows: null,
  });
  expect(await prisma.application.count()).toBe(0);
});

test("a column name with an emoji as its 50th character refuses the import, and the saved reason quotes the first 50 characters, the emoji whole", async () => {
  const user = await createUser("sub-owner");
  const { id, fileKey } = await createImport(user.id);
  const start = `${"a".repeat(49)}😀`;
  const file = csv(`title,company,${start} and more`, "Software Engineer,Comp1,x");

  expect(await processImport(fileKey, file)).toBe("Refused");

  expect(await findImport(id)).toEqual({
    state: "Refused",
    rowCount: null,
    fileProblems: [`The header has a column named "${start}…". ${ALLOWED_COLUMNS}`],
    invalidRows: null,
  });
  expect(await prisma.application.count()).toBe(0);
});

test("a missing file refuses the import, and asks for the file again", async () => {
  const user = await createUser("sub-owner");
  const { id, fileKey } = await createImport(user.id);

  expect(await processImport(fileKey, null)).toBe("Refused");

  expect(await findImport(id)).toEqual({
    state: "Refused",
    rowCount: null,
    fileProblems: ["The file is no longer available. Upload it again."],
    invalidRows: null,
  });
  expect(await prisma.application.count()).toBe(0);
});

test.each([
  ["a NUL in a cell", csv("title,company", "Software\0Engineer,Comp1")],
  [
    "UTF-16 text and no byte order mark",
    new Uint8Array(Buffer.from("title,company\nSoftware Engineer,Comp1\n", "utf16le")),
  ],
])(
  "a file with %s refuses the import, with the NUL reason as its only file problem",
  async (_description, file) => {
    const user = await createUser("sub-owner");
    const { id, fileKey } = await createImport(user.id);

    expect(await processImport(fileKey, file)).toBe("Refused");

    expect(await findImport(id)).toEqual({
      state: "Refused",
      rowCount: null,
      fileProblems: [NUL_CHARACTER],
      invalidRows: null,
    });
    expect(await prisma.application.count()).toBe(0);
  },
);

test.each<[string, Uint8Array | null]>([
  ["the same file", VALID_FILE],
  ["no file", null],
])(
  "processing a finished import again with %s changes nothing: an edit stays, and a deleted application does not come back",
  async (_description, file) => {
    const user = await createUser("sub-owner");
    const { id, fileKey } = await createImport(user.id);
    await processImport(fileKey, VALID_FILE);
    const [edited, deleted] = await applicationsOf(id);
    await setApplicationDetails(edited.id, { ...edited, title: "Principal Engineer" }, user.id);
    await removeApplication(deleted.id, user.id);
    const before = await everythingStored();

    expect(await processImport(fileKey, file)).toBe("AlreadyProcessed");

    expect(await everythingStored()).toEqual(before);
    expect(await savedRows(id)).toEqual([
      [2, "Principal Engineer"],
      [4, "Designer"],
    ]);
  },
);

test.each<[string, Uint8Array | null]>([
  ["the same file", FILE_WITH_AN_INVALID_ROW],
  ["a valid file", VALID_FILE],
  ["no file", null],
])(
  "processing a refused import again with %s changes nothing: it keeps its reasons, and no application is saved",
  async (_description, file) => {
    const user = await createUser("sub-owner");
    const { id, fileKey } = await createImport(user.id);
    await processImport(fileKey, FILE_WITH_AN_INVALID_ROW);
    const before = await everythingStored();

    expect(await processImport(fileKey, file)).toBe("AlreadyProcessed");

    expect(await everythingStored()).toEqual(before);
    expect(await findImport(id)).toMatchObject({
      state: "Refused",
      ...refusalOf(FILE_WITH_AN_INVALID_ROW),
    });
    expect(await prisma.application.count()).toBe(0);
  },
);

test.each<[string, Uint8Array | null]>([
  ["a valid file", VALID_FILE],
  ["a refused file", FILE_WITH_A_PROBLEM],
  ["no file", null],
])(
  "a key that no import has makes the function fail with %s: the error names the key, and nothing is saved",
  async (_description, file) => {
    const user = await createUser("sub-owner");
    await createImport(user.id);
    const missingKey = `${user.id}/${randomUUID()}`;
    const before = await everythingStored();

    await expect(processImport(missingKey, file)).rejects.toThrow(missingKey);

    expect(await everythingStored()).toEqual(before);
  },
);

test("two runs of the same file at the same time save each row once, and neither fails", async () => {
  const user = await createUser("sub-owner");
  const { id, fileKey } = await createImport(user.id);
  const outcomeOrError = () => processImport(fileKey, VALID_FILE).catch((error: unknown) => error);
  let runs: Promise<unknown[]> = Promise.resolve([]);

  await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT id FROM imports WHERE id = ${id} FOR UPDATE`;
    runs = Promise.all([outcomeOrError(), outcomeOrError()]);
    await waitForBlockedQueries(2);
  });

  expect((await runs).sort()).toEqual(["AlreadyProcessed", "Finished"]);
  expect(await savedRows(id)).toEqual(VALID_FILE_ROWS);
  expect(await findImport(id)).toMatchObject({ state: "Finished", rowCount: 3 });
});

describe("the deadline of 15 minutes", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("a valid file is saved while its import is 14 minutes 50 seconds old", async () => {
    const user = await createUser("sub-owner");
    const { id, fileKey } = await createImport(user.id);
    await setAge(id, JUST_IN_TIME_MS);

    expect(await processImport(fileKey, VALID_FILE)).toBe("Finished");

    expect(await savedRows(id)).toEqual(VALID_FILE_ROWS);
    expect(await findImport(id)).toMatchObject({ state: "Finished", rowCount: 3 });
  });

  test("at 15 minutes 10 seconds, a valid file refuses its import, with the reason for the deadline, and no application is saved", async () => {
    const user = await createUser("sub-owner");
    const { id, fileKey } = await createImport(user.id);
    await setAge(id, LATE_MS);

    expect(await processImport(fileKey, VALID_FILE)).toBe("Refused");

    expect(await findImport(id)).toEqual({
      state: "Refused",
      rowCount: null,
      invalidRows: null,
      ...LATE_REFUSAL,
    });
    expect(await prisma.application.count()).toBe(0);
  });

  test("the time that the reading of the file takes counts towards the deadline", async () => {
    const user = await createUser("sub-owner");
    const { id, fileKey } = await createImport(user.id);
    await setAge(id, JUST_IN_TIME_MS);
    const decode = TextDecoder.prototype.decode;
    jest
      .spyOn(TextDecoder.prototype, "decode")
      .mockImplementationOnce(function (this: TextDecoder, ...parts) {
        jest.spyOn(Date, "now").mockReturnValue(Date.now() + 20_000);
        return decode.apply(this, parts);
      });

    expect(await processImport(fileKey, VALID_FILE)).toBe("Refused");

    expect(await findImport(id)).toMatchObject(LATE_REFUSAL);
    expect(await prisma.application.count()).toBe(0);
  });

  test.each<[string, Uint8Array | null, object]>([
    ["a file with a problem", FILE_WITH_A_PROBLEM, refusalOf(FILE_WITH_A_PROBLEM)],
    ["a file with an invalid row", FILE_WITH_AN_INVALID_ROW, refusalOf(FILE_WITH_AN_INVALID_ROW)],
    ["a missing file", null, MISSING_FILE_REFUSAL],
  ])(
    "at 15 minutes 10 seconds, %s refuses its import with its own reasons",
    async (_description, file, refusal) => {
      const user = await createUser("sub-owner");
      const { id, fileKey } = await createImport(user.id);
      await setAge(id, LATE_MS);

      expect(await processImport(fileKey, file)).toBe("Refused");

      expect(await findImport(id)).toEqual({
        state: "Refused",
        rowCount: null,
        fileProblems: null,
        invalidRows: null,
        ...refusal,
      });
      expect(await prisma.application.count()).toBe(0);
    },
  );

  describe.each([
    ["finished", VALID_FILE],
    ["refused", FILE_WITH_AN_INVALID_ROW],
  ])("a %s import that is 15 minutes 10 seconds old", (_state, firstFile) => {
    test.each<[string, Uint8Array | null]>([
      ["a valid file", VALID_FILE],
      ["a refused file", FILE_WITH_A_PROBLEM],
      ["no file", null],
    ])("does not change when it is processed again with %s", async (_description, file) => {
      const user = await createUser("sub-owner");
      const { id, fileKey } = await createImport(user.id);
      await processImport(fileKey, firstFile);
      await setAge(id, LATE_MS);
      const before = await everythingStored();

      expect(await processImport(fileKey, file)).toBe("AlreadyProcessed");

      expect(await everythingStored()).toEqual(before);
    });
  });
});

describe("a save that fails in the middle", () => {
  afterEach(dropForcedFailures);

  test.each([
    [
      "a row",
      () =>
        prisma.$executeRaw`ALTER TABLE applications ADD CONSTRAINT forced_failure_check CHECK (row_number <> 3)`,
    ],
    [
      "the state Finished",
      () =>
        prisma.$executeRaw`ALTER TABLE imports ADD CONSTRAINT forced_failure_check CHECK (state <> 'Finished')`,
    ],
  ])(
    "when the database refuses %s, nothing is saved and the import stays in progress, and the next run saves every row once",
    async (_description, forceFailure) => {
      const user = await createUser("sub-owner");
      const { id, fileKey } = await createImport(user.id);
      const before = await everythingStored();
      await forceFailure();

      await expect(processImport(fileKey, VALID_FILE)).rejects.toThrow("forced_failure_check");

      expect(await everythingStored()).toEqual(before);
      expect(await findImport(id)).toMatchObject({ state: "InProgress" });

      await dropForcedFailures();

      expect(await processImport(fileKey, VALID_FILE)).toBe("Finished");
      expect(await savedRows(id)).toEqual(VALID_FILE_ROWS);
    },
  );
});
