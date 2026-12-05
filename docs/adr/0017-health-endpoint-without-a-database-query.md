# ADR 0017: The health endpoint, `/health`, answers without querying the database

- Status: Accepted
- Date: 5 December 2026

## Context

The requirements ask for a health endpoint. The deployed app runs as an ECS Fargate service behind an Application Load Balancer. The load balancer requests a health check path on each task at a fixed interval, and counts the task as healthy when the answer has one of the expected status codes. By default the path is `/` and the expected code is `200` (Elastic Load Balancing User Guide, "Health checks for Application Load Balancer target groups").

ECS stops a task that the load balancer counts as unhealthy and starts a new one. During a deployment, those failures count towards the deployment circuit breaker, which rolls the service back (Amazon ECS Developer Guide, "How the deployment circuit breaker detects failures").

The home page, `/`, reads the session cookie and renders the tracker. As a health check path it would tie the check to the page's code, which changes with every feature.

With Cache Components on, a `GET` route handler that reads no request data and calls no request-time API is prerendered at build time (Next.js documentation, "Route Handlers", section "With Cache Components"). A prerendered answer is sent without running the route's code.

## Options

### A. The endpoint answers 200 without touching the database

- For: when the database is down, the tasks stay healthy. Replacing tasks would not bring the database back, so ECS has no reason to replace them. The check costs no database connection.
- Against: a task that cannot reach the database still counts as healthy. A database problem shows in the logs, as failed requests, and not in the health check.

### B. The endpoint answers 200 only when a database query succeeds

- For: a release with a wrong database setting fails its health check, so the circuit breaker rolls it back.
- Against: during a database outage every task fails the check, and ECS stops and starts tasks again and again without fixing anything. Each check, on each task, runs a query.

## Decision

Option A, at `GET /health`, from `app/health/route.ts`.

- The route answers `200` while the server runs, and imports nothing that reaches the database, the session or Cognito.
- It calls `connection()` from `next/server` before answering, so it runs on every request and is not prerendered at build time.
- The path is `/health`, not `/api/health`: the app has no other `/api` routes.

## Consequences

- The target group of the load balancer sets its health check path to `/health`.
- The route needs no sign-in. Route handlers do not render the layout, and the project has no proxy file, so the request reaches the route without a session. A proxy added later must let `/health` through.
- A database outage leaves the tasks running and shows in the CloudWatch logs as failed requests.
