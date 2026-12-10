import { removeApplication, setApplicationStage } from "./applications";
import prisma from "./prisma";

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

test("a user can change the stage of their own application", async () => {
  const user = await createUser("sub-owner");
  const application = await prisma.application.create({
    data: {
      title: "Software Engineer",
      company: "Comp1",
      stage: "Saved",
      userId: user.id,
    },
  });

  expect(await setApplicationStage(application.id, "Interview", user.id)).toBe(
    true,
  );
});

test("a user cannot change the stage of another user's application", async () => {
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

  const changed = await setApplicationStage(
    ownersApplication.id,
    "Interview",
    otherUser.id,
  );

  expect(changed).toBe(false);
  const stored = await prisma.application.findUniqueOrThrow({
    where: { id: ownersApplication.id },
  });
  expect(stored.stage).toBe("Saved");
});

test("another user's application gives the same result as a missing application", async () => {
  const user = await createUser("sub-owner");

  expect(await setApplicationStage(999999, "Interview", user.id)).toBe(false);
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
