# ADR 0015: The deployed database is Amazon RDS for PostgreSQL, with no route to the internet

- Status: Accepted
- Date: 5 December 2026

## Context

The requirements ask for PostgreSQL outside the app container, so that applications and sessions survive when ECS replaces a task. The app runs as an ECS Fargate service in `eu-west-2`, defined with CDK.

## Options

### A. Amazon RDS for PostgreSQL

The smallest instance class, `db.t4g.micro`, in one Availability Zone, in subnets with no route to the internet.

- For: the database is part of the CDK stack, so it is created and removed with the rest of the demo. Only the app and the migration task can reach it, through security groups. The database password is generated when the stack is created and stored in Secrets Manager, so nobody types or copies it.
- Against: about £12 a month with storage, before VAT, while it exists (AWS Price List API, `AmazonRDS` offer file for `eu-west-2`, 5 December 2026). An instance can be stopped for at most seven days, and its storage is still billed while it is stopped.

### B. Neon, a hosted PostgreSQL outside AWS

- For: cheaper, and nothing to set up in the network.
- Against: the database sits outside the stack, so it is not created or removed with it. It is reached over the internet, and its connection string is copied into AWS by hand.

## Decision

Option A: Amazon RDS for PostgreSQL, `db.t4g.micro`, Single-AZ, in subnets with no route to the internet.

## Consequences

- The database accepts connections only from the security groups of the app and of the migration task.
- No computer outside the VPC can reach the database, so the migrations run as an ECS task (ADR 0013).
- The instance class is ARM64 (Graviton), like the app's tasks (ADR 0014).
- One Availability Zone means no automatic failover. That fits a demo environment, not a production one.
