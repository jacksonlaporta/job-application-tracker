# ADR 0031: An end-to-end test of the main flow runs with Playwright, with a session made in the test database

- Status: Accepted
- Date: 12 December 2026

## Context

The unit tests check single functions, and the integration tests check the data access against PostgreSQL. Nothing automatic checked that the pages, the Server Actions and the database work together: a form whose button no longer submits would pass every test.

The pages that read from the database are async Server Components. The Next.js documentation recommends end-to-end tests for those ([Testing guide](https://nextjs.org/docs/app/guides/testing)).

Every page of the tracker needs a signed-in user, and sign-in happens on Amazon Cognito's pages. Three choices follow: how the test signs in, which version of the app it runs against, and where it runs.

## Options

### How the test signs in

#### A. Through the Cognito sign-in page

- For: it covers the real sign-in.
- Against: it needs a real account, with its password in the CI secrets, and a working connection to AWS. A change or a slow answer on Cognito's side would fail the test with nothing wrong in the app.

#### B. A user and a session written straight into the test database

- For: no password and no AWS. The Playwright documentation says "Only test what you control" ([Best practices](https://playwright.dev/docs/best-practices)).
- Against: the sign-in itself is not covered. The test repeats two details of `app/lib/session.ts`: the name of the cookie, and the SHA-256 hash of the session identifier.

### Which version of the app

#### A. The development server, `npm run dev`

- For: no build before the test.
- Against: it is not what runs in production.

#### B. The production build, `npm run build` and `npm run start`

- For: closer to what is deployed. The Next.js guide for Playwright recommends it.
- Against: a build is needed first, and after a change in the app it must run again.

### Where it runs in CI

#### A. A separate job, which does not block

- For: a fault in the test never stops a release.
- Against: a failure is easy to miss.

#### B. In the `check` job

- For: a failure stops the merge and the release. The job already has the build and the database.
- Against: an unreliable test would stop them too.

## Decision

Option B in the three cases.

- `e2e/sign-in.ts` creates a new user and a session for each test, and puts the session's cookie in the browser. The list of a new user is empty, so nothing has to be deleted between runs.
- `playwright.config.ts` applies the migrations to the test database (ADR 0012), starts the app on port 3100 and stops it at the end. It refuses to run when `TEST_DATABASE_URL` is missing or equals `DATABASE_URL`.
- There are two tests: the landing page for a signed-out visitor, and the main flow for a signed-in one.
- The browser is the Google Chrome already installed on the machine, locally and on the GitHub runner, so no browser is downloaded.

## Consequences

- Sign-in, the callback and sign-out are still checked by hand.
- If the cookie's name or the hash changes in `app/lib/session.ts`, the test fails until `e2e/sign-in.ts` changes too.
- When a test fails in CI, the run keeps Playwright's recording of it for seven days.
- `next start` prints a warning about `output: "standalone"`. The app works with it, but the Docker image starts the server in another way, with `node server.js`, so the test does not cover the image itself. The release checks that one with `/health` (ADR 0028).
