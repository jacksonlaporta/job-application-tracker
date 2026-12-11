# ADR 0020: The images are pushed to Amazon ECR, tagged with the Git commit

- Status: Accepted. The tag became the full commit hash on 11 December 2026: see the amendment at the end
- Date: 7 December 2026

## Context

The requirements ask for the image in Amazon ECR, tagged with the Git commit. A failed release must be traceable: which commit was running before it, and which one after the rollback.

Each release has two images, built from the same source and tagged with the same commit: `tracker`, the app, and `tracker-migrate`, the migrations (ADR 0013). Both are built for ARM64 (ADR 0014).

Pull requests are squash merged, which creates a new commit on `main`. The commits of the branch never reach `main`.

## Options

### A. Build and push the images, then pass the tag to CDK

- For: the tag is the commit, so the ECS console shows which commit is running. The image that was tested is the one that is deployed.
- Against: building and pushing are steps of their own, before the deployment.

### B. Let CDK build and push the images

CDK's `ContainerImage.fromAsset` builds the image during the deployment.

- For: one command builds, pushes and deploys.
- Against: the tag is a hash of the files, so it does not name a commit.

## Decision

Option A.

- Two ECR repositories, `tracker` and `tracker-migrate`, because two images with the same tag cannot share one.
- The repositories are in a CDK stack of their own, so that they exist before anything runs an image.
- The tag is the short hash of the commit, passed to `cdk deploy`.
- The image of the demo is built from `main`, after the pull request is merged.

## Consequences

- If a tag is not in ECR, the tasks that use it cannot start. Both images are pushed before the deployment.
- Every `cdk` command builds the templates of all the stacks, so the commands for the other stacks must work without a tag.
- Removing the stack deletes the repositories with the images in them. CDK keeps a repository by default, so the stack says otherwise.

## Amendment, 11 December 2026: the full commit hash

Releases run from GitHub Actions (ADR 0028), which gives the commit as its full 40-character hash, `github.sha`. Both images are now tagged with that full hash instead of the short one.

A short hash has at least 7 characters, and Git makes it longer when 7 would be ambiguous in that clone, so two machines could shorten the same commit differently (Git documentation, `git rev-parse --short`). The full hash is the same string in GitHub Actions, in ECR and in the running task, so the release can check the running task's image by comparing equal strings.

- The workflow uses `$GITHUB_SHA`. The manual steps use `git rev-parse HEAD`.
- The `ImageTag` parameters accept 7 to 40 characters, so images tagged before this amendment can still be deployed with their short tags.
