# ADR 0002: Prisma ORM 7 for data access and migrations

- Status: Accepted
- Date: 16 November 2026

## Context

The brief allows plain SQL or an ORM, and asks for a migration that creates the table from an empty database.

I chose Prisma over plain SQL and over a traditional ORM for the reasons in the "Why Prisma ORM" section of the [Prisma ORM 7 documentation](https://www.prisma.io/docs/orm/v7). Raw SQL "gives full control but is error-prone and lacks type safety". Traditional ORMs "abstract too much, leading to the object-relational impedance mismatch and performance pitfalls like the n+1 problem". Prisma returns "plain JavaScript objects" from a type-safe client generated from one schema, and Prisma Migrate writes the SQL migration the brief asks for from that same schema.

When the project started, `npm install prisma` installed Prisma ORM 8, which was a release candidate. Version 7 was the latest stable release.

## Options

### Prisma ORM 8, the release candidate

I tried it first: installed it with `prisma orm init`, wrote the contract and emitted it.

- For: it is where Prisma is going, and what a plain `npm install prisma` gives.
- Against: its API and its commands differ from version 7. The documentation for using it with Next.js was thin. The set-up command replaced `.env.example` and edited `tsconfig.json`. A release candidate is risky for an application meant to run in production.

### Prisma ORM 7, the stable release

- For: stable, widely documented, with an official guide for Next.js, and the current stable major version.
- Against: it will be the previous major version once version 8 is released.

## Decision

Prisma ORM 7, installed with `prisma@7` and `@prisma/client@7`, with the `pg` driver adapter.

I switched before applying any migration with version 8, so nothing had to be migrated.

## Consequences

- The Prisma schema cannot express check constraints, so the two that reject a blank title or company are written by hand in a migration.
- The client is generated code. It is not committed, and a `postinstall` script generates it after every install.
- The Prisma CLI reads its settings from `prisma7.config.ts`, which loads `DATABASE_URL` from `.env`. Since ADR 0016, the file takes the connection string from the same function as the app.
- To revisit: moving to version 8 once it is stable. Prisma publishes a guide for coming from version 7.
