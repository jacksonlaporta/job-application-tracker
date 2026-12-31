import { spawn } from "node:child_process";
import { once } from "node:events";
import { access, copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test as base } from "@playwright/test";
import { startFakeAws } from "./fake-aws-server";

const BUNDLE = join(__dirname, "..", "build", "import-worker.mjs");

export type FakeAws = Awaited<ReturnType<typeof startFakeAws>>;

type LogEntry = { time: string; level: string; event: string };

export type WorkerProcess = Awaited<ReturnType<typeof startProcess>>;

async function startProcess(aws: FakeAws, databaseUrl: string | undefined) {
  const folder = await mkdtemp(join(tmpdir(), "import-worker-"));
  const bundle = join(folder, "import-worker.mjs");
  const output: string[] = [];
  const logs: LogEntry[] = [];

  await copyFile(BUNDLE, bundle);

  const worker = spawn(process.execPath, [bundle], {
    cwd: folder,
    env: {
      NODE_ENV: "production",
      TMPDIR: folder,
      DATABASE_URL: databaseUrl,
      IMPORTS_QUEUE_URL: aws.queueUrl,
      AWS_REGION: "eu-west-2",
      AWS_ENDPOINT_URL_S3: aws.address,
      AWS_CONTAINER_CREDENTIALS_FULL_URI: aws.credentialsUrl,
      AWS_CONFIG_FILE: "/dev/null",
      AWS_SHARED_CREDENTIALS_FILE: "/dev/null",
    },
  });

  const exit = once(worker, "exit") as Promise<[code: number | null, signal: string | null]>;

  for (const input of [worker.stdout, worker.stderr]) {
    createInterface({ input }).on("line", (line) => {
      output.push(line);

      if (line.startsWith("{")) {
        logs.push(JSON.parse(line));
      }
    });
  }

  return {
    output,
    logs,
    exit,
    isRunning: () => worker.exitCode === null && worker.signalCode === null,
    askToStop: () => worker.kill("SIGTERM"),
    givesASignOfLife: () =>
      access(join(folder, "import-worker-heartbeat")).then(
        () => true,
        () => false,
      ),
    async remove() {
      worker.kill("SIGKILL");
      await exit;
      await rm(folder, { recursive: true });
    },
  };
}

export const test = base.extend<{
  aws: FakeAws;
  startWorker: (databaseUrl?: string) => Promise<WorkerProcess>;
}>({
  aws: async ({}, provide) => {
    const aws = await startFakeAws();
    await provide(aws);
    await aws.close();
  },

  startWorker: async ({ aws }, provide, testInfo) => {
    const workers: WorkerProcess[] = [];

    await provide(async (databaseUrl = process.env.TEST_DATABASE_URL) => {
      const worker = await startProcess(aws, databaseUrl);
      workers.push(worker);
      return worker;
    });

    for (const worker of workers) {
      await worker.remove();

      if (testInfo.errors.length > 0) {
        await testInfo.attach("The worker's output", { body: worker.output.join("\n") });
      }
    }
  },
});
