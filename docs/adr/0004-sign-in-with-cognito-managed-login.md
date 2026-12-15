# ADR 0004: Sign-in with Cognito managed login

- Status: Accepted. The session part was replaced on 18 November 2026: see the amendment at the end
- Date: 17 November 2026

## Context

Checkpoint 2 adds accounts: sign-in and session handling with Amazon Cognito, each application owned by one account, and two users who can read and update only their own records.

The token handling should be explicit in the code: what a JWT is and how it is checked, what a refresh token is, when each one is used, and where the tokens are stored. These matter even when Cognito does the work.

The Next.js authentication guide separates three jobs: authentication, session management and authorisation. It recommends an authentication library, and for sessions it names iron-session and Jose. The project uses Cache Components, so a component that reads the session has to sit behind `<Suspense>`.

## Options

### A. Managed login, with the authorisation code flow written in the app

Cognito hosts the sign-in, sign-up and password-reset pages. The app has three routes: one sends the browser to Cognito, one receives the code and exchanges it for tokens, one signs out. The library `openid-client` handles the protocol.

- For: the password never passes through the app. Sign-up, email verification and password reset come ready. I handle the three tokens myself, so their handling is explicit in the code. The session and the data access layer follow the Next.js guides step by step.
- Against: more code of my own in a sensitive area, such as the `state` value, PKCE and the cookie options.

### B. An authentication library, with Cognito as the provider

Auth.js or Better Auth.

- For: less code. The library handles the flow and the session.
- Against: the tokens are handled out of sight, so their handling is not explicit in the code. Auth.js is now part of Better Auth; its version 5 is still a beta and version 4 is in maintenance.

### C. AWS Amplify

- For: the path that AWS documents for its own stack.
- Against: a large library with its own conventions, which also handles the tokens out of sight. It is not in the list of libraries in the Next.js guide.

### D. Forms in the app that call the Cognito API

- For: full control of the pages.
- Against: the app handles passwords, and there are four flows to build: sign-in, sign-up, confirmation and password reset.

## Decision

Option A, with these parts:

- The app client has a client secret, because the Next.js server can keep one. PKCE is used as well, as the current OAuth security practice recommends for clients with a secret.
- Only the authorisation code flow is enabled. The implicit flow is off.
- After sign-in, the tokens stay on the server side of the app, in an encrypted cookie with the `HttpOnly`, `Secure` and `SameSite` options. Nothing goes into local storage or session storage, where a script on the page could read it.
- The ID and access tokens are short-lived. When they expire, the server gets new ones with the refresh token. When that fails, the session ends.
- Signing out ends three things: the app's cookie, the refresh token, which is revoked, and the session that Cognito keeps in the browser.
- One module, the data access layer, reads the session. The page and every Server Action go through it.

The first suggestion from the assistant was different: drop the Cognito tokens after sign-in and keep a cookie of the app's own. It was changed after reviewing the requirements again, because it would have left the refresh token out of the project.

## Consequences

- A cookie holds about 4 KB, and the three tokens together may not fit. What is kept is decided when the session is built: at least the refresh token and the claims taken from the checked ID token.
- Next.js writes cookies only in a Server Action, a Route Handler or Proxy, not while a page renders. Where the renewal runs is decided with the session too.
- A user who is disabled in Cognito keeps access until the short-lived tokens expire, because the app does not ask Cognito on every request. The lifetime of those tokens is the limit of that window.
- The code in this area needs a checklist and careful manual tests: an altered cookie, an expired token, a revoked refresh token, a callback with the wrong `state`.
- Moving to a library later would replace the three routes and the session module. The data access layer and the ownership rules would stay.

## Confirmed

- Managed login: the Checkpoint 2 brief, added on 18 November 2026, continues from the sign-in route and the callback built with it.

## Amendment, 18 November 2026: a database session, and no provider tokens kept

The Checkpoint 2 brief asks for a database-backed session with an expiry, an opaque session identifier in an `HttpOnly` cookie, and the provider tokens kept out of browser storage and out of the logs. When the app session expires, the user signs in again.

This replaces the session part of the decision above:

- After the callback checks the ID token, the app takes the `sub` from it and creates a row in a session table, with an expiry. The `sub` itself is kept in a `users` table, and the session row points to that user: see ADR 0006, of 28 November 2026. The browser receives only a random identifier, in an `HttpOnly` cookie with `SameSite`, and `Secure` over HTTPS.
- The ID, access and refresh tokens are not kept. The app never calls an AWS API on behalf of the user, so it has no use for them once the ID token is checked.
- There is no renewal with the refresh token. When the session expires, the user signs in again.
- Signing out deletes the session row, clears the cookie, and sends the browser to the Cognito logout endpoint, which ends the managed login session.

Consequences of the amendment:

- The limit of about 4 KB for a cookie no longer matters: the cookie holds only the identifier.
- A session can be ended at once, by deleting its row. A signed cookie with the tokens would have stayed valid until it expired.
- Each request that needs the user reads the session table once.
- A user disabled in Cognito keeps access until the app session expires, because the app does not ask Cognito again during the session. The lifetime of the session is the limit of that window.
- The refresh token stays a topic to explain, not to build: when an app needs to call an API for the user after the access token expires, the refresh token gets a new one without a new sign-in.
