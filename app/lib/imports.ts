import { randomUUID } from "node:crypto";
import type { S3Client } from "@aws-sdk/client-s3";
import prisma from "./prisma";
import { importsBucket, signUpload } from "./s3-upload";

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
