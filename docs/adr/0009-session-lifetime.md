# ADR 0009: A session lasts seven days from sign-in

- Status: Accepted
- Date: 28 November 2026

## Context

ADR 0004, as amended, has no renewal: when the app session expires, the user signs in again.

The app does not ask Cognito again during a session. A user disabled in Cognito keeps access until the session expires, so the lifetime is the limit of that window, and of the time a stolen cookie keeps working.

Cognito's managed login keeps its own session for about an hour ([Understanding the ID token](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-id-token.html)). Signing in again within that hour may not ask for the password.

## Options

### A. A few hours

- For: a disabled user or a stolen cookie loses access sooner.
- Against: signing in again several times a day.

### B. Several days

- For: comfortable for a tool used every day.
- Against: a longer window for a disabled user or a stolen cookie. Without renewal, the only way to end a session early is to delete its row.

## Decision

Option B, on the assistant's recommendation: a fixed lifetime of seven days from sign-in, as in the examples of the Next.js [Authentication](https://nextjs.org/docs/app/guides/authentication) guide.

- The session row has an `expires_at`, set at sign-in. It does not move forward while the session is used.
- The cookie's `Expires` attribute is the same moment as `expires_at`, so the browser drops it when the session ends.
- The server compares `expires_at` with the current time every time it reads the session. An expired row is treated as no session, whatever the cookie says.

## Consequences

- Expiry is tested by changing `expires_at` in pgAdmin to a past time, then refreshing the page.
- Reading an expired session deletes its row, decided in pull request #20: the table cleans itself as people come back, at the cost of one extra write on that request. Rows of sessions that are never read again, for example from a browser that is not used any more, stay in the table until something else removes them.
- A renewal with the refresh token, if one is added, would shorten the app session to about an hour and reuse this column.
