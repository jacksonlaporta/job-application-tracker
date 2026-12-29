import { randomUUID } from "node:crypto";
import {
  findApplication,
  listApplications,
  removeApplication,
  saveApplication,
  setApplicationDetails,
} from "./applications";
import prisma from "./prisma";
import { processImport } from "./process-import";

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

async function importRows(userId: number, ...rows: string[]) {
  const { fileKey } = await prisma.import.create({
    data: { userId, fileKey: `${userId}/${randomUUID()}` },
  });

  await processImport(fileKey, new TextEncoder().encode(["title,company", ...rows].join("\n")));
}

async function listedTitles(userId: number) {
  const applications = await listApplications(userId);
  return applications.map(({ title }) => title);
}

test("a new application keeps its date and its notes", async () => {
  const user = await createUser("sub-owner");

  const { id } = await saveApplication(
    {
      title: "Software Engineer",
      company: "Comp1",
      url: null,
      appliedOn: new Date("2026-12-19"),
      notes: "Spoke to the recruiter.\nAsked about testing.",
    },
    user.id,
  );

  expect(
    await prisma.application.findUniqueOrThrow({ where: { id } }),
  ).toMatchObject({
    appliedOn: new Date("2026-12-19"),
    notes: "Spoke to the recruiter.\nAsked about testing.",
    stage: "Saved",
  });
  expect(
    await prisma.$queryRaw`SELECT applied_on::text AS day FROM applications WHERE id = ${id}`,
  ).toEqual([{ day: "2026-12-19" }]);
});

test("a new application can have neither a date nor notes", async () => {
  const user = await createUser("sub-owner");

  const { id } = await saveApplication(
    {
      title: "Software Engineer",
      company: "Comp1",
      url: null,
      appliedOn: null,
      notes: null,
    },
    user.id,
  );

  expect(
    await prisma.application.findUniqueOrThrow({ where: { id } }),
  ).toMatchObject({ appliedOn: null, notes: null });
});

test.each([
  ["empty notes", "", "application_notes_check"],
  ["notes made only of white space", " \n\t ", "application_notes_check"],
  ["5,001 characters", "a".repeat(5001), "application_notes_length_check"],
])("the database refuses %s", async (_description, notes, constraint) => {
  const user = await createUser("sub-owner");

  await expect(
    prisma.application.create({
      data: { title: "Designer", company: "Comp4", notes, userId: user.id },
    }),
  ).rejects.toThrow(constraint);
});

test("the database accepts notes of 5,000 characters", async () => {
  const user = await createUser("sub-owner");
  const notes = "a".repeat(5000);

  const application = await prisma.application.create({
    data: { title: "Designer", company: "Comp4", notes, userId: user.id },
  });

  expect(application.notes).toBe(notes);
});

test("the list shows the applications of one import in the order of the file, also after the first of them is edited", async () => {
  const user = await createUser("sub-owner");
  await importRows(user.id, "First,Comp1", "Second,Comp2", "Third,Comp3");

  expect(await listedTitles(user.id)).toEqual(["First", "Second", "Third"]);

  const [first] = await listApplications(user.id);
  await setApplicationDetails(first.id, { ...first, title: "First, edited" }, user.id);

  expect(await listedTitles(user.id)).toEqual(["First, edited", "Second", "Third"]);
});

test("in the list, an application added after an import stays above its applications, and one added before it stays below", async () => {
  const user = await createUser("sub-owner");
  await importRows(user.id, "First,Comp1", "Second,Comp2");
  const [{ createdAt }] = await listApplications(user.id);
  const secondsLater = (seconds: number) => new Date(createdAt.getTime() + seconds * 1000);

  await prisma.application.createMany({
    data: [
      { title: "Before", company: "Comp3", userId: user.id, createdAt: secondsLater(-1) },
      { title: "After", company: "Comp4", userId: user.id, createdAt: secondsLater(1) },
    ],
  });

  expect(await listedTitles(user.id)).toEqual(["After", "First", "Second", "Before"]);
});

test("a user can delete their own application", async () => {
  const user = await createUser("sub-owner");
  const application = await prisma.application.create({
    data: {
      title: "Data Analyst",
      company: "Comp3",
      stage: "Applied",
      userId: user.id,
    },
  });

  expect(await removeApplication(application.id, user.id)).toBe(true);
  expect(
    await prisma.application.findUnique({ where: { id: application.id } }),
  ).toBeNull();
});

test("deleting one application leaves the user's other applications", async () => {
  const user = await createUser("sub-owner");
  const deleted = await prisma.application.create({
    data: { title: "Designer", company: "Comp4", userId: user.id },
  });
  const kept = await prisma.application.create({
    data: { title: "Developer", company: "Comp5", userId: user.id },
  });

  await removeApplication(deleted.id, user.id);

  const remaining = await prisma.application.findMany({
    where: { userId: user.id },
  });
  expect(remaining.map((application) => application.id)).toEqual([kept.id]);
});

test("a user cannot delete another user's application", async () => {
  const otherUser = await createUser("sub-other-user");
  const owner = await createUser("sub-owner");
  const ownersApplication = await prisma.application.create({
    data: {
      title: "Product Manager",
      company: "Comp2",
      stage: "Saved",
      userId: owner.id,
    },
  });

  expect(await removeApplication(ownersApplication.id, otherUser.id)).toBe(
    false,
  );
  expect(
    await prisma.application.findUnique({
      where: { id: ownersApplication.id },
    }),
  ).not.toBeNull();
});

test("deleting a missing application gives the same result as another user's", async () => {
  const user = await createUser("sub-owner");

  expect(await removeApplication(999999, user.id)).toBe(false);
});

test("a user can read the details of their own application", async () => {
  const user = await createUser("sub-owner");
  const application = await prisma.application.create({
    data: {
      title: "Software Engineer",
      company: "Comp1",
      url: "https://example.com/jobs/1",
      stage: "Applied",
      appliedOn: new Date("2026-12-19"),
      notes: "Spoke to the recruiter.",
      userId: user.id,
    },
  });

  expect(await findApplication(application.id, user.id)).toEqual({
    id: application.id,
    title: "Software Engineer",
    company: "Comp1",
    url: "https://example.com/jobs/1",
    stage: "Applied",
    appliedOn: new Date("2026-12-19"),
    notes: "Spoke to the recruiter.",
    updatedAt: application.updatedAt,
  });
});

test("another user's application reads the same as a missing application", async () => {
  const otherUser = await createUser("sub-other-user");
  const owner = await createUser("sub-owner");
  const ownersApplication = await prisma.application.create({
    data: { title: "Product Manager", company: "Comp2", userId: owner.id },
  });

  expect(await findApplication(ownersApplication.id, otherUser.id)).toBeNull();
  expect(await findApplication(999999, otherUser.id)).toBeNull();
});

test("a user can edit their own application, its stage included", async () => {
  const user = await createUser("sub-owner");
  const application = await prisma.application.create({
    data: {
      title: "Sofware Enginer",
      company: "Comp1",
      url: "https://example.com/jobs/1",
      stage: "Applied",
      userId: user.id,
    },
  });

  const edited = await setApplicationDetails(
    application.id,
    {
      title: "Software Engineer",
      company: "Comp One",
      url: null,
      stage: "Interview",
      appliedOn: new Date("2026-12-19"),
      notes: "Spoke to the recruiter.",
    },
    user.id,
  );

  expect(edited).toBe(true);
  expect(
    await prisma.application.findUniqueOrThrow({
      where: { id: application.id },
    }),
  ).toMatchObject({
    title: "Software Engineer",
    company: "Comp One",
    url: null,
    stage: "Interview",
    appliedOn: new Date("2026-12-19"),
    notes: "Spoke to the recruiter.",
    userId: user.id,
  });
});

test("a user can remove the date and the notes of their own application", async () => {
  const user = await createUser("sub-owner");
  const application = await prisma.application.create({
    data: {
      title: "Software Engineer",
      company: "Comp1",
      stage: "Applied",
      appliedOn: new Date("2026-12-19"),
      notes: "Spoke to the recruiter.",
      userId: user.id,
    },
  });

  const edited = await setApplicationDetails(
    application.id,
    {
      title: "Software Engineer",
      company: "Comp1",
      url: null,
      stage: "Applied",
      appliedOn: null,
      notes: null,
    },
    user.id,
  );

  expect(edited).toBe(true);
  expect(
    await prisma.application.findUniqueOrThrow({
      where: { id: application.id },
    }),
  ).toMatchObject({ appliedOn: null, notes: null });
});

test("a user cannot edit another user's application, its stage included", async () => {
  const otherUser = await createUser("sub-other-user");
  const owner = await createUser("sub-owner");
  const ownersApplication = await prisma.application.create({
    data: { title: "Product Manager", company: "Comp2", userId: owner.id },
  });

  const edited = await setApplicationDetails(
    ownersApplication.id,
    {
      title: "Changed",
      company: "Changed",
      url: null,
      stage: "Interview",
      appliedOn: new Date("2026-12-19"),
      notes: "Changed",
    },
    otherUser.id,
  );

  expect(edited).toBe(false);
  expect(
    await prisma.application.findUniqueOrThrow({
      where: { id: ownersApplication.id },
    }),
  ).toEqual(ownersApplication);
});

test("editing a missing application gives the same result as another user's", async () => {
  const user = await createUser("sub-owner");

  expect(
    await setApplicationDetails(
      999999,
      {
        title: "Changed",
        company: "Changed",
        url: null,
        stage: "Interview",
        appliedOn: null,
        notes: null,
      },
      user.id,
    ),
  ).toBe(false);
});
