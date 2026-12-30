# ADR 0027: GitHub Actions reaches AWS through OIDC, with a role that only the `demo` environment can use

- Status: Accepted. The subject gained the owner's and the repository's IDs on 11 December 2026, and the role gained the import worker's service on 29 December 2026: see the amendments at the end
- Date: 11 December 2026

## Context

The requirements ask for releases to run from GitHub Actions, with AWS access given only to the deploy job, through a scoped AWS role and OpenID Connect (OIDC).

With OIDC, no AWS key is stored in GitHub. A job asks GitHub for a signed token that describes it. AWS checks the signature with an OIDC identity provider registered in the account, compares the token's claims with the role's trust policy, and returns credentials that expire. The claim that names the job is `sub`: `repo:<owner>/<repository>:environment:<name>` when the job references a GitHub environment, and `repo:<owner>/<repository>:ref:refs/heads/<branch>` only when it references none (GitHub Docs, "OpenID Connect reference").

A release pushes two images to ECR, deploys two CDK stacks, runs the migration task and checks the service (ADR 0013, ADR 0020). `cdk deploy` does not act with the caller's own permissions: it assumes roles that `cdk bootstrap` created, and CloudFormation applies the changes with its execution role, which has `AdministratorAccess` by default (AWS CDK Developer Guide, "Bootstrapping").

The repository is public, and any signed-in GitHub user can read its workflow logs. GitHub masks secrets in them. `aws-actions/configure-aws-credentials` does not mask the AWS account ID unless asked to.

## Options

Which jobs the role trusts:

### A. Jobs in a GitHub environment, `demo`

- For: the environment's secrets reach only jobs that reference it, and GitHub lets only `main` deploy to it. AWS accepts only tokens from that environment. Both checks sit outside the workflow files.
- Against: an environment to create and keep in the repository settings.

### B. Jobs on the `main` branch

- For: nothing to create in GitHub.
- Against: any job, in any workflow, that runs on `main` with `id-token: write` can assume the role. The workflow files are the only check.

Where the role is defined, and what it may do:

### C. A CDK stack, with only what a release needs

- For: reviewed like the other stacks, and removed with `cdk destroy`.
- Against: when the workflow needs a new AWS call, the role has to change first.

### D. The same role, made by hand in the IAM console

- For: no code.
- Against: nothing in the repository records it, and `cdk destroy` does not remove it.

### E. A CDK stack, with the `PowerUserAccess` managed policy

- For: the least code.
- Against: the job could read every secret and delete any resource outside IAM directly.

## Decision

Options A and C.

- A stack, `JobTrackerGitHubAccess`, holds the OIDC provider for `https://token.actions.githubusercontent.com`, with the audience `sts.amazonaws.com`, created with `OidcProviderNative`, which uses CloudFormation's own resource and needs no thumbprint. It also holds the role.
- The trust policy requires, with `StringEquals`, `aud` to be `sts.amazonaws.com` and `sub` to be `repo:<owner>/<repository>:environment:demo`.
- The `demo` environment in GitHub allows only `main`, and holds two secrets: the role's ARN and the app's address.
- The role may:
  - assume the CDK deploy, file-publishing and lookup roles;
  - push images to the `tracker` and `tracker-migrate` repositories, and read them;
  - read the outputs of `JobTrackerMigration`;
  - run the `tracker-migrate` task definition in the `tracker` cluster, and pass its roles to ECS;
  - describe the `tracker` service, its tasks and its task definitions;
  - read the log groups `/tracker/migrate` and `/tracker/app`.
- The stack is deployed from a computer, with an AWS CLI profile. The workflow cannot create the role it signs in with.

## Consequences

- GitHub holds no AWS key. The credentials expire after one hour by default.
- Pull requests, and jobs that do not reference `demo`, cannot assume the role.
- Through the CDK deploy role, the workflow can change anything CloudFormation can. The trust policy limits who can do that. A narrower CloudFormation execution policy, set with `cdk bootstrap`, would limit what; it is not set here.
- The role's ARN and the address are secrets, and the workflow sets `mask-aws-account-id`, so the public logs show neither the address nor the account ID.
- An AWS account holds one OIDC provider per address. Removing this stack removes GitHub's provider for the whole account.
- Removing the demo includes this stack and the `demo` environment's secrets.
- Local development does not change. The AWS CLI profile used from the computer keeps its own permissions.

## Amendment, 11 December 2026: the subject includes the owner's and the repository's IDs

The first release failed when it asked AWS for credentials, with `Not authorized to perform sts:AssumeRoleWithWebIdentity`. CloudTrail recorded the subject that GitHub had sent: `repo:jacksonlaporta@8368853/job-application-tracker@1455812727:environment:demo`. Repositories created after 15 July 2026 get an immutable subject, with the numeric ID of the owner and of the repository after their names (GitHub Docs, "OpenID Connect reference", "Immutable subject claims"). The documentation describes no way back to the format without IDs for these repositories, and asks for trust policies that match the format the repository uses.

Two ways to give the stack the IDs:

- One string, `gitHubRepository: "<owner>@<owner ID>/<repository>@<repository ID>"`. For: one line changes. Against: a property named after the repository holds more than its name.
- The IDs as their own properties. For: each value says what it is. Against: the stack's interface changes.

Decision: the IDs as their own properties. The stack takes `gitHubRepository` (`<owner>/<repository>`), `gitHubOwnerId` and `gitHubRepositoryId`, and the trust policy requires, still with `StringEquals`, `sub` to be `repo:<owner>@<owner ID>/<repository>@<repository ID>:environment:demo`.

- An account or a repository deleted and created again under the same name gets new IDs, so it cannot use the role.
- The IDs are public: GitHub's API returns them for any public repository, as `owner.id` and `id`. They are not secrets, so they stay in the code, where the trust policy is reviewed.
- A fork, or this repository after a transfer to another owner, sets its own IDs and deploys the stack again.

## Amendment, 29 December 2026: the role describes the import worker's service

Each release now checks the import worker too (ADR 0028, amendment of 29 December 2026). The role could describe only the `tracker` service, so `ecs:DescribeServices` now covers `tracker-import-worker` as well. Nothing else was missing: the role could already list and describe the tasks of the `tracker` cluster, and read the task definitions.

The comparison of the stacks at the start of a release needs no new permission: the role assumes CDK's lookup role, which reads the templates (ADR 0043).
