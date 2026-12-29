import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { GetObjectCommand, NoSuchKey, type S3Client } from "@aws-sdk/client-s3";
import {
  DeleteMessageCommand,
  type Message,
  ReceiveMessageCommand,
  type SQSClient,
} from "@aws-sdk/client-sqs";
import { type AnnouncedFile, readImportMessage } from "./import-message";
import { logger } from "./logger";
import prisma from "./prisma";
import { processImport } from "./process-import";

export type ImportWorkerSettings = {
  queue: SQSClient;
  storage: S3Client;
  queueUrl: string | undefined;
  heartbeatFile: string;
  stop: AbortSignal;
  messageWaitSeconds?: number;
  retryWaitMs?: number;
};

async function readFile(storage: S3Client, { bucket, key }: AnnouncedFile) {
  try {
    const { Body } = await storage.send(new GetObjectCommand({ Bucket: bucket, Key: key }));

    return await Body!.transformToByteArray();
  } catch (error) {
    if (error instanceof NoSuchKey) {
      return null;
    }

    throw error;
  }
}

export async function runImportWorker({
  queue,
  storage,
  queueUrl,
  heartbeatFile,
  stop,
  messageWaitSeconds = 20,
  retryWaitMs = 5_000,
}: ImportWorkerSettings): Promise<void> {
  const stopped = once(stop, "abort");

  async function giveSignOfLife() {
    await writeFile(heartbeatFile, new Date().toISOString());
  }

  async function receiveMessage(waitSeconds: number) {
    const { Messages } = await queue.send(
      new ReceiveMessageCommand({
        QueueUrl: queueUrl,
        MaxNumberOfMessages: 1,
        WaitTimeSeconds: waitSeconds,
      }),
      { abortSignal: stop },
    );

    return Messages?.[0];
  }

  async function deleteMessage({ MessageId: messageId, ReceiptHandle }: Message) {
    try {
      await queue.send(new DeleteMessageCommand({ QueueUrl: queueUrl, ReceiptHandle }));
    } catch (error) {
      logger.error("import.message.delete.failed", { messageId, error });
    }
  }

  async function processFile(file: AnnouncedFile): Promise<boolean> {
    const fileKey = file.key;

    try {
      const outcome = await processImport(fileKey, await readFile(storage, file));
      logger.info("import.processed", { fileKey, outcome });

      return true;
    } catch (error) {
      logger.error("import.failed", { fileKey, error });

      return false;
    } finally {
      await giveSignOfLife();
    }
  }

  function filesOf({ MessageId: messageId, Body = "" }: Message): AnnouncedFile[] | null {
    try {
      const announced = readImportMessage(Body);

      return announced.kind === "files" ? announced.files : [];
    } catch (error) {
      logger.error("import.message.failed", { messageId, error });

      return null;
    }
  }

  async function processMessage(message: Message) {
    const files = filesOf(message);

    if (!files) {
      return;
    }

    let allEnded = true;

    for (const file of files) {
      allEnded = (await processFile(file)) && allEnded;
    }

    if (allEnded) {
      await deleteMessage(message);
    }
  }

  async function start() {
    if (!queueUrl) {
      throw new Error("IMPORTS_QUEUE_URL is not set.");
    }

    await Promise.race([prisma.$queryRaw`SELECT 1`, stopped]);
    stop.throwIfAborted();

    const message = await receiveMessage(0);
    await giveSignOfLife();

    if (message) {
      await processMessage(message);
    }
  }

  async function takeTurn() {
    await giveSignOfLife();
    const message = await receiveMessage(messageWaitSeconds);

    if (message) {
      await processMessage(message);
    }
  }

  async function attempt(action: () => Promise<void>, failure: string): Promise<boolean> {
    try {
      await action();

      return true;
    } catch (error) {
      if (!stop.aborted) {
        logger.error(failure, { error });
        await wait(retryWaitMs, undefined, { signal: stop }).catch(() => {});
      }

      return false;
    }
  }

  let started = false;

  while (!started && !stop.aborted) {
    started = await attempt(start, "import.worker.start.failed");
  }

  while (!stop.aborted) {
    await attempt(takeTurn, "import.worker.turn.failed");
  }
}
