# ADR 0018: The deployed app connects to the database over TLS, without checking the server certificate

- Status: Accepted
- Date: 5 December 2026

## Context

The deployed database is Amazon RDS for PostgreSQL (ADR 0015). From PostgreSQL 15, its `rds.force_ssl` parameter is on by default, and connections that do not use TLS are rejected (Amazon RDS User Guide, "Using SSL with a PostgreSQL DB instance").

The connection string of the deployed app is built by one function from the keys of the RDS secret (ADR 0016). Two clients use it: the app, through `@prisma/adapter-pg` and the `pg` driver, and the Prisma CLI, which runs the migrations.

The `pg` driver uses TLS only when the connection string asks for it. In the installed version of its connection string parser, `pg-connection-string` 2.14, `sslmode=require` is treated as `verify-full`: the server certificate is checked against the certificate authorities that Node.js trusts. RDS certificates are signed by Amazon RDS certificate authorities, which a client must download to verify them (Amazon RDS User Guide, "Using SSL/TLS to encrypt a connection to a DB instance or cluster"). With `uselibpqcompat=true`, the parser follows the PostgreSQL client library instead, where `sslmode=require` means encrypted without checking the certificate.

The Prisma documentation lists three values of `sslmode`: `prefer`, the default, `require` and `disable` (Prisma ORM documentation, "PostgreSQL").

On 5 December 2026 both clients were tested against a local PostgreSQL 18 that refused connections without TLS and presented a certificate that Node.js does not trust, as RDS does without the Amazon bundle:

| End of the connection string           | The app (`pg`)                         | The migrations (Prisma CLI) |
| -------------------------------------- | -------------------------------------- | --------------------------- |
| nothing                                | refused: no encryption                 | connects                    |
| `?sslmode=require`                     | refused: the certificate is not trusted | connects                    |
| `?uselibpqcompat=true&sslmode=require` | connects, encrypted                    | connects                    |

## Options

### A. Encrypted, without checking the certificate

The function adds `uselibpqcompat=true&sslmode=require` to the connection string it builds.

- For: one connection string works for both clients, as tested. Nothing is added to the image.
- Against: the app does not confirm that the server is the real database. Someone able to intercept traffic inside the VPC could pose as it.

### B. Encrypted, with the certificate checked

The image carries the Amazon RDS certificate bundle, and the app's connection string uses `sslmode=verify-full` with `sslrootcert` pointing to it.

- For: the app confirms the server's identity.
- Against: a file to download into the image and keep current. Prisma does not document `verify-full`, so the migrations may need a different connection string. Not tested.

### C. No TLS

CDK sets `rds.force_ssl` to `0` in a database parameter group, and the connection string stays as it is.

- For: no change to the connection string.
- Against: it turns off an AWS default, and the password and the data travel unencrypted inside the VPC.

## Decision

Option A.

- When the function builds the connection string from the separate variables, it adds `uselibpqcompat=true&sslmode=require`.
- When `DATABASE_URL` is set, the function returns it unchanged, so the local, test and CI databases, which have no TLS, keep working.

## Consequences

- Traffic between the tasks and the database is encrypted. The server's identity is not checked; the database accepts connections only from the security groups of the app and of the migration task, in subnets with no route to the internet (ADR 0015).
- Checking the separate variables locally needs a PostgreSQL with TLS on and unencrypted connections refused, because the Compose database has no TLS.
- The driver warns that `pg` 9 and `pg-connection-string` 3 will give `sslmode=require` the client library's meaning by default. The connection string is checked again when those versions are installed.
- Moving to option B later changes the parameters the function adds and the image, not the variables or the secret.
