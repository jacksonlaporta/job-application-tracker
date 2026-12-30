# ADR 0043: A release stops when a stack deployed by hand differs from the code

- Status: Accepted
- Date: 29 December 2026

## Context

The CDK app has eight stacks. A release deploys two of them, `JobTrackerMigration` and `JobTrackerService` (ADR 0028). The other six are deployed from a computer: `JobTrackerAuth`, `JobTrackerCertificate`, `JobTrackerImages`, `JobTrackerGitHubAccess`, `JobTrackerImports` and `JobTrackerData`. When a merged change touches one of these six, someone has to deploy it before the release is approved. Until now only the README and the pull request said so.

That was missed twice in one week:

- On 23 December 2026, a release was approved before `JobTrackerImports` existed. The migration had already run when the deployment of `JobTrackerService` ended with `Stack with id JobTrackerImports does not exist`.
- On 29 December 2026, a release was approved before the same stack published the queue's address. It failed about 7 minutes in, after the migration, with the update of the app begun and then taken back.

Both times the previous version kept serving, and the same run succeeded once the stack was deployed. A missed deployment does not always show itself so clearly. After a change of the app's address, a release would deploy the app while Cognito and the bucket's CORS rule still named the old address, and none of the release's checks would say that sign-in and uploads do not work.

The role that a release uses trusts only the `demo` environment (ADR 0027), and a job reaches that environment only after the approval (ADR 0036). So nothing can ask AWS about the stacks before the approval: the earliest place is the start of the `deploy` job.

## Options

### A. The start of the `deploy` job compares the stacks deployed by hand with the code

- For: it stops before anything changes in AWS, and names the stack and the command. It covers all six stacks, and a new one with nothing to add. The release role can already assume CDK's lookup role, which reads the templates, so it needs no new permission.
- Against: each release takes about 20 seconds more. It comes after the approval, so the release has to be approved again once the stack is deployed. It relies on the wording of a line that `cdk diff` prints.

### B. The release also deploys `JobTrackerImports`

- For: it would have avoided both failures, with nothing to remember.
- Against: the other five stacks stay as they were. A change to the bucket or to the queue would go out with no `cdk diff` read first, and a release would deploy three stacks, not the two of ADR 0028.

### C. Only the written order, in the README and in the pull request

- For: nothing to build.
- Against: it is what was missed twice.

## Decision

Option A. The step is "Check the stacks deployed by hand", in the `deploy` job of `ci.yml`. It runs right after the job gets its credentials, and before the images are pushed.

- It takes the names from `cdk list`, and leaves out `JobTrackerMigration` and `JobTrackerService`, which the release deploys itself.
- For each of the others, it runs `cdk diff --exclusively --method=template`, which compares the deployed template with the one that the code produces, and creates no change set.
- It does not pass `--fail`. Without that option, in the installed CDK, a difference ends with code 0 and only an error ends with code 1, so the step can tell them apart.
- It reads the difference in the line `Number of stacks with differences`. The header `Stack <name>` is no sign of one, because it also appears when only CDK's own metadata changed.
- It compares every stack before it stops, so one message names all those to deploy. The message gives the command to run from an up-to-date `main`, and says to select "Re-run failed jobs" in the same run and to approve it again.
- When CDK fails, the step stops at once and shows CDK's error. When the count line is missing, it stops and says so.
- It never prints a difference. Anyone signed in to GitHub can read the log, and a template can hold a previous address of the app, which GitHub does not hide.
- `npm ci` for `infra/` now runs before the job gets its credentials, so the packages' install scripts no longer have AWS credentials in their environment.
- When this step stops the release, the last step of the job, which shows what runs, is skipped, because nothing has changed.

## Consequences

- After a missed deployment, the release should stop about a minute and a half in, with only the images built, and it needs a second approval. The registry, the database and the running version stay as they were.
- The step comes after the images are built, not before, because the job gets its credentials only once they are (ADR 0028).
- A new stack is compared from its first release, unless its name is added to the two that are left out.
- An update of `aws-cdk-lib` can change the template of a stack that nobody touched. The release then stops until that stack is deployed.
- A run of an older commit stops once one of the six stacks has changed. The newest commit's release is the one to approve (ADR 0036).
- After `JobTrackerData` is removed, every release stops here, until a release by hand creates it again.
- The step compares templates. It sees neither a change made in the AWS console nor the state of a stack.
- If a later version of CDK words the count line in another way, every release stops until the step is corrected. It does not pass by mistake.
- Deploying these stacks stays a person's task, before the approval. The step only notices when it is missing.
