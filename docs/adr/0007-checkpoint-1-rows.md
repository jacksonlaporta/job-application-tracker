# ADR 0007: The Checkpoint 1 rows are removed by resetting the local database

- Status: Accepted
- Date: 28 November 2026

## Context

ADR 0006 gives every application a required owner. The `applications` table already has rows from Checkpoint 1.

PostgreSQL refuses to add a required column with no default to a table that has rows, because the existing rows would have no value for it.

The Checkpoint 1 rows are fictional, were created by hand during development, and exist only in my local database. Checkpoint 1 had no accounts, so no owner was ever recorded for them.

The brief asks for a documented treatment of the existing rows, and its completion checklist asks for it to be verified.

## Options

### A. Start clean

The README says to reset the local database with `npx prisma migrate reset` before the ownership migration is applied. The migration adds the owner column as required, in one step.

- For: one migration and no script. It takes little time.
- Against: the rows are lost. It skips the backfill pattern a production database would need.

### B. Keep the rows

A first migration adds the owner column as optional. A script assigns every existing row to one account chosen explicitly. A second migration makes the column required.

- For: no data is lost. It is the answer for a production database.
- Against: two migrations and a script. With ADR 0006, the chosen account must have signed in once, so that its `users` row exists before the script runs.

## Decision

Option A. The rows are fictional, and no one else has a copy of the database.

Option B is the approach for a production database.

## Consequences

- The ownership migration contains no `DELETE`. On a database that still has rows, it fails instead of removing data.
- `prisma migrate reset` deletes every table in the local database, including any accounts and sessions created while testing.
- The treatment is verified from a clean clone, following the README. pgAdmin shows the `applications` table empty, with the owner column required and a foreign key to `users`, and `npx prisma migrate status` reports no pending migration. Then accounts A and B each create one application, and pgAdmin shows every row with the right owner.
