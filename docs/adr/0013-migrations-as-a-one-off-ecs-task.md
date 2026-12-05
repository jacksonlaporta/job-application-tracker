# ADR 0013: The Prisma migrations run as a one-off ECS task, from their own image target

- Status: Accepted
- Date: 5 December 2026

## Context

The requirements ask for the Prisma migrations to run as a separate deployment step, with when it happens written down.

The app runs as an ECS Fargate service. The database is Amazon RDS for PostgreSQL, in subnets with no route to the internet, so only resources in the same VPC can reach it (ADR 0015).

The app image is built with Next.js's `standalone` output, which holds only the files the server needs at runtime: it has no Prisma CLI, no `prisma7.config.ts` and no `prisma/migrations` folder.

`prisma migrate deploy` applies the committed migrations that are not yet applied, records them in the `_prisma_migrations` table, and exits with an error if one fails. It does not create migrations or run seed scripts (Prisma ORM 7 CLI reference, `migrate deploy`).

## Options

### A. A one-off ECS task, from a second image target

- For: a step of its own, run once per release, at a moment chosen by whoever deploys. It runs inside the VPC, so it reaches the database without opening it to the internet. Its logs go to CloudWatch like the app's.
- Against: a second image to build and push for each release, and a task definition of its own.

### B. At container start, before the server

- For: no extra image or step.
- Against: it is not a separate step. It runs every time a task starts, including when ECS replaces a task or rolls back to an older image, and several tasks starting together run it at the same time.

### C. From my computer

- For: no extra image.
- Against: the database has no internet route, so my computer cannot reach it without a bastion host or a tunnel. The migration would also depend on one machine.

## Decision

Option A.

- The `Dockerfile` has two targets built from the same source: `runner`, the app, and `migrate`, which holds the Prisma CLI, `prisma7.config.ts` and the `prisma/` folder, and runs `prisma migrate deploy`.
- Both images are tagged with the same Git commit.
- A release runs in this order: build and push both images, run the `migrate` image once as an ECS task and wait for it to finish successfully, then update the service to the new `runner` image.
- Locally, the `migrate` image runs with `docker run` against the Compose database.

## Consequences

- If the migration task fails, the service is not updated, and the running version keeps serving.
- Rolling the service back to an earlier image does not undo a migration. Each migration must leave the database usable by the version that was running before it.
- The migration task needs the database credentials, like the app. How it receives them is decided with the app's database URL.
- The README documents the migration step and where it sits in a release.
