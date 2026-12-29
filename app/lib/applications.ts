import prisma from "./prisma";
import type { ApplicationEdit, NewApplication } from "./validation";

export async function listApplications(userId: number) {
  return prisma.application.findMany({
    orderBy: [{ createdAt: "desc" }, { rowNumber: "asc" }],
    where: { userId },
  });
}

export async function findApplication(id: number, userId: number) {
  return prisma.application.findFirst({
    where: { id, userId },
    select: {
      id: true,
      title: true,
      company: true,
      url: true,
      stage: true,
      appliedOn: true,
      notes: true,
      updatedAt: true,
    },
  });
}

export async function saveApplication(data: NewApplication, userId: number) {
  return prisma.application.create({ data: { ...data, userId } });
}

export async function setApplicationDetails(
  id: number,
  data: ApplicationEdit,
  userId: number,
): Promise<boolean> {
  const { title, company, url, stage, appliedOn, notes } = data;
  const result = await prisma.application.updateMany({
    where: { id, userId },
    data: { title, company, url, stage, appliedOn, notes },
  });

  return result.count === 1;
}

export async function removeApplication(
  id: number,
  userId: number,
): Promise<boolean> {
  const result = await prisma.application.deleteMany({
    where: { id, userId },
  });

  return result.count === 1;
}
