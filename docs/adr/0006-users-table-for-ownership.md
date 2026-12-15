# ADR 0006: Applications and sessions belong to a local user record

- Status: Accepted
- Date: 28 November 2026

## Context

The Checkpoint 2 brief asks for every application to have an owner, stored directly or through a local user record, with the reason written down.

The owner comes from the Cognito `sub` claim of the checked ID token. According to Amazon Cognito, [Working with user attributes](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-settings-attributes.html), the `sub` is unique within a user pool and has a fixed value, while attributes such as the email can change.

ADR 0005 notes that two settings of the pool cannot be changed after it is created. Changing either means a new pool, which gives the same people new `sub` values.

The session table also needs to know which user a session belongs to.

## Options

### A. The `sub` in a column of `applications` and of the session table

- For: one table fewer, and no join to find the owner.
- Against: the database accepts any text as an owner, so it cannot check that the owner exists. The email shown on the page has to be copied into each session row, or not kept at all. A new pool means rewriting the owner of every application.

### B. A `users` table, pointed at by `applications` and the session table

The table has its own id and a unique `cognito_sub` column. `applications` and the session table each have a foreign key to it.

- For: the database checks that every owner exists. The email lives in one row and is refreshed at each sign-in. A new pool means one row to update per person, not every application.
- Against: one more table, and the callback has to create or update the user row before it creates the session.

## Decision

Option B.

- The `users` table has its own id, a unique `cognito_sub` and the email.
- At each sign-in, after the ID token is checked, the callback finds the user by `cognito_sub`, creates the row if it is missing, and updates the email.
- `applications` and the session table each have a required foreign key to `users`.
- The owner used in queries is the id of the `users` row, taken from the session. The `sub` is used only in the callback.

## Consequences

- The owner column of `applications` holds the local user id, not the `sub`. The stage update filters on the application id and on that user id.
- Reading the session also gives the user, through the relation, in the same query.
- The `sub` is stored once. If the pool is ever replaced, the link between an old `sub` and a new one has to be made by hand, for example through the email, but only in `users`.
- Deleting a user row deletes that user's sessions with it (`onDelete: Cascade`), decided in pull request #20. A session has no use without its user, and the user is signed out everywhere at once.
- Deleting a user row also deletes that user's applications (`onDelete: Cascade`), decided in pull request #23. The applications belong to that person, and deleting an account should remove their data rather than leave records with no owner. The app has no way to delete a user yet, so this only applies to a delete made directly in the database.
