import { tmpdir } from "node:os";
import { join } from "node:path";
import { S3Client } from "@aws-sdk/client-s3";
import { SQSClient } from "@aws-sdk/client-sqs";
import { runImportWorker } from "../lib/import-worker";

const stop = new AbortController();

process.on("SIGTERM", () => stop.abort());

await runImportWorker({
  queue: new SQSClient(),
  storage: new S3Client(),
  queueUrl: process.env.IMPORTS_QUEUE_URL,
  heartbeatFile: join(tmpdir(), "import-worker-heartbeat"),
  stop: stop.signal,
});

process.exit(0);
