# ADR 0024: Local and deployed sign-in share one Cognito app client

- Status: Accepted
- Date: 8 December 2026

## Context

An app client is the app's registration with Cognito. It has a client secret, and lists of the callback and sign-out URLs that Cognito accepts. Each URL must match exactly.

The existing client lists only `localhost` URLs (ADR 0005). The deployed app has an address of its own (ADR 0011), so its URLs must be registered too.

Accounts belong to the user pool, not to the app client. The same accounts can sign in with either option below.

## Options

### A. The existing client, with the deployed URLs added

- For: one client and one secret, which is already in Secrets Manager (ADR 0021).
- Against: local development and the deployed app share the secret, so a leak from a developer's computer affects both.

### B. A second client for the deployed app

- For: each client has its own secret and accepts only its own URLs.
- Against: a second secret to look after, and a second style for the sign-in pages, because Cognito assigns styles to clients.

## Decision

Option A. `JobTrackerAuth` registers the callback and sign-out URLs of both addresses: `http://localhost:3000`, and `https://` followed by `APP_DOMAIN` (ADR 0023).

## Consequences

- Adding URLs updates the client without replacing it, so its ID and secret stay the same.
- Changing `APP_DOMAIN` means deploying `JobTrackerAuth` again.
- With a copy of `infra/.env.example`, the client also accepts the URLs of `jobs.example.com`. Local sign-in does not use them.
