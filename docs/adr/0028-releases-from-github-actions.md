# ADR 0028: Releases run from GitHub Actions, after the checks pass on `main`

- Status: Accepted. Replaces ADR 0022. Since 29 December 2026, the release also checks the import worker: see the amendment at the end
- Date: 11 December 2026

## Context

ADR 0022 kept deployments on a local computer for Checkpoint 3. The requirements now ask for releases to run from GitHub Actions:

- The lint, the type check, the build, and the unit and integration tests stay on pull requests.
- A release runs only after those checks pass for the same commit on `main`.
- One release runs at a time against the demo environment.
- The release checks the version it deployed, and fails when ECS rolls it back, even though the previous version is then healthy.

The CI workflow has one job, `check`, which runs on pull requests and on pushes to `main`. A release builds two ARM64 images (ADR 0014), pushes them to ECR (ADR 0020), deploys the migration stack, runs the migration task and checks its exit code (ADR 0013), then deploys the service stack. AWS access comes from the role of ADR 0027.

## Options

Where the deploy job lives:

### A. A job in the CI workflow, after `check`

- For: both jobs belong to the run that the push started, so they use the same commit. The run page shows `check`, then `deploy`.
- Against: releases cannot be switched off from the Actions page without switching off the checks too. Every pull request run shows a skipped `deploy` job.

### B. A separate workflow, started by `workflow_run` when CI succeeds

- For: CI does not change, and releases can be switched off on their own.
- Against: a second run. It checks out the latest commit on `main` unless it is told to use the one CI checked. Its branch filter compares names only, so a pull request from a fork's `main` branch matches it.

### C. A separate workflow that calls CI as a reusable workflow

- For: one run, with the release in a file of its own.
- Against: two files, and CI loses its own push trigger.

Where the ARM64 images are built:

### D. A GitHub-hosted ARM64 runner

- For: a native build, with the same commands as on an Apple silicon Mac.
- Against: the checks run on x86 and the images on ARM64, so a problem specific to ARM64 shows only in the release.

### E. An x86 runner, with QEMU emulation

- For: the most common setup.
- Against: every build step is emulated, which is several times slower, and two more actions are needed.

What happens to a merge while a release runs:

### F. GitHub's default queue

One release runs and one waits. A newer merge replaces the waiting one.

- For: the latest commit goes out sooner, and it contains the replaced commit's changes. Its migration task applies every pending migration.
- Against: the replaced commit never has a release of its own.

### G. `queue: max`

Up to 100 releases wait, and each merge is released in order.

- For: a failure points to exactly one commit.
- Against: the latest commit waits behind every older release.

## Decision

Options A, D and F.

- `ci.yml` gets a `deploy` job. It needs `check`, and runs only when the event is a push to `main`. It runs on `ubuntu-24.04-arm`, references the `demo` environment (ADR 0027), and is the only job in `ci.yml` with `id-token: write`. The job of the review workflow also has that permission, for its own action, but the role does not trust its token, which names no environment (ADR 0027). Its concurrency group is `demo`, with `cancel-in-progress: false`, so a running release is never stopped between the migration and the service update.
- The job builds both images tagged with the commit (ADR 0020), and only then gets credentials from the role. It pushes the images, runs `cdk deploy --exclusively` for `JobTrackerMigration`, runs the migration task, and stops unless its exit code is `0`. Then it runs `cdk deploy --exclusively` for `JobTrackerService`.
- Both `cdk deploy` commands use `--require-approval never`. The workflow has no terminal to confirm a change to IAM or to a security group, and such a change has already been reviewed in its pull request.
- It then checks the release, and fails unless:
  - the service's primary deployment is `COMPLETED` and uses the new task definition;
  - the running task's image ends with the commit, and its digest is the one ECR holds for that tag;
  - `/health` answers 200 over HTTPS.
- After a failure, a last step prints the tag of the image the service runs, what `/health` answers, and the service's latest events.
- Anyone signed in to GitHub can read the run's log, so:
  - the AWS account ID is masked;
  - the containers' logs are not printed, because Prisma names the database host and a failed constraint can print row values. The run gives the migration task's exit code and stop reason, and the command that reads its logs;
  - the load balancer's address is replaced in the output of `cdk deploy`, because the certificate it presents names the app's address.
- The actions are pinned to a major version, such as `@v6`, as in the other workflows.
- The README keeps the manual release steps, for when the workflow cannot run.

## Consequences

- A failing check skips the release. A failing migration stops it before the service is updated, and the running version keeps serving.
- After a rollback, `/health` answers 200 from the previous version, so the job checks the image first.
- A release from a computer is outside the concurrency group, and must not run at the same time as the workflow.
- With `--exclusively`, the workflow never creates or changes the other stacks. After the database stack is removed, the app is brought back with the manual steps.
- A new load balancer answers at the app's address only once the DNS record points to it, so the first release, and any release that creates the service stack again, is done by hand.
- A merged change to IAM or to a security group is deployed without a prompt.
- Why a migration or the app failed is read from a computer, with `aws logs tail`, not in the run.
- A new release of an action within its major version is used without a review.
- Once the demo is removed, every push to `main` fails at the deploy job until the job is changed. The `check` job is not affected.

## Amendment, 29 December 2026: the release checks the import worker too

`JobTrackerService` now holds two services: the app, `tracker`, and the import worker, `tracker-import-worker` (ADR 0042). The release checked only the first. A worker that does not run leaves the app healthy, so a release could end well without it.

"Check the release" now reads both services, one after the other:

- It fails at once when there is no active service of that name, when its task definition does not use the commit's image, when its rollout is `FAILED`, or when a running task uses another task definition or another image.
- It waits 15 seconds and reads the service again while its rollout is not `COMPLETED`, while it has no running task, and while a task is not yet `RUNNING`. The worker's task must also be `HEALTHY`.
- The app's container has no health check, so Amazon ECS reports the health of its task as `UNKNOWN` (Amazon ECS API Reference, `Container`). The check of the app stays `/health`.
- It waits up to 15 minutes, counted from the start of the step, for both services together. This replaces `aws ecs wait services-stable`, which read only the app and gave up after 10 minutes.

Why 15 minutes: ECS marks a rollout as `FAILED` only after three failed tasks. For a worker that cannot start, that should take 7 to 8 minutes, by the times of its health check, and it took 9 in the report that ADR 0042 cites. The limit is longer than both, so a release with such a worker ends with `FAILED`, which says what happened, and not at the limit.

Three other parts of the `deploy` job changed on the same day:

- Before it pushes the images, it compares the stacks deployed by hand with the code, and stops when one of them differs (ADR 0043).
- It installs the packages of `infra/` before it gets credentials from the role, not after (ADR 0043).
- After a failure, the last step shows the image and the latest events of both services. It is skipped when the comparison of the stacks is what stopped the release, because nothing has changed.

Consequences of the amendment:

- A release whose worker does not run now fails, and says why. The step takes nothing back: the version stays deployed, and the app keeps serving. When it is the update of `JobTrackerService` that fails, CloudFormation takes that update back, as before (ADR 0042).
- A release whose worker is slow to start takes as long as the worker does, up to the limit.
- A healthy worker has reached the database and the queue. The check does not prove that it can read a file from S3 (ADR 0042).
