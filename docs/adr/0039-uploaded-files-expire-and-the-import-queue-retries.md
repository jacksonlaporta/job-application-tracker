# ADR 0039: Uploaded files expire after 7 days, and the import queue delivers a message five times

- Status: Accepted. Since 31 December 2026, a file that waits for more than 15 minutes is not saved: see the amendment at the end
- Date: 23 December 2026

## Context

The planned CSV import sends each file from the browser straight to Amazon S3. S3 announces each new file to an Amazon SQS queue, and a worker processes it. The bucket and the queue come first, in a stack of their own, `JobTrackerImports`, before any code uses them.

Some imports never finish, because their upload failed or their message keeps failing. The database deletes a user's imports with the user (ADR 0038), but that cascade does not reach S3.

S3 expires an object with a lifecycle rule. It "calculates the time by adding the number of days specified in the rule to the object creation time and rounding up the resulting time to the next day at midnight UTC", and "Object expiration lifecycle configurations don't remove incomplete multipart uploads" (Amazon S3 User Guide, "Lifecycle configuration elements"). The removal itself can come later, but "You are not charged for expiration or the storage time associated with an object that has expired" (Amazon S3 User Guide, "Expiring objects").

A standard SQS queue delivers each message at least once. A received message stays hidden for the queue's visibility timeout, and comes back if the worker does not delete it in that time. When a message has been delivered more times than the queue's `maxReceiveCount`, SQS moves it to the dead-letter queue. For a standard queue, "When a message is moved to a dead-letter queue, the enqueue timestamp is unchanged", and SQS recommends a dead-letter queue's retention period "longer than the retention period of the original queue" (Amazon SQS Developer Guide, "Using dead-letter queues in Amazon SQS"). A redrive back to the source queue "resets the retention period". A queue keeps messages from 60 seconds to 14 days, 4 days by default. The visibility timeout is 30 seconds by default, and `maxReceiveCount` 10 (Amazon SQS API Reference, `CreateQueue`).

CloudFormation deletes a bucket "as long as it does not contain any objects" (AWS CDK, `aws-s3` module, "Bucket deletion").

## Options for how long the files stay

### A. A lifecycle rule deletes each file after a fixed number of days

- For: it also removes the files of the imports that never finish, and those of a deleted user, with no code.
- Against: a file stays until the rule removes it, after its import has finished.

### B. The worker deletes each file when its import finishes

- Against: the files of the imports that never finish, and those of a deleted user, stay for ever, so it needs option A's rule as well.

## Options for the visibility timeout and `maxReceiveCount`

Each delivery that fails costs one visibility timeout, T, before the next. With a `maxReceiveCount` of N, a failure shorter than (N − 1) × T does not send a good message to the dead-letter queue, and a message that can never succeed reaches it about N × T after its first delivery.

### A. 1 minute and 5

- The retry of an interrupted import comes after 1 minute.
- It absorbs a failure of up to about 4 minutes.
- A message that can never succeed reaches the dead-letter queue about 5 minutes after its first delivery.

### B. 5 minutes and 3

- The retry of an interrupted import comes after 5 minutes.
- It absorbs a failure of up to about 10 minutes.
- A message that can never succeed reaches the dead-letter queue about 15 minutes after its first delivery.

## Options for removing the bucket

### A. The bucket is removed only when it is empty

- For: nothing more in the stack.
- Against: the removal steps empty it first, and a removal fails if a file arrives in between.

### B. CDK empties it on removal, with `autoDeleteObjects`

- Against: a custom resource, a function, its role and a bucket policy in the stack, and one more log group left behind after the removal.

### C. The bucket is kept on removal

- Against: the bucket and its files stay in the account, and creating the stack again makes a second bucket.

## Decision

Option A for each point.

- `infra/lib/imports-stack.ts` creates the bucket with every public access setting blocked, SSE-S3 encryption, and one lifecycle rule, `expire-uploaded-files`, that deletes each file after 7 days. There is no rule for incomplete multipart uploads: no code starts one.
- The bucket's removal policy is `DESTROY`, without `autoDeleteObjects`. CloudFormation names the bucket, and the stack's `BucketName` output gives the name.
- S3 sends a message to the queue `tracker-imports` for each new file (`s3:ObjectCreated:*`).
- `tracker-imports` keeps its messages 4 days, the default. Its visibility timeout is 1 minute, and its `maxReceiveCount` is 5. A message delivered five times without being deleted moves, at the next receive, to `tracker-imports-dead-letter`, which keeps its messages 7 days.
- The dead-letter queue keeps its messages as long as a file stays, and longer than the source queue does, so every message still kept, unless redriven, has its file.
- The visibility timeout is also how long an interrupted import waits for its retry, and 5 minutes would be long for a job that should take seconds. Both values were chosen before any import was measured. The change that adds the worker measures the longest import, of 1,000 rows, and if it takes close to 1 minute, the visibility timeout goes up on the queue itself.

## Consequences

- With a worker running, an interrupted import is retried after 1 minute. When the only worker task stops, the retry also waits for ECS to start a new one.
- The five deliveries come about 1 minute apart. A failure of up to about 4 minutes does not send a good message to the dead-letter queue, and a message that can never succeed reaches it about 5 minutes after its first delivery.
- If an import takes longer than 1 minute, its message comes back while it runs, and a second run starts on the same file. The unique constraint of ADR 0038 refuses that run's rows, so the worker must treat an import whose rows already exist as done.
- A message redriven from the dead-letter queue gets a new enqueue time, and can arrive after its file has expired. The worker must treat a missing file as a final refusal, not as a reason to retry.
- Each receive counts as a delivery, including one by hand with the AWS CLI or in the console. A message read five times by hand moves to the dead-letter queue at the next read.
- Until the worker exists, nothing reads the queue. S3's test message, `s3:TestEvent`, sent when the notification is set up, and the message of any file expire after 4 days.
- The release workflow does not deploy `JobTrackerImports`. It is deployed from a computer with `npx cdk deploy JobTrackerImports`.
- The README's removal steps empty the bucket before `cdk destroy`. The function that CDK adds to set up the bucket's notification leaves a log group, `/aws/lambda/JobTrackerImports-…`, after the removal.

## Amendment, 31 December 2026: a file that waits for more than 15 minutes is not saved

An import now has 15 minutes to finish, counted from its creation (ADR 0044). The values of the two queues do not change. The five deliveries take about 5 minutes, so a message that can never succeed still reaches the dead-letter queue before the deadline.

- A message redriven from the dead-letter queue after the deadline no longer saves its file, even when the file is still in the bucket. The import is refused, and the person has to upload the file again.
- With no worker running, the messages still wait in the queue for up to 4 days. The next worker then refuses the files of the imports whose deadline has passed, even the valid ones.
