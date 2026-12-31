# ADR 0040: CSV files go straight to S3 with a presigned POST, which limits their size

- Status: Accepted. Since 31 December 2026, an import whose file never arrives has a deadline: see the amendment at the end
- Date: 23 December 2026

## Context

A signed-in user uploads a CSV file of up to 1 MB, and the app records an import for it (ADR 0038). S3 announces each new file to the import queue (ADR 0039). The file should go from the browser straight to the bucket, without passing through the app.

The app signs the upload, and the browser sends it to S3's address, not the app's. S3 offers two kinds of signed upload:

- A presigned POST is a form with a policy that S3 checks. The policy's `content-length-range` gives "The minimum and maximum allowable size for the uploaded content", its `key` condition matches the key exactly or with `starts-with`, and its `expiration` ends it (S3, "POST Policy", served at https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sigv4-HTTPPOSTConstructPolicy.html). The same page writes 1 MiB as `1048576`. "The file or text content must be the last field in the form", and S3 answers `204` by default (S3, "POST Object").
- A presigned PUT is an address signed for one object. The User Guide's pages on presigned URLs, "Uploading objects with presigned URLs" and "Using presigned URLs", cover only PUT, and say nothing about size. Signing the `Content-Length` header would fix one exact size (S3, "Authenticating Requests: Using Query Parameters").

A request from the page to S3 is cross-origin, so the bucket needs a CORS rule. A PUT always sends a preflight first. A POST with a `FormData` body sends none, because `POST` is a CORS-safelisted method, and `multipart/form-data` is a safelisted `Content-Type` (Fetch Standard). The request then reaches S3 from any origin, and the CORS rule decides only whether the page may read S3's answer. "The ACLs and policies continue to apply when you enable CORS on your bucket" (S3 User Guide, "Using cross-origin resource sharing (CORS)").

Server Actions are "capped at 1MB by default" (Next.js, Server Actions guide).

## Options for how the file reaches S3

### A. The browser sends it straight to S3, with a presigned POST

- For: S3 refuses a file outside the policy's size range, and the exact key limits the form to one import's file.
- For: no preflight, so the CORS rule needs only `POST` and the app's address.

### B. The browser sends it straight to S3, with a presigned PUT

- Against: no size condition. Signing `Content-Length` fixes one exact size, which the page would have to ask for before each upload.
- Against: a preflight before each upload, with `PUT` and `AllowedHeaders` in the CORS rule.

### C. The browser sends it to a Server Action, which writes it to S3

- Against: the file passes through the app, and the Server Actions limit must be raised in `next.config.ts`.

## Options for an import whose file never arrives

### A. It stays in progress

- For: no new state and no migration.
- Against: the database cannot tell an upload that failed from a message that keeps failing.

### B. A new state, written when the page sees the upload fail

- Against: a tab closed during the upload still leaves the import in progress. An answer from S3 that was lost would mark as not received a file that arrived.

### C. The import is created only after S3 answers

- Against: S3's event can arrive before the import. A tab closed after the upload leaves a file with no import, and the browser would send back the key that the action must then trust.

## Options for local development and the tests

### A. No file reaches S3 outside the deployed app

- For: `http://localhost:3000` never enters the CORS rule, and no AWS credentials are needed locally or in CI.
- Against: S3's own CORS rule and size limit are first checked by hand after a release.

### B. A second bucket for development

- Against: one more bucket to create and keep, AWS credentials in the local app, and still no S3 in the `check` job, which has no AWS credentials.

### C. An S3 emulator in Docker Compose and in CI

- Against: it tests the emulator's CORS and policy, not S3's.

## Decision

Option A for each point.

- `app/lib/s3-upload.ts` signs the upload with `createPresignedPost`, from `@aws-sdk/s3-presigned-post`. The policy allows from 0 to 1,048,576 bytes, 1 MiB, the larger reading of 1 MB, and names the bucket and the exact key. It expires 5 minutes after signing. An empty file passes, and `readCsvRows` refuses it with the reason it already has (ADR 0037).
- `app/lib/upload-limit.ts` holds the limit, which the page and the policy share. The page checks the size before it asks for a signature, so a file that is too large gets its message at once, and creates no import. S3 refuses one sent another way.
- `startImport`, in `app/lib/imports.ts`, makes the file key, the user's id, a slash and a random UUID, then signs the upload, then records the import in progress with that key. A failed signing therefore leaves no import without a file. It takes the S3 client as a parameter, so the tests can give it one with fake credentials. The Server Action, `beginUpload`, checks the session and calls it with the app's client.
- The page sends the signed fields, then the file, as a `FormData` body. It reports the file as received only when S3 answers `204`.
- An import whose file never arrives stays in progress. The page says at once that the upload failed, and a new attempt creates another import.
- The bucket's CORS rule, in `infra/lib/imports-stack.ts`, allows `POST` from the app's address only, with no `AllowedHeaders`.
- The app's task role, in `infra/lib/service-stack.ts`, gets one statement: `s3:PutObject` on the bucket's objects. CDK's `grantPut` would grant more actions, among them `s3:Abort*` and the ones for retention and tags.
- `JobTrackerService` gives the app the bucket's name as `IMPORTS_BUCKET`. The Region comes from `AWS_REGION`, which "Amazon ECS sets … for your tasks" (Amazon ECS Developer Guide, "Amazon ECS environment variables"). Without `IMPORTS_BUCKET`, the app starts as usual. The page says "Importing from a CSV file is not available here." and shows no file field. The action refuses in the same words, and creates nothing.
- Locally, `IMPORTS_BUCKET` stays empty. The tests send no file to S3. A unit test reads the signed policy, the integration tests call `startImport` with a client that has fake credentials, and the end-to-end tests answer in S3's place.

## Consequences

- A signed form can send a file only to its own key, only up to 1 MiB, and only for 5 minutes. Within that time it can be sent again, and the new file replaces the first. The policy is signed with the task role's temporary credentials, so its fields hold a session token.
- Without a preflight, anyone with a signed form can send it from any origin. The signature, not CORS, guards the bucket.
- An import in progress may be one whose file never arrived. The screen that shows the imports must allow for that.
- `JobTrackerImports` now publishes the bucket's name and ARN to `JobTrackerService`, through outputs whose names start with `PublishOutput`. It must be deployed before a release of the service that reads them, and removed after the service.
- `playwright.config.ts` gives the test server fake AWS credentials, an empty `AWS_PROFILE` and an empty `AWS_SESSION_TOKEN`. When `AWS_PROFILE` has a value, the SDK's default credential chain skips the keys in the environment, so the test server would otherwise sign with the terminal's profile.

## Amendment, 31 December 2026: an import whose file never arrives has a deadline

The upload form is now on `/imports`, above the list of the user's imports (ADR 0044). An import whose file never arrives still stays in progress in the database, as option A says, but the list no longer shows it as in progress for ever. The worker saves a file only within 15 minutes of the import's creation, and 1 minute later the list shows the import as "Not finished" and asks for the file again.

The deadline is longer than the 5 minutes of the signed form, so a file sent at the last moment still has time to be saved.
