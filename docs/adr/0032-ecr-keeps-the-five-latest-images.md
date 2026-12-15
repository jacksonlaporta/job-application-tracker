# ADR 0032: Each ECR repository keeps its five most recently pushed images

- Status: Accepted
- Date: 15 December 2026

## Context

Every release pushes two images, `tracker` and `tracker-migrate`, tagged with the commit (ADR 0020). Nothing removes them, so both repositories grow by one image per release, and only the image the service runs is used again.

The image the service runs must stay in ECR. When ECS starts a new task, to replace one or to roll back a failed release, it pulls that image again. If the tag is missing, the task cannot start (ADR 0020).

A release pushes its images before the migration and the service update (ADR 0028), so a failed release leaves images that are newer than the one the service runs.

## Options

### A. No rule: remove old images by hand

- For: nothing to add.
- Against: the repositories keep growing until someone remembers, and removing by hand can take the image that is running.

### B. A lifecycle rule by age

ECR expires every image pushed more than a given number of days ago.

- For: one rule, easy to read.
- Against: the rule does not know which image the service runs. Without a release in that time, the running image expires, and the next task that starts fails.

### C. A lifecycle rule by count

ECR keeps the given number of most recently pushed images, tagged or not, and expires the rest.

- For: the running image is among the newest ones, however long the time between releases.
- Against: failed releases push newer images. After enough failed releases in a row, the running image is no longer among the newest ones and expires.

## Decision

Option C, keeping five images, in both repositories.

- `infra/lib/images-stack.ts` gives `tracker` and `tracker-migrate` the same rule: any tag status, at most five images.
- The rule covers untagged images too. Releasing a commit again by hand pushes the same tag again, which leaves the earlier image without a tag.

## Consequences

- Five images hold the running one, the one before it, and three failed releases in a row. After a fourth failed release in a row, the one before the running image expires. After a fifth, the running image itself expires.
- An image older than the five can be released again only by building it again from its commit, and the new image has a new digest.
- ECR does not expire images straight away: images that meet the rule can take up to 24 hours to go (Amazon ECR User Guide, "Automate the cleanup of images by using lifecycle policies in Amazon ECR").
- The release workflow does not deploy `JobTrackerImages`. A change to the rule is deployed from a computer with `npx cdk deploy JobTrackerImages`.
