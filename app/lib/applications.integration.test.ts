import { setApplicationStage } from "./applications";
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
  const otherUser = await createUser("sub-owner");
  const owner = await createUser("sub-other-user");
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
