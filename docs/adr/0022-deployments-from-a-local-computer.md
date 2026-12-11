# ADR 0022: Checkpoint 3 is deployed from a local computer

- Status: Replaced by ADR 0028 on 11 December 2026. It applied to Checkpoint 3 only
- Date: 7 December 2026

## Context

A release has several steps: build and push two images, run the migrations, and update the service (ADR 0013, ADR 0020). They need permission to change the AWS account.

GitHub Actions already runs the checks on each pull request. It has no access to AWS.

## Options

### A. From a local computer

The steps run in a terminal, with an AWS CLI profile.

- For: nothing to add. Each step can be watched, which helps while a release is made to fail on purpose. The images are built on ARM64 without emulation (ADR 0014).
- Against: the order of the steps depends on the person following them.

### B. From GitHub Actions

A workflow gets temporary AWS credentials through OpenID Connect (OIDC).

- For: every release runs the same steps in the same order, and leaves a record.
- Against: an IAM role that trusts GitHub and a workflow that can change the account, both to be written and reviewed. The workflow would have to build ARM64 images. The requirements do not ask for it.

## Decision

Option A, for Checkpoint 3 only. Option B is considered again at the end of the checkpoint.

## Consequences

- The README lists the steps of a release in order, with the check that ends each one.
- GitHub holds no AWS credentials.
