# ADR 0023: The real address and the AWS account ID stay out of the repository

- Status: Accepted
- Date: 7 December 2026

## Context

The repository is public, and it does not name the domain of the deployed app (ADR 0011). CDK still needs the real address, for the certificate, the Cognito URLs and the app's `APP_URL`.

CDK also writes to the repository by itself. When it looks something up in the AWS account, it saves the answer in `cdk.context.json`, a file that "must be committed to source control" according to the AWS CDK Developer Guide ("Context values and the AWS CDK"). Creating the VPC looks up the Availability Zones, and CDK saves them under a key that contains the account ID.

## Options

For the address:

### A. A variable in `infra/.env`

- For: the same pattern as the app's own `.env`. It is written once, and Git already ignores the file.
- Against: every `cdk` command needs the file, even for a stack that does not use the address.

### B. An option on every `cdk` command

`-c domainName=...` passes the address on the command line.

- For: no file holds it.
- Against: it has to be typed for every command, and it stays in the shell history.

### C. A parameter in AWS Systems Manager Parameter Store

`valueFromLookup` reads the parameter from the account.

- For: the value lives in AWS, so every computer reads the same one.
- Against: it is a lookup, so CDK saves the address in `cdk.context.json`.

## Decision

Option A, and Git ignores `infra/cdk.context.json`.

- `infra/.env` holds `APP_DOMAIN`, the address without `https://`. `infra/.env.example` is committed, with `jobs.example.com`.
- `infra/bin/infra.ts` stops with an error when `APP_DOMAIN` is missing.

## Consequences

- The README's Cognito setup includes the step that creates `infra/.env`. For local sign-in, a copy of `infra/.env.example` is enough.
- The certificate stack must not be deployed with the example address. `example.com` is reserved for documentation, so the certificate would never be issued.
- CDK looks up the Availability Zones again in each new clone of the repository. Committing the file protects against a lookup that changes between deployments; here it would hold only the list of zones.
- The output of the `cdk` commands can contain the address and the account ID, so it is not pasted into pull requests.
- The address itself is not secret. Public certificates are recorded in public certificate transparency logs. What stays private is the link between that address and this repository.
