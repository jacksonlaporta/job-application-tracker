# ADR 0012: The integration tests run on their own PostgreSQL container, with the data in memory

- Status: Accepted
- Date: 5 December 2026

## Context

The integration tests delete every user before each test, so they must never run against the development database. The requirements ask for the integration tests to run on a disposable database whose credentials reach only that database.

Until now, the tests used a `tracker_test` database on the same PostgreSQL server as the app, created by hand with `createdb`. `TEST_DATABASE_URL` signed in as `tracker`, the user named by `POSTGRES_USER`. The PostgreSQL image creates that user "with superuser power" (Docker Hub, [`postgres` image](https://hub.docker.com/_/postgres), `POSTGRES_USER`), so the test credentials could also connect to the development database and change it. The only safeguard was the check in `jest.integration.global-setup.ts` that `TEST_DATABASE_URL` differs from `DATABASE_URL`.

## Options

### A. A second PostgreSQL service in `compose.yaml`, with its data in memory

- For: the test credentials belong to a server that holds only the test database, so they cannot reach the development data however they are used. The data lives in `tmpfs`, a filesystem held in memory, so the database starts empty every time the container starts and needs no `createdb` step.
- Against: a second container runs while developing, and it uses some memory.

### B. The same server, with a second role that can connect only to `tracker_test`

- For: one container.
- Against: the role and its grants are set up by hand with SQL, and they must be repeated after every reset of the data volume. The superuser `tracker` still exists on the same server, and the separation holds only as long as the grants are correct. The test data stays between runs.

## Decision

Option A.

- `compose.yaml` has a second service for the integration tests, with the `postgres:18` image, its own user, password and database name, and a port on the host different from the development database's.
- Its data directory is a `tmpfs` mount at `/var/lib/postgresql`, the path that the image's documentation gives for version 18 and later.
- The service has no Compose profile: `docker compose up -d` starts both databases, and `docker compose down` stops both.
- `TEST_DATABASE_URL` points at this service, with its own credentials.

## Consequences

- The test database is empty each time its container starts. The integration tests already apply the migrations with `npx prisma migrate deploy` before they run, so no manual step is needed.
- `docker compose down -v` no longer affects the integration tests, and the README no longer needs a `createdb` step.
- The `tracker_test` database left on the development server is dropped, so nothing depends on it.
- The check that `TEST_DATABASE_URL` differs from `DATABASE_URL` stays as a second safeguard.
- The CI workflow already follows the same rule: its PostgreSQL service is a new container for each job, holds only the test database, and is removed when the job ends.
