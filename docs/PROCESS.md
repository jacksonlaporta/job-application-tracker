# Process notes: Checkpoint 1

## Before coding

### 1. Which component would fetch the application list? Which part of the form needs code running in the browser?

The application list page component (server component), is responsible for fetching the list on the server. In contrast, the form submission triggered by the save button is the part that requires client-side code running in the browser.

### 2. Where does the data go between clicking Save and seeing the application in the list?

From the 'Add Application' page, client-side form data is sent to the server via a server function (HTTP POST). The server persists this data to the database through the ORM (after validation). Upon a successful database response, the application list page cache is invalidated and the user is redirected to the application list page, triggering a fresh HTTP GET request to fetch the updated data.
Flow: Server -> Database (ORM) -> Server -> Reloaded Data

### 3. Which rules would I validate in the Server Action? Which should also be enforced by the database?

Server Action validations:

Company:

- is not null
- is not empty
- is a string

Job title:

- is non null
- is not empty
- is a string

Job listing URL:

- is a valid URL

Stage:

- has "Saved", "Applied", "Interview" or "Closed" value

Database validations:

Company:

- is not null

Job title:

- is not null

Stage:

- is not null
- has "Saved", "Applied", "Interview" or "Closed" value

### 4. What should the user see if saving fails? How will I check that the app only shows success after saving?

If saving fails because of server validation, the user should see an error message or error messages listing the reasons and the form values should be kept.

If saving fails in the database, the server should log the errors and the user should see a message like: "An error occurred, please try again."

A database failure can be simulated to check if the app is only showing success after saving. Debugging the application and check the logs can also be used to check the behaviours.

### To check during implementation

- My answer 2 describes a separate page and a redirect. The brief asks for one page with the form and the list, so there is no redirect. The list is read from the database on every request, so there is no cache to invalidate either. The Server Action calls `refresh()` from `next/cache`, and Next.js renders the page again in the same response. Confirmed while building the form: after a save, the list shows the new application with no reload. The form later moved to a page of its own, so the action now redirects to the list, as in my answer (ADR 0029).

## Manual test results

| # | Check | Expected | Result |
| --- | --- | --- | --- |
| 1 | From an empty database, follow the README: apply the migration and start the app | The empty state is shown | Passed: after `docker compose down -v` and `docker compose up -d`, the database had no tables. `npx prisma migrate deploy` created them, signed out the page asked me to sign in, and after signing in it showed the form and the empty-state message. Run again on the Checkpoint 2 code, where the tracker needs a signed-in account |
| 2 | Save two applications, one with a URL and one without | Newest at the top, both with the stage Saved | Passed: the newer one is at the top, both have the stage Saved, and the form is cleared after each save |
| 3a | Submit a blank company | Validation message, no record created | Passed: the company message is shown, the job title that was typed stays in its field, and no record is created |
| 3b | Submit a job title containing only spaces | Validation message, no record created | Passed: the job title message is shown, and no record is created |
| 3c | Submit an invalid URL | Validation message, no record created | Passed: with `google.co.uk`, the form shows "Enter a URL that starts with http:// or https://, such as https://example.com/jobs/123", and no record is created |
| 4a | Change the stage to Interview | The stage is updated | Passed: the list shows Interview |
| 4b | Submit an invalid stage | Rejected, data unchanged | Passed: with an option edited in the browser's developer tools, the form shows "Choose one of the stages in the list", and the record does not change |
| 4c | Submit a valid ID with no matching record | Application-not-found message, data unchanged | Passed: with the row deleted in pgAdmin before submitting, the form shows "This application could not be found. It may have been removed." |
| 5 | Refresh the page and restart Next.js | Both applications and the updated stage are still there | Passed |
| 6 | Simulate a database failure during a write | An error is shown and the entered values are preserved | Passed: with the database stopped, the form shows "The application could not be saved. Please try again." and keeps the values. The server log has one JSON line with the event `application.create.failed` |
| 7 | Run `npm run typecheck` and `npm run build` | Both succeed; commands and output recorded below | Passed: both commands end with exit code 0. Run again on the Checkpoint 2 code; output below |

### Commands and results

Run with Node.js 24.22.2 and npm 12.2.3, on the code of `main` at the end of Checkpoint 2.

`npm run typecheck` runs `tsc --noEmit`. It printed no errors and ended with exit code 0.

`npm run build` runs `next build`. It ended with exit code 0:

```text
▲ Next.js 16.4.6 (Turbopack)
- Cache Components enabled
- Partial Prefetching enabled

✓ Compiled successfully in 14.8s
  Finished TypeScript in 2.3s ...
✓ Generating static pages using 7 workers (6/6) in 304ms

Route (app)
┌ ◐ /
├ ○ /_not-found
├ ƒ /auth/callback
└ ƒ /auth/sign-in

○  (Static)             prerendered as static content
◐  (Partial Prerender)  prerendered as static HTML with dynamic server-streamed content
ƒ  (Dynamic)            server-rendered on demand
```

The tracker page, `/`, is partly prerendered: its static shell is built in advance, and the part that reads the session and the list streams in at request time, inside `<Suspense>`. The two sign-in routes run on every request.

## One technical decision I can defend

I validate every application in the Server Action, and the database enforces the rules that must hold for every write.

The alternatives were to validate only in the app, or only in the database. Validation only in the app protects the form, but not the other ways a row can be written: pgAdmin, a script, a future feature such as the CSV import of Checkpoint 5, or a bug in my own code. Constraints only in the database protect the data, but a constraint error is a message for a developer, not for the person filling in the form, and it arrives one field at a time.

So each layer does what it is good at. The Server Action, through `validateApplicationInput` in `app/lib/validation.ts`, trims the job title and the company and rejects them when they are empty, accepts a URL only when it starts with `http://` or `https://`, and returns a message for each field while keeping the values the person typed. The database has `NOT NULL` on the required columns, the `stages` enum, so no other stage can be stored, and two check constraints, `application_title_check` and `application_company_check`, that reject a job title or a company with no visible character (`~ '\S'`). The Prisma 7 schema cannot express check constraints, so they are written in SQL in their own migration, `20261116030439_add_blank_checks`.

The cost is that the rules live in two places, and the check constraints do not appear in `schema.prisma`, so someone reading only the schema misses them. The two layers are also not identical: the app trims the values, while the database only rejects values that are blank. A value with spaces around it written directly to the database is stored as it is. I accept that, because those spaces make the data untidy but not wrong. The URL scheme is checked only in the app; a check constraint for it would be the next rule to move into the database. My answer 3 under "Before coding" lists fewer rules for the database than it now enforces: `NOT NULL` alone accepts an empty string or a string of spaces, and the check constraints, added with the first migration, close that gap.

How I verified it: checks 3a to 3c above show the app's messages, with no record created. For the database, I ran inserts that bypass the app, each inside a transaction that was rolled back. A job title of only spaces failed with `application_title_check`, an empty company with `application_company_check`, the stage `Offer` with "invalid input value for enum stages", and a missing job title with the `NOT NULL` constraint. A job title with spaces around it was accepted as it was, as described above.

## AI usage

I use three AI tools in this project: Claude in a chat, Claude Code, and the assistant in the Prisma documentation. Claude Code reviews every pull request and, since ADR 0035, writes the code.

- Examples and review. Until ADR 0035, I wrote the application code myself. Claude gave me a complete example in another domain, a list of books, and I adapted it: the validation with its tests, the form with its Server Action, and the change of a status. It also reviewed what I wrote and pointed out gaps, which I fixed by hand. For example, it broke copies of my validation on purpose to show which rules no test was holding. The exceptions came after Checkpoint 4: Claude wrote the pages that add and edit an application, with their tests, moved the validation to Zod, and wrote the end-to-end tests, all at my request. I decided what the pages do, and asked for changes to the first version: the stage moved from the list to the edit page, and the list shows it in columns, as on the landing page. Claude Code then wrote the change that adds the date of the application and the notes, also at my request.
- Code from issues. Since ADR 0035, Claude Code writes the application code and its tests. Each change starts from a GitHub issue that I approve before any code is written. The issue states the goal and the acceptance criteria, and Claude Code first asks me about each decision that my notes leave open. It writes each test before the code, runs the commands of the CI workflow, and opens a pull request that names, for each criterion, the test that proves it and how that test was seen to fail. I read every pull request, and I am the one who merges it. The database schema, the infrastructure, the workflows and the configuration files change only in a session with me.
- Set-up and infrastructure, where the assistant wrote the most. It proposed or wrote out the Docker Compose file, the CI workflows, the Prisma schema with the stage enum, the SQL of the two check constraints, the Prisma client set-up file from the Prisma guide, the logger and `instrumentation.ts`. I typed them in, changed what did not fit and ran them.
- Second opinion. I asked the assistant in the Prisma documentation about check constraints and about each version of my schema.
- Documents. Claude drafts the README and the notes in this file, and I review them. The four answers under "Before coding" are mine.
- Pull request review. Claude Code reviews every pull request automatically, in a session that has not seen the code being written. The review is advisory: I read it and decide what to change. It can share the blind spots of the session that wrote the code, so it does not replace my own reading. One finding was wrong, about the name of the Prisma config file, and I answered it with the Prisma release notes. Another was right: the README said that the list shows the newest application first, and my query sorted by job title. I fixed the query.

How I check the results: every change goes through the lint, the type check, the unit tests and the production build in the CI workflow, and I check the behaviour by hand in the browser and in the database. That is how a wrong suggestion was caught: an optional logging setting for Prisma made Next.js report an error while it prerendered the page, so I removed it. For the code that Claude Code writes, I also read the pull request against its issue: each acceptance criterion needs a test that was seen to fail, because a passing workflow says that the tests pass, not that they test the right thing.

# Process notes: Checkpoint 2

## Before coding

### 1. The callback can already show an email. What needs to happen so the app knows who is visiting when the next request arrives?

Once the callback checks pass, the app finds or creates the user in the `users` table by their Cognito `sub`, creates a session row linked to that user with an `expires_at`, and sets a cookie. The cookie holds only a random, opaque session identifier: never the `sub`, the email or a Cognito token. It is `HttpOnly`, `SameSite`, and `Secure` over HTTPS, and the database keeps only a hash of the identifier.

On each subsequent request, the browser sends the cookie back. The server hashes the identifier, looks up the session row, checks `expires_at`, and loads the user the row points to. If any step fails, the visitor is treated as signed out.

### 2. Why link applications to Cognito's stable `sub` claim for this pool? What happens if someone changes their email?

The `sub` claim is unique within this user pool and its value never changes, and according to the Cognito documentation it is the most reliable way to identify a user ([Understanding the ID token](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-id-token.html)). It is only unique inside one pool: a new pool would give the same person a new `sub`.

If someone changes their email address, their `sub` stays the same, so their applications stay linked to them. By contrast, linking applications by email could cause a user to lose access to their records, and another account could later claim the old address and gain access to them.

### 3. With two users signed in, what will the server check before changing the stage of an application? Where in the code should that decision happen?

The server checks that the request has a valid session and that the application belongs to the signed-in user. There are no roles in this checkpoint, so being authorised means being the owner.

The check follows the order of the request. First, `editApplication`, which saves the stage together with the other fields, checks the session itself, because Server Actions are public endpoints, and it takes the user from the session, never from the form. The form only sends the application id and the fields, the stage among them, and the visitor can change all of them. Then the action passes the user's id to `setApplicationDetails`, in the data-access layer, which puts both the application id and the owner in the `where` of the same `updateMany`. There is no separate read before the write, so nothing can change between the check and the update.

If the application belongs to the other user, the update changes no rows, exactly as for a missing application. The user gets the same "not found" message in both cases, and cannot tell whether someone else's record exists.

### 4. What should happen to the existing Checkpoint 1 rows when ownership is added, and how will I verify it?

Checkpoint 1 never recorded an owner, so there is no original owner to find for the existing rows. They are fictional and exist only in my local database, so a quick, straightforward approach is to reset the local database with `npx prisma migrate reset` before applying the ownership migration, which adds the owner column as required. The migration itself deletes nothing: on a database that still has rows, it fails instead of removing data.

To verify it, I follow the README from a clean clone and check in pgAdmin that the `applications` table starts empty, with the owner column required and a foreign key to `users`, and that `npx prisma migrate status` reports no pending migration. Then I sign in as accounts A and B, create one application with each, and check in pgAdmin that every row has an owner and that it is the right account.

In production, I would keep the rows. Because no owner was ever recorded, an account has to be chosen explicitly, in three steps: a first migration adds the owner column as optional, a script assigns every existing row to the chosen account, and a second migration makes the column required. The chosen account must have signed in once before the script runs, so that its `users` row exists.

## Browser tests

Run locally, against the checklist of the brief. I checked the data in pgAdmin after each test.

| Test | Expected | What happened | Difference |
| --- | --- | --- | --- |
| Two accounts | Each account sees only its own application | Each page listed only its own application, and in the database each row's `user_id` matched the account that created it. The two accounts needed two separate browser contexts: one browser profile holds one session cookie, so signing in as the second account replaces the first account's cookie | None. The two applications were created on 1 December, not during this run |
| Sign-out in another tab | The app asks me to sign in again, and nothing is saved | Saving the open form showed "Your session has ended. Please sign in again." The title and company I had typed stayed in the form, and no row was added. Sign-out had deleted only that browser's session row | Small: the message has no link, so I had to refresh the page to see the sign-in prompt |
| Session expiry | The app asks me to sign in again | After I set `expires_at` of my session to a minute in the past and refreshed, the page showed the sign-in prompt, and the expired session row had been deleted | None |
| Stage change after sign-out in another tab | The stage change is refused, and the stage stays the same | Changing the stage in the first tab after signing out in the second showed "Your session has ended. Please sign in again.", and the stage in the database did not change | None |
| Failed callback | I stay signed out, and the page says that sign-in failed | Opening `/auth/callback` directly while signed out showed "Sign-in failed. Please try again.", and the tracker still showed the sign-in prompt | None |
| Each account changes a stage | Each account can change the stage of its own application, and sees only its own records | Accounts A and B each created an application and changed its stage; after a refresh, each list showed only its own application, with the new stage | None |
| README from a clean clone | Following the README from a new clone gives a working app | In a new clone, with my `.env` copied in, the steps of "Getting started from a fresh clone" ended with the app running, and I could sign in and see the empty list | None |

Something I noticed along the way: each sign-in creates a new session row. When the browser's cookie is replaced, the older rows stay valid in the database until they expire, after seven days. No browser holds their identifiers any more, and the database keeps only a hash of each, so they cannot be used. Signing out ends only the session of the browser that signs out.

## Checks I ran

| Check | Result |
| --- | --- |
| `npm test` | Passed: 3 suites, 40 tests. Coverage is 100% for the files the unit tests cover: `validation.ts`, `stage-input.ts` and `login-attempt.ts` |
| `npm run lint` | Passed: no problems, exit code 0 |
| `npm run typecheck` | Passed: no errors, exit code 0 |
| `npm run build` | Passed: the same routes as in Checkpoint 1's "Commands and results" |
| `npm run test:integration` | Passed: 3 tests against the `tracker_test` database, after `prisma migrate deploy` found the 4 migrations already applied |
| The treatment of the Checkpoint 1 rows | Verified: after `docker compose down -v` and `npx prisma migrate deploy`, the `applications` table was empty, `user_id` was `NOT NULL`, the foreign key `applications_user_id_fkey` pointed to `users`, and `npx prisma migrate status` reported the schema as up to date. The two-account browser test then showed every row with the owner that created it |

The three integration tests are the regression tests for ownership:

- a user can change the stage of their own application;
- a user cannot change the stage of another user's application, and its stage stays the same;
- another user's application gives the same result as a missing application.

These are the results at the end of Checkpoint 2. The stage is now saved with the other fields of an application, so `stage-input.ts` was removed, its rule moved to `validation.ts`, and the three tests became the editing tests listed in `docs/TESTING.md`.

## One decision I can explain

An edit, which includes the stage, checks ownership and changes the row in a single database operation: `setApplicationDetails` in `app/lib/applications.ts` calls `updateMany` with both the application id and the signed-in user's id in the `where`, and returns whether the count of changed rows is 1.

The alternative was to read the application first, check its owner in the code, and then update it by id. That is two operations, and two code paths: one for "missing" and one for "belongs to someone else". Between the read and the write, the row can change or disappear, and if the two paths answer differently, a visitor can tell whether an id exists for another user.

With the owner in the `where`, the database applies the check and the change together, so there is nothing to change in between. A missing application and another user's application both change no rows, so the action gives the same "This application could not be found" result for both, as the brief asks. The owner comes from the session on the server, never from the form, which sends only the application id and the fields.

The cost: `updateMany` returns only a count, not the updated row, so the page reads the list again after the change. And the rule depends on every query remembering the owner. The list and the create take the user's id as a parameter too, so a query without an owner stands out in review.

How I verified it: the second and third integration tests above. I wrote the tests after the feature, so I checked that they catch the mistake they are there for: with `userId` removed from the `where`, the ownership test failed; with it back, it passed.

## AI usage

The same three tools as in Checkpoint 1.

- Infrastructure and sign-in. Claude wrote the AWS CDK stack for the Cognito user pool, and I reviewed it and deployed it. For the sign-in route and its callback it gave me examples from the list of books, and I adapted them. The automatic review found a real mistake there: the two routes used different names for the same cookie, so no sign-in could have worked. Claude's first plan for this checkpoint left out two requirements, because the chat had lost that part of the conversation. I pasted the requirements again and the plan changed: the tokens are kept and renewed with the refresh token, and the user pool is defined with CDK. The Checkpoint 2 brief then replaced the first of the two: the app keeps its own session in the database, and the Cognito tokens are not kept.
- The answers under "Before coding". Claude walked me through the callback, and I wrote the four answers. It reviewed them three times, explaining each time what was missing or wrong, and I rewrote them. Claude then polished the last version in my style, adding the points I had still missed: what the cookie holds, the single database operation and the same "not found" result for another user's record, and how I verify the treatment of the Checkpoint 1 rows.
- Decisions. Claude set out the options and trade-offs of the five decisions in the plan. I chose a `users` table and a reset of the local database, and took its recommendation for the other three: a hash of the session identifier, a session of seven days, and sign-out through a Server Action. Claude drafted the decision records 0006 to 0010 for me to review.

# Process notes: Checkpoint 3

## The failed release

I released a version that fails its health check on purpose, to check that ECS goes back to the previous version by itself.

| Release | Image tag |
| --- | --- |
| Before the failed release | `7201b7f` |
| The failed release | `1fd815a` |
| After the rollback | `7201b7f` |

### What failed

In `1fd815a`, `/health` always answers 503. The containers started, but none of them passed the load balancer's health check. After three failed tasks, the ECS deployment circuit breaker stopped the release and rolled it back, about eight minutes after it had started.

### Which signal helped to diagnose it

The ECS service events. Each of the three tasks was marked unhealthy with `Health checks failed with these codes: [503]`. A 503 means that the app was running and reachable, so the problem was in its answer, not in the network or the container start. The `server.check.failed` line in CloudWatch Logs gave the cause.

Two other messages were misleading. ECS also reported `tasks failed to start`, although the tasks had started. The containers ended with exit code 143, which looks like a crash but means that ECS had stopped them.

### How I verified the recovery

- The ECS console showed "Rollback successful", and the running task used `7201b7f`.
- `/health` answered 200 at the deployed address.
- After signing in, the application I had created before the failed release was still there.

The app stayed available throughout. ECS keeps the old task until a new one is healthy, so the `7201b7f` task never stopped, and the load balancer recorded no 5XX responses to visitors.

# Process notes: Checkpoint 4

## Before coding

### The path from a merge to a healthy task

```mermaid
flowchart TD
    merge["A pull request is merged into main"] --> check{"check: lint, build, type check, unit, integration and end-to-end tests"}
    check -->|fails| skipped["deploy is skipped. The running version keeps serving"]
    check -->|passes| build["deploy starts, in the demo environment, one release at a time. Both images are built for ARM64 and tagged with the commit SHA"]
    build --> role["GitHub's OIDC token is exchanged for the deploy role's credentials"]
    role --> push["Both images are pushed to ECR"]
    push --> migrationStack["cdk deploy JobTrackerMigration with the new tag"]
    migrationStack --> migrate{"The migration task runs prisma migrate deploy"}
    migrate -->|exit code other than 0| stopped["The job fails before the service is updated. The running version keeps serving"]
    migrate -->|exit code 0| serviceStack["cdk deploy JobTrackerService with the new tag"]
    serviceStack --> health{"ECS starts a task with the new image. Does it pass the load balancer's health check on /health?"}
    health -->|three tasks fail| rollback["The circuit breaker rolls back to the previous task definition, and the job fails"]
    health -->|passes| traffic["The load balancer sends traffic to the new task, and ECS stops the old one"]
    traffic --> verify{"Check the release: rollout COMPLETED, the running task on the image ECR holds for the commit, /health 200 over HTTPS"}
    verify -->|a check fails| failed["The job fails"]
    verify -->|all pass| live["The new version serves traffic"]
```

Users see the new version only once the load balancer sends traffic to the new task. Before that point, each failure leaves the previous version serving: a failed check or migration stops the release before the service changes, and a task that fails its health check never receives traffic. If the last check fails, the new version may already be serving, and the failed job is the signal to look.

### 1. If the migration task stops with an error, what should the workflow do, and what should users still see?

The `deploy` job stops without retrying, ends as failed, and shows the task's stop reason and the migration's logs from `/tracker/migrate`. The release does not update the service, so the running version keeps serving.

Users see the previous version, without the new change, as long as the failed migration left the schema usable by that version. If it did not, the previous version's queries would fail, while `/health`, which does not query the database, would still answer 200. Neither the load balancer nor ECS would notice and visitors would get errors.

### 2. If the migration succeeds but the new app fails its health check, what does the ECS circuit breaker roll back? What does that mean for the database schema?

The circuit breaker rolls back the ECS service only. It returns to the last completed deployment: the previous task definition, with the previous image and settings. It does not touch the database schema, so after a rollback, the previous version of the app runs against the new schema.

So every migration must keep working with the version before it. A new optional column is safe, because the previous version ignores it.

Undoing a schema change means writing a new migration and releasing it because `prisma migrate deploy` only applies migrations forward.

## Releases from GitHub Actions

### A failed check skips the release

Before the real `deploy` job, a test version ran on the branch of the release pull request. It needed `check`, ran on the ARM64 runner, had no AWS access, and only printed the release steps.

| Run | Commit | `check` | `deploy` |
| --- | --- | --- | --- |
| [Run](https://github.com/jacksonlaporta/job-application-tracker/actions/runs/48704673110) | `96f3489`, with a lint error | Failed at `npm run lint` | Skipped |
| [Run](https://github.com/jacksonlaporta/job-application-tracker/actions/runs/48705291426) | `11a8e2a`, the lint error fixed | Passed | Ran, and reported `aarch64` and Docker for `arm64` |

### The first release

The release of `4746d137d2783b1944efd4609a9bd8613dedfe3f`, the merge of the release pull request: [the successful attempt](https://github.com/jacksonlaporta/job-application-tracker/actions/runs/48709980289/attempts/2).

The [first attempt](https://github.com/jacksonlaporta/job-application-tracker/actions/runs/48709980289/attempts/1) failed at "Get AWS credentials", with `Not authorized to perform sts:AssumeRoleWithWebIdentity`. Nothing had changed in AWS: the images were built but not pushed, and the previous version kept serving.

The error only said that AWS refused GitHub's token. CloudTrail's `AssumeRoleWithWebIdentity` events showed the subject GitHub had sent, `repo:jacksonlaporta@8368853/job-application-tracker@1455812727:environment:demo`, while the role trusted `repo:jacksonlaporta/job-application-tracker:environment:demo`. GitHub adds the owner's and the repository's IDs to the subject of repositories created after 15 July 2026. I added both IDs to the trust policy (ADR 0027), deployed the role from my computer, and re-ran the failed job. The second attempt passed.

### What I checked

| Where | What it showed |
| --- | --- |
| GitHub Actions | `check`, then `deploy`, passed for `4746d137…`. The job fails unless the migration task exits with `0`, the rollout is `COMPLETED`, the running task uses the image ECR holds for the commit, and `/health` answers 200 |
| ECR, `tracker` | Tag `4746d137d2783b1944efd4609a9bd8613dedfe3f`, digest `sha256:ea3886eebb9b5de628ad31e04f6aa9f3b6d7216ae0f0db3c86159c55e59bf622` |
| ECR, `tracker-migrate` | The same tag, digest `sha256:034d318d65d837467c45c48dd923c88e7eae1a4e0d348238cac058dd1fec67b0` |
| ECS, the running task | `RUNNING`, image `tracker:4746d137d2783b1944efd4609a9bd8613dedfe3f`, digest `sha256:ea3886ee…`, the same as in ECR |
| The deployed address | `/health` answered 200 over HTTPS |

I ran `aws ecr describe-images`, `aws ecs describe-tasks` and `curl` from my computer, after the run.

### A failed migration keeps the previous version

To check the migration step, I merged a migration that fails on purpose (#43). It adds a required `test` column to `applications`, with a default that Prisma Client generates, `@default(cuid())`. In the database, the column is `NOT NULL` with no default, so the migration succeeds on CI's empty database and fails on the demo's, which has rows. Prisma warned about it when I created the migration locally: "There are 2 rows in this table, it is not possible to execute this step."

| Run | Commit | `check` | `deploy` |
| --- | --- | --- | --- |
| [Run](https://github.com/jacksonlaporta/job-application-tracker/actions/runs/48760359374) | `35a8b13`, the failing migration (#43) | Passed | Failed at "Run the migrations". "Deploy the app" and "Check the release" were skipped |
| [Run](https://github.com/jacksonlaporta/job-application-tracker/actions/runs/48763520627) | `1f6ceeb`, the migration removed (#44) | Passed | Passed |

### What I checked after the failed migration

Before the merge, the service ran the task definition `tracker:6`, with the image tagged `8f967660dbfac94d0753d56ea4bf903d12740407`.

| Where | What it showed |
| --- | --- |
| ECS, the migration task | `tracker-migrate:5`, image `tracker-migrate:35a8b1341af14808296b0bee12bc3fe5a72f71c0`, exit code `1`, "Essential container in task exited" |
| CloudWatch, `/tracker/migrate` | `P3018` for `20261211095803_fail_test`, database error `23502`: `column "test" of relation "applications" contains null values` |
| ECS, the service | Still `tracker:6`: one deployment, `PRIMARY` and `COMPLETED`, last updated before the merge |
| ECS, the running task | `RUNNING`, image `tracker:8f967660dbfac94d0753d56ea4bf903d12740407`, digest `sha256:5cc72375eddcd01119ce73ffd7dc631b6630c8dd7ce54d726887ce3bc8f63758`, the same as in ECR for that tag |
| The deployed address | `/health` answered 200 over HTTPS |

These checks ran from my computer, after the run, with `aws ecs describe-tasks`, `aws ecs describe-services`, `aws ecr describe-images`, `aws logs tail` and `curl`.

The migration was a single statement, and PostgreSQL rejected it as a whole, so the schema stayed as it was and the previous version kept working against it. That is the case my first answer to "Before coding" depends on.

### Clearing the failed migration

Prisma records a failed migration in the `_prisma_migrations` table and applies no other migration until it is resolved. Every later release would have stopped at the migration step, including the one that removes the migration.

Before merging the removal, the record was marked as rolled back with a one-off task on `tracker-migrate:5`, the failed release's migration task definition, whose image still contains the migration's folder. Only the command was overridden: `prisma migrate resolve --rolled-back 20261211095803_fail_test`. The task exited with `0` and logged "Migration 20261211095803_fail_test marked as rolled back."

The removal's release (#44) then found four migrations and logged "No pending migrations to apply.": Prisma ignores a rolled-back record. It released `1f6ceebe806cf1b2b000975b1723c0b4526bd5e5` as `tracker:7`, the running task's digest, `sha256:fe4b967ad47b9b8fae014dc30635f39568216036e4fceaccee71d7edf6bab800`, matched ECR's, and `/health` answered 200. The README's "After a failed migration" gives the steps.

### A change from my first answer

My answer to the first question said the run would show the migration's logs. It does not. Anyone signed in to GitHub can read the run, and Prisma's first log line names the database host, so the run shows the task's exit code and stop reason, and the command that reads the logs (ADR 0028).
