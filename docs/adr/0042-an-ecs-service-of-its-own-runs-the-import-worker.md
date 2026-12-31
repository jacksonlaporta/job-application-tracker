# ADR 0042: An ECS service of its own runs the import worker, with the app's image

- Status: Accepted. Since 29 December 2026, the release workflow checks the worker, and since 31 December 2026, a worker that was stopped refuses the files that waited for more than 15 minutes: see the amendments at the end
- Date: 29 December 2026

## Context

A CSV file uploaded in the app reaches S3, and S3 sends a message about it to the import queue (ADR 0039, ADR 0040). `processImport` saves the rows of a file, or refuses it (ADR 0041). Nothing reads the queue yet, so every import stays in progress. This record is about the worker that reads it: where it runs, how it is built, how it takes the messages, and how a broken or a hung worker is noticed.

Earlier records set some of its conditions:

- The database is in subnets with no route to the internet (ADR 0015). The app's tasks run in public subnets (ADR 0019).
- A message that is not deleted within 1 minute comes back. Every receive counts as a delivery, and after 5 the message moves to the dead-letter queue (ADR 0039).
- Nothing cancels a save that hangs, so the worker's health check must notice it (ADR 0041).
- ADR 0001 says to revisit its decision when code has to run outside Next.js, and to move `app/lib` to a top-level `lib/`.

The worker has no load balancer, so Amazon ECS judges it by its tasks alone. A task counts as failed when "the task doesn't transition to a `RUNNING` state, or if it fails any of its defined health checks and is stopped" (Amazon ECS API Reference, `Deployment`). A process that exits after `RUNNING` is in neither case, so its deployment could stay open.

## Options for where the worker runs

### A. An ECS service of its own, which runs the app's image with another command

- For: it shares the code, the Prisma client, the network and the release with the app, and a release has one image to check.
- Against: a second task to keep running.

### B. A Lambda function started by the queue

- For: nothing runs while there is no file.
- Against: in the network of the database, it would reach S3 and Secrets Manager only through VPC endpoints or a NAT gateway: "Connecting a function to a public subnet doesn't give it internet access" (AWS Lambda Developer Guide). It would also need a second build and a second way to release.

### C. A loop inside the app's container

- Against: it ties the failures and the restarts of the two together.

### D. An ECS service with an image of its own

- Against: one more repository, build and push in each release.

## Options for where its code lives

### A. `app/lib` stays where it is, and the entry file goes in `app/worker/`

- For: the bundler reads the code where it is. A folder inside `app/` becomes a route only with a `page.tsx` or a `route.ts`, so nothing there is reachable by URL.
- Against: the worker's code stays in the routing folder.

### B. `app/lib` moves to a top-level `lib/`

- Against: some of its files depend on Next.js, so they do not fit a folder for code that runs outside it.

## Options for building it

### A. esbuild puts the worker and its packages in one file, as part of `npm run build`

- For: the `check` job and the image build both write the file, with no change to the workflow, and the image needs no `node_modules` for it.
- Against: one more development dependency, and one output format. Tried with Prisma ORM 7.10.1, a CommonJS file failed when the Prisma client loaded. An ES module stopped at the first `require` of a Node.js module, unless it began by making its own `require`.

### B. Rolldown

- Against: it was not tried with the Prisma client.

### C. No bundler

- Against: Node.js runs TypeScript only when each import names the file's extension, and this code does not. It would need another build step, and the image would need the production `node_modules`.

## Options for reading the queue

### A. The AWS SDK's own client, and a loop written here

- For: the rules that matter stay in this code and its tests: the message deleted last, the file finished on `SIGTERM`, and the sign of life at each turn.
- Against: the loop is more code to maintain.

### B. `sqs-consumer`

- For: it brings the loop ready, on top of the same client.
- Against: one more dependency, and those rules leave this code and its tests.

## Options for when the worker runs

### A. All the time

- For: it picks up a file within seconds, and each release starts it, so a broken worker can be seen then.
- Against: a task that runs even with nothing to do.

### B. Only when the queue has a message

- Against: "A delay of up to 15 minutes occurs in CloudWatch metrics when a queue is activated from an inactive state" (Amazon SQS Developer Guide). A broken worker would show only at the first upload after the release.

## Options for the health check

### A. A sign of life: a file that the loop writes again at each turn

- For: when a connection that hangs holds the loop, the file grows old. A busy worker is not taken for a hung one, as long as the limit is longer than its longest silence.
- Against: it does not see a missing permission to read S3, which shows only at the first file.

### B. A check that asks the database and the queue itself

- Against: it opens connections of its own, so it would not see that the worker's hangs. It would also restart the worker during a database outage, which fixes nothing (ADR 0017).

### C. An HTTP endpoint, like the app's `/health`

- Against: it would still answer while the loop is held.

## Options for a deployment of the worker that fails

### A. The circuit breaker with no rollback

- For: with rollback off, AWS says that a failed deployment fails the stack's update ([containers-roadmap #1205](https://github.com/aws/containers-roadmap/issues/1205)). CloudFormation then takes all of it back.
- Against: when a later release fails, CloudFormation starts a task of the previous version again, where ECS would go back to the one that still runs.

### B. The circuit breaker with rollback, like the app's

- Against: a first deployment has no earlier version to go back to, and "the deployment is stalled" (Amazon ECS Developer Guide).

## Options for the logs

### A. The app's log group, `/tracker/app`, with a stream prefix of its own

- For: the group is already there when the worker is first deployed, and it stays when that deployment fails.
- Against: the lines of the two appear together. The stream prefix tells them apart.

### B. A log group of its own

- Against: when a first deployment fails, CloudFormation deletes what that update created, and the lines that say why would go with it.

## Decision

Option A for each point.

- `infra/lib/service-stack.ts` adds the service `tracker-import-worker` to `JobTrackerService`. It runs the app's image and tag with the command `node build/import-worker.mjs`, in one task of the same size as the app's. The task is in the public subnets, with no open port and with access to the database. Its logs have the stream prefix `worker`.
- The task role allows only `sqs:ReceiveMessage` and `sqs:DeleteMessage` on the import queue, `s3:GetObject` on the bucket's objects, and `s3:ListBucket` on the bucket. Without the last one, S3 answers 403, not 404, for a file that does not exist (Amazon S3 API Reference, `GetObject`), and the worker could not tell a missing file from a refused one.
- `npm run build` runs `next build` and then esbuild, which writes `build/import-worker.mjs`. The `runner` image holds that file, and its own command stays the app's.
- `app/worker/main.ts` makes the two AWS clients and listens for `SIGTERM`. `app/lib/import-worker.ts` holds the loop, and `app/lib/import-message.ts` reads a message.
- At the start, the worker sends one query to the database. Only once it has answered does it ask the queue for a message, because every message that the queue hands over counts as a delivery.
- It asks for one message at a time, and waits up to 20 seconds for it. S3's message can name more than one file, and the bucket's name comes from the message too.
- It deletes a message only when every file in it has been saved or refused. When a file fails, the others are still processed, and the message stays in the queue. When the queue refuses to delete a message, the worker logs the error and goes on. S3's test message, `s3:TestEvent`, is deleted with nothing else done.
- The sign of life is the file `import-worker-heartbeat`, in `/tmp`. The worker writes it once the database and the queue have both answered, and then at each turn and after each file. Every 30 seconds, the container's health check runs `test -n "$(find /tmp/import-worker-heartbeat -mmin -2)"`, which fails when the file is missing or older than 2 minutes. After 3 failures in a row, ECS replaces the worker.
- A worker that cannot start stays running, logs the error every 5 seconds and gives no sign of life, so the health check fails and ECS counts the task as failed.
- On `SIGTERM`, the worker ends its wait, finishes the message it has, asks for no other and exits with code 0.

## Consequences

- The longest silence of a healthy worker is 80 seconds: 20 waiting for a message, and up to 60 with a file, which is the queue's visibility timeout. The health check allows 2 minutes.
- In the `runner` image, limited to 0.25 of a CPU and 512 MB like the task, the longest import, 1,000 rows in 1 MB, took 6.4 seconds from the message to its deletion the first time, and less than 2 seconds after that. The database was on the same computer. So the visibility timeout, which ADR 0039 left open until this measurement, stays at 1 minute.
- In the same image, S3 stopped answering in the middle of a file. The health check failed 2 minutes later, and the container was marked unhealthy after three and a half. The next worker gets the message again.
- During a release, and when ECS replaces a worker, two of them run for a moment. That is safe, because a second run of the same file changes nothing (ADR 0041).
- A green first release does not prove that the worker runs. In a report of May 2021, which has no answer, CloudFormation showed a new service as complete 6 seconds before its first task failed the container health check, and the deployment failed 8 minutes later ([containers-roadmap #1369](https://github.com/aws/containers-roadmap/issues/1369)). It is not known whether this still happens. Until the release workflow checks the worker, a person does, after the release that creates its service: README, "Checking the worker".
- A worker that fails in a later release also takes back the app's new version, because both are in one stack.
- An error that stops the code from loading, such as a broken bundle, still ends the process. The end-to-end tests run the built file for that reason, and the `runner` image was tried by hand, because the `check` job does not build it.
- `JobTrackerImports` now publishes the queue's address and ARN to `JobTrackerService`, so it must be deployed before the release that reads them.
- `app/lib` stays in `app/`, which answers the question that ADR 0001 left for later.

## Amendment, 29 December 2026: the release workflow checks the worker

The consequences above leave the check of the worker to a person until the release workflow does it. It does now: a release from GitHub Actions fails unless the worker's rollout is complete and its task is healthy and runs the commit's image (ADR 0028, amendment of 29 December 2026).

A person still checks the worker after a release by hand that creates `JobTrackerService`, with the steps of the README, "Checking the worker". They include the upload of a file, because the health check does not see whether the worker can read S3.

A release also stops at its start when `JobTrackerImports` is not deployed as in the code, so one that would not find the queue's address no longer reaches the app (ADR 0043).

## Amendment, 31 December 2026: a stopped worker and the deadline of an import

An import now has 15 minutes to finish (ADR 0044). While no worker runs, the messages about the uploaded files still wait in the queue. Once a worker runs again, it saves a valid file only if its import is less than 15 minutes old. It refuses the other valid ones with a reason that asks for the file again.

A worker that hangs in the middle of a file, and is replaced, should stay within that time: in the measurement above, its container was marked unhealthy after three and a half minutes, and the next worker then gets the message again.
