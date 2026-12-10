import prisma from "./prisma";
import { Stage } from "../generated/prisma/enums";
import { NewApplication } from "./validation";

export async function listApplications(userId: number) {
  return prisma.application.findMany({
    orderBy: { createdAt: "desc" },
    where: { userId },
  });
}

export async function saveApplication(data: NewApplication, userId: number) {
  return prisma.application.create({ data: { ...data, userId } });
}

export async function setApplicationStage(
  id: number,
  stage: Stage,
  userId: number,
): Promise<boolean> {
  const result = await prisma.application.updateMany({
    where: { id, userId },
    data: { stage },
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
