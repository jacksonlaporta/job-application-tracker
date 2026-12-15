# ADR 0005: The Cognito user pool is defined with AWS CDK

- Status: Accepted
- Date: 17 November 2026

## Context

Checkpoint 2 needs a user pool, an app client and the managed login pages. This is the first AWS resource of the project.

The project plans infrastructure as code with CDK: for Cognito first, and later for ECS in Checkpoint 3. The Amazon Cognito documentation gives the same direction: the console for a test environment, and CloudFormation or CDK for production.

The project has a rule of setting nothing global on my machine.

## Options

### A. The console, with every setting written down

- For: no tooling, and no AWS credentials on the computer.
- Against: the settings live in a document that can drift from what is deployed. Checkpoint 3 needs CDK anyway.

### B. AWS CDK from the start

- For: the pool can be read, reviewed and created again from the repository. Each change goes through a pull request and through `cdk diff`. The same tool defines the ECS deployment later.
- Against: more tooling, credentials on the computer, and a set of resources that CDK creates in the account before the first deployment.

## Decision

Option B.

- A CDK app in TypeScript in its own folder, `infra/`, with its own `package.json`. The Next.js project does not depend on it.
- The CDK command line is a development dependency of `infra/`, run with `npx`. Nothing is installed globally with npm.
- Credentials come from `aws login --profile tracker`: short-lived credentials from the console sign-in. No access key is created.
- `cdk diff` is read before every `cdk deploy`.
- The client secret is not a stack output. It is read once with the AWS CLI and copied to `.env`.
- The infrastructure code is written by the assistant and reviewed by me, line by line.

## Consequences

- The profile is written to `~/.aws/config`, outside the project. It is a named profile, not the default one, so no command uses the account unless it names the profile. This is the one exception to the rule of setting nothing global, and it holds no long-lived secret.
- Two settings of the pool cannot be changed after it is created: signing in with the email address, and the letter case of the address. Changing either means a new pool, with new identifiers for the same people, and the owner column of the applications would point at users who no longer exist.
- `cdk destroy` deletes the pool and its users. That suits a development environment and would be wrong in production.
- The root project leaves `infra/` out of its type check, its lint and its tests, because that folder has its own dependencies.
- Checkpoint 3 adds its stacks next to this one.

## Confirmed

- The Checkpoint 2 brief, added on 18 November 2026, reuses the Cognito stack in `infra/`.
- The exception for `~/.aws/config`: every deployment since Checkpoint 3 uses the named profile, and no other global setting was added.
