"use server";

import { S3Client } from "@aws-sdk/client-s3";
import { startImport, type StartedImport } from "./imports";
import { logger } from "./logger";
import { readSession } from "./session";

const client = new S3Client();

export async function beginUpload(): Promise<StartedImport> {
  try {
    const session = await readSession();

    if (!session) {
      return { ok: false, message: "Your session has ended. Please sign in again." };
    }

    return await startImport(session.id, client);
  } catch (error) {
    logger.error("import.start.failed", { error });
    return {
      ok: false,
      message: "The upload could not be started. Please try again.",
    };
  }
}
