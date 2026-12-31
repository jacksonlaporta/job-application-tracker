import { randomUUID } from "node:crypto";
import type { S3Client } from "@aws-sdk/client-s3";
import { ImportState } from "../generated/prisma/enums";
import type { InvalidCsvRow } from "./csv-rows";
import { type ListedImport, toListedImport } from "./listed-import";
import prisma from "./prisma";
import { importsBucket, signUpload } from "./s3-upload";

const IMPORTS_LISTED = 20;

export const IMPORTS_UNAVAILABLE_MESSAGE =
  "Importing from a CSV file is not available here.";

export type StartedImport =
  | { ok: true; url: string; fields: Record<string, string> }
  | { ok: false; message: string };

export async function startImport(
  userId: number,
  client: S3Client,
): Promise<StartedImport> {
  const bucket = importsBucket();

  if (!bucket) {
    return { ok: false, message: IMPORTS_UNAVAILABLE_MESSAGE };
  }

  const fileKey = `${userId}/${randomUUID()}`;
  const { url, fields } = await signUpload(client, bucket, fileKey);

  await prisma.import.create({ data: { userId, fileKey } });

  return { ok: true, url, fields };
}

export async function listImports(userId: number): Promise<ListedImport[]> {
  const imports = await prisma.import.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: IMPORTS_LISTED,
    select: { id: true, state: true, rowCount: true, createdAt: true },
  });
  const now = new Date();

  return imports.map((stored) => toListedImport(stored, now));
}

export async function findRefusedImport(id: number, userId: number) {
  const refused = await prisma.import.findFirst({
    where: { id, userId, state: ImportState.Refused },
    select: { createdAt: true, fileProblems: true, invalidRows: true },
  });

  return (
    refused && {
      createdAt: refused.createdAt,
      fileProblems: (refused.fileProblems ?? []) as string[],
      invalidRows: (refused.invalidRows ?? []) as InvalidCsvRow[],
    }
  );
}
