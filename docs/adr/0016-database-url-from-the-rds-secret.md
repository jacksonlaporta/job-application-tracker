# ADR 0016: The deployed app builds its database URL from the keys of the RDS secret

- Status: Accepted
- Date: 5 December 2026

## Context

The app and the Prisma CLI both connect with one connection string, `DATABASE_URL`: the app in `app/lib/prisma.ts`, the CLI through `prisma7.config.ts`, which the migration image runs (ADR 0013). Locally, `DATABASE_URL` comes from `.env`.

The requirements ask for the database credentials to be injected at runtime. The deployed database is Amazon RDS for PostgreSQL (ADR 0015). Its password is generated when the stack is created and stored in AWS Secrets Manager as JSON, with separate keys: `engine`, `host`, `username`, `password`, `dbname` and `port` (AWS Secrets Manager User Guide, "JSON structure of AWS Secrets Manager secrets").

Amazon ECS copies secret values into a container's environment variables when a task starts, one JSON key per variable, or the whole JSON text when no key is named (Amazon ECS Developer Guide, "Pass Secrets Manager secrets through Amazon ECS environment variables"). ECS cannot join several keys into one value, so nothing in AWS provides a ready-made `DATABASE_URL`.

A password can contain characters that have a meaning in a URL, such as `@`, `:` or `/`. Inside a connection string they must be percent-encoded.

## Options

### A. Separate variables, joined into a URL by one function in the code

- For: the password exists only in the secret that AWS created, and nobody copies it. Locally, `DATABASE_URL` keeps working.
- Against: a small code change, used by both the app and `prisma7.config.ts`, which must be in the image before the first deployment.

### B. A second secret, made by hand, with the whole URL

- For: no code change: ECS passes the secret as `DATABASE_URL`.
- Against: the password is copied by hand, through a terminal, into a second secret, and the copy goes stale if the database password changes. The deployment gains a manual step.

### C. A start-up script in the image that builds the URL

- For: no change to the app's code.
- Against: both images need the script, and encoding a password correctly in a shell script is error-prone.

## Decision

Option A.

- The ECS task definitions of the app and of the migration task receive the host, port, user name, password and database name as separate environment variables, each taken from one key of the RDS secret.
- One function builds the connection string. When `DATABASE_URL` is set, it returns it unchanged. Otherwise it joins the separate variables, with the password percent-encoded.
- `app/lib/prisma.ts` and `prisma7.config.ts` both use that function, so the app and the migrations always connect the same way.

## Consequences

- Local development, the integration tests and CI keep using `DATABASE_URL`, unchanged.
- The Prisma CLI loads `prisma7.config.ts`, and with it the shared function, outside Next.js: during `npm ci`, which runs `prisma generate`, and in the migration image. The function cannot depend on Next.js-only modules, and must not fail when no database variable is set, because `next build` and `prisma generate` run without one.
- The `Dockerfile` copies the file that holds the function into the dependencies stage, before `npm ci`.
- The ECS task execution role needs permission to read the RDS secret.
