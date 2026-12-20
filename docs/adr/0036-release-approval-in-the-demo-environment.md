# ADR 0036: A release waits for the author's approval in the `demo` environment

- Status: Accepted
- Date: 19 December 2026

## Context

A merge to `main` starts a release. Once `check` has passed for the merged commit, the `deploy` job of `ci.yml` applies the pending migrations to the deployed database and replaces the running version (ADR 0013, ADR 0028). Until now nothing stood between the merge and that job, so merging a pull request was also the decision to release it.

ADR 0035 changes who writes the code. Claude Code writes the changes, and the author's review of the pull request is the check on them. A merge answers whether a change is right. Whether it goes out now is a second question, and what a migration has removed stays removed.

The `deploy` job already names the `demo` environment, the only one that the AWS role trusts (ADR 0027). A GitHub environment can have required reviewers: a job that names it does not run, and cannot read the environment's secrets, until one of them approves it (GitHub Docs, "Deployments and environments").

## Options

### A. A merge releases with no further step

- For: one decision, and no release waits.
- Against: the review of a pull request is the only stop before the deployed database and the running version change. A merge made to accept a change also releases it at once.

### B. A required reviewer on the `demo` environment

- For: a setting in GitHub, with no change to the workflow. Before the approval the job has built nothing, and has no access to the environment's secrets, the role's ARN among them. The run keeps who approved each release, and when.
- Against: one more step after every merge, also when the merge changes only documents. With one maintainer, the person who approves is the person who merged.

## Decision

Option B.

- The `demo` environment has one required reviewer, the author.
- "Prevent self-review" stays off. The repository has one maintainer, so the author approves the release that follows the author's own merge.
- After `check` passes, the `deploy` job waits. The author opens the run, selects "Review deployments", and approves or rejects the release.
- `ci.yml` does not change: the job already names the environment (ADR 0028).

## Consequences

- A change passes three decisions of the author: the issue, the pull request and the release (ADR 0035).
- Every merge to `main` ends in a run that waits, also a merge that changes only documents. Until the approval, the previous version keeps serving and the database stays as it is.
- A rejected release fails its run and changes nothing in AWS. Its commit stays on `main`, so the next approved release contains it, and that release's migration task applies every pending migration.
- When more than one release waits, approving an older one would release an older commit after a newer one. The newest contains the changes of the others, so it is the one to approve, and the others are rejected.
- The approval is the author's own. It separates two decisions and leaves a record, and it is not a second person's review.
- GitHub's documentation does not say how a job that waits for an approval counts in the concurrency group of ADR 0028, and this has not been tried here.
- The setting lives in GitHub, outside the repository, so no pull request shows a change to it. The README has the steps to set it.
