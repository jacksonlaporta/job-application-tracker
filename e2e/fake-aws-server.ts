import { createHash } from "node:crypto";
import { EventEmitter, once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { json } from "node:stream/consumers";

export type QueueAnswer = { message: string } | "no message" | "refused";

export type StoredFile = Uint8Array | "refused";

type QueueRequest = {
  MaxNumberOfMessages: number;
  WaitTimeSeconds: number;
  ReceiptHandle: string;
};

export function s3Event(...files: { bucket: string; key: string }[]) {
  return JSON.stringify({
    Records: files.map(({ bucket, key }) => ({
      eventSource: "aws:s3",
      eventName: "ObjectCreated:Post",
      s3: {
        bucket: { name: bucket },
        object: { key: encodeURIComponent(key).replaceAll("%20", "+").replaceAll("%2F", "/") },
      },
    })),
  });
}

function sendJson(response: ServerResponse, status: number, body: object) {
  response.writeHead(status, { "content-type": "application/x-amz-json-1.0" });
  response.end(JSON.stringify(body));
}

function refuseAsQueue(response: ServerResponse) {
  sendJson(response, 400, {
    __type: "com.amazonaws.sqs#AccessDeniedException",
    message: "The fake queue refused the request.",
  });
}

function refuseAsStorage(response: ServerResponse, status: number, code: string) {
  response.writeHead(status, { "content-type": "application/xml" });
  response.end(
    `<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>The fake bucket refused the request.</Message></Error>`,
  );
}

export async function startFakeAws() {
  const requests: string[] = [];
  const files = new Map<string, StoredFile>();
  const refusedDeletes = new Set<string>();
  const answers: QueueAnswer[] = [];
  const events = new EventEmitter();
  let deliveries = 0;
  let isWaiting = false;

  const server = createServer((request, response) => {
    answer(request, response).catch(() => response.destroy());
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const aws = {
    address,
    queueUrl: `${address}/fake-account/imports`,
    credentialsUrl: `${address}/credentials`,
    requests,
    files,
    refusedDeletes,
    beforeAnswer: (async () => {}) as (request: string) => Promise<void>,

    queue(...next: QueueAnswer[]) {
      answers.push(...next);
      isWaiting = false;
      events.emit("queued");
    },

    async idle() {
      if (!isWaiting) {
        await once(events, "waiting");
      }
    },

    async close() {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    },
  };

  async function nextAnswer(response: ServerResponse) {
    const gone = new AbortController();
    response.once("close", () => gone.abort());

    while (answers.length === 0) {
      isWaiting = true;
      events.emit("waiting");
      await once(events, "queued", { signal: gone.signal });
    }

    return answers.shift();
  }

  async function record(request: string) {
    requests.push(request);
    await aws.beforeAnswer(request);
  }

  async function answerAsQueue(request: IncomingMessage, response: ServerResponse) {
    const body = (await json(request)) as QueueRequest;

    if (request.headers["x-amz-target"] === "AmazonSQS.DeleteMessage") {
      await record(`delete ${body.ReceiptHandle}`);
      return refusedDeletes.has(body.ReceiptHandle)
        ? refuseAsQueue(response)
        : sendJson(response, 200, {});
    }

    await record(`receive ${body.MaxNumberOfMessages}, wait ${body.WaitTimeSeconds} s`);
    const next = await nextAnswer(response);

    if (next === "refused") {
      return refuseAsQueue(response);
    }

    if (next === undefined || next === "no message") {
      return sendJson(response, 200, {});
    }

    deliveries += 1;
    sendJson(response, 200, {
      Messages: [
        {
          MessageId: `message ${deliveries}`,
          ReceiptHandle: `delivery ${deliveries}`,
          MD5OfBody: createHash("md5").update(next.message).digest("hex"),
          Body: next.message,
        },
      ],
    });
  }

  async function answerAsStorage(path: string, response: ServerResponse) {
    const name = decodeURIComponent(path.slice(1));
    await record(`read ${name}`);
    const file = files.get(name);

    if (file === undefined) {
      return refuseAsStorage(response, 404, "NoSuchKey");
    }

    if (file === "refused") {
      return refuseAsStorage(response, 403, "AccessDenied");
    }

    response.writeHead(200, { "content-length": file.length });
    response.end(file);
  }

  async function answerWithCredentials(response: ServerResponse) {
    await record("credentials");
    sendJson(response, 200, {
      AccessKeyId: "fake-access-key-id",
      SecretAccessKey: "fake-secret-access-key",
      Token: "fake-session-token",
      Expiration: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
  }

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const { pathname } = new URL(request.url ?? "/", address);

    if (request.method === "POST") {
      await answerAsQueue(request, response);
    } else if (pathname === "/credentials") {
      await answerWithCredentials(response);
    } else {
      await answerAsStorage(pathname, response);
    }
  }

  return aws;
}
