# ADR 0010: Sign-out is a form that posts to a Server Action

- Status: Accepted
- Date: 28 November 2026

## Context

The brief asks that sign-out invalidates the session, clears the cookie and calls the Cognito logout endpoint.

Amazon Cognito, [The logout endpoint](https://docs.aws.amazon.com/cognito/latest/developerguide/logout-endpoint.html): a `GET` in the user's browser with `client_id` and `logout_uri`, where `logout_uri` must be one of the sign-out addresses allowed for the app client.

Signing out changes state on the server. A request that changes state should not be one that another site, an image tag or a prefetch can send on the user's behalf.

## Options

### A. A form that posts to a Server Action

- For: Next.js allows only `POST` for Server Actions, and compares the `Origin` header with the `Host` header, aborting the request when they differ (the Next.js data security guide, section on Server Actions). It works without JavaScript, like the forms that already exist.
- Against: the action ends with a redirect to an address outside the app, which is less common.

### B. A form that posts to a `POST` route

- For: a visible address, and a plain HTML form.
- Against: no built-in origin check. The protection rests on the `SameSite` cookie option, or on a check I write myself.

### C. A link, which sends a `GET`

- For: the simplest control.
- Against: another site, an image tag or a prefetch can sign the user out. A `GET` should not change state.

## Decision

Option A, on the assistant's recommendation.

- The page shows a sign-out form when a session exists. It posts to a Server Action.
- The action deletes the session row, deletes the cookie, and redirects the browser to the Cognito logout endpoint, with `client_id` and `logout_uri`.
- `logout_uri` is `APP_URL` followed by `/`. It must equal, character for character, a sign-out address registered in the stack: `http://localhost:3000/` locally, and the deployed address since ADR 0024.

## Consequences

- The `GET` to Cognito happens only after the app's own `POST` has ended the session, so it carries no risk for the app.
- The action also clears the cookie and redirects when no session row matches. A visitor with an old cookie can still sign out of Cognito.
- The Next.js `redirect` function accepts absolute addresses ([redirect](https://nextjs.org/docs/app/api-reference/functions/redirect)). It works by throwing, so it must not be called inside a `try` block that catches it.
