# ADR 0008: The session table keeps a hash of the session identifier

- Status: Accepted
- Date: 28 November 2026

## Context

ADR 0004, as amended, keeps the session in a database table. The browser holds only an opaque identifier, in an `HttpOnly` cookie. An opaque identifier is a random value that means nothing by itself; the server uses it to find the session row.

Anyone who can read the table, through a dump, a backup or a screenshot of pgAdmin, sees what it stores.

## Options

### A. The identifier itself

- For: the simplest lookup: the value in the cookie is the value in the row.
- Against: a copy of the table gives a working cookie for every open session, until each one expires.

### B. A SHA-256 hash of the identifier

The cookie holds the identifier. The row holds its hash. On each request, the server hashes the cookie value and looks up the row by that hash.

- For: a copy of the table gives no working cookies, because the identifier cannot be worked out from its hash. The hash is always the same for the same input, so it can be a unique column and the lookup stays a single indexed query.
- Against: one hash per request, which costs very little.

## Decision

Option B, on the assistant's recommendation.

- The identifier is 32 random bytes from a cryptographically secure generator. The OWASP [Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) asks for at least 64 bits of entropy.
- The table stores the SHA-256 hash in a unique column. The identifier itself is never stored or logged.
- A new identifier is created at every sign-in, and replaces any older session cookie.

A slow hash, such as bcrypt, is not needed. Slow hashes protect short, guessable secrets such as passwords. An identifier of 32 random bytes cannot be guessed, however fast the hash is.

## Consequences

- The hash does not protect a stolen cookie: whoever has the cookie has the session until it expires or is deleted. The cookie options (`HttpOnly`, `SameSite`, and `Secure` over HTTPS) and the lifetime in ADR 0009 limit that risk.
- The table cannot show which cookie belongs to which row. Debugging goes through the user and the dates instead.
