# ADR 0038: The database records each import, and refuses a row saved twice

- Status: Accepted. Since 31 December 2026, an import has 15 minutes to finish: see the amendment at the end
- Date: 23 December 2026

## Context

The planned CSV import saves the rows of a file in the background. A message on a standard SQS queue can be delivered more than once, and a worker that stops before it deletes its message gets the same file again. Processing the same file twice must create each application once, and the database must enforce it, not only the code.

`readCsvRows` gives each row of a file the number a spreadsheet shows, and the same file always gives the same numbers (ADR 0037). A file is saved whole or refused whole, so a refused file saves no application, and its refusal holds either the problems of the file or every invalid row.

PostgreSQL treats empty values as distinct in a unique constraint: "By default, two null values are not considered equal in this comparison" (PostgreSQL 18, "Constraints", section 5.5.3). A foreign key with an empty column is not checked: "Normally, a referencing row need not satisfy the foreign key constraint if any of its referencing columns are null" (section 5.5.5).

## Options for refusing a row saved twice

### A. Two columns on `applications`, the import and the row number, unique together

- For: one constraint and no extra table. The database refuses the duplicate whatever code writes the row, and the applications already saved get two empty columns, with no rewrite.
- Against: a row with an import and no row number would escape the constraint, so it needs a check constraint as well. An application that the user deleted can come back if its import is processed again.

### B. A separate table that links each imported row to its application, with the pair unique

- For: `applications` does not change, and the link could stay after the application is deleted.
- Against: one more table, two writes for each row, and a rule for what is left when an application is deleted.

### C. A hash of the row's content, unique for each user

- Against: it would also refuse the same vacancy entered twice on purpose, which is a product rule, not a protection against retries.

### D. No constraint on the rows: the transaction that saves them also moves the import from in progress to finished, and is rolled back when that update changes nothing

- For: no new columns.
- Against: the code, not the database, refuses the duplicate. A change that saves rows outside that transaction duplicates them with no warning.

## Options for the owner of an imported row

### A. A composite foreign key, from the import and the owner of the application to the id and the owner of the import

- For: the database refuses a row whose owner is not its import's owner, whoever writes it.
- Against: `imports` needs a unique constraint on its id and its owner, only for the key to point at.

### B. The code only: the worker takes the owner from the import

- Against: a mistake in the code stores another user's row with no error.

## Options for deleting an import that has applications

`SetNull` is not one of them: it would empty the owner of the application, which is required.

### A. `Restrict`

- For: the applications, once saved, belong to the user, who may have edited them, so a deleted import does not take them away.
- Against: removing an import with its applications needs two steps.

### B. `NoAction`

- On PostgreSQL it differs from `Restrict` only in that the check can be deferred to the end of the transaction, and the schema declares no deferrable constraint, so here the two behave the same.

### C. `Cascade`

- For: one delete would undo an import.
- Against: no planned change deletes an import, and a script or a later feature that did would remove the user's applications with no warning.

## Options for the reasons of a refused import

### A. Two JSONB columns, one for the problems of the file and one for the invalid rows

- For: each holds what `readCsvRows` returns, written once and read whole, and a check constraint can require exactly one of the two in a refused import.
- Against: the database does not check the form of the JSON.

### B. A table with one row for each reason

- Against: up to 1,000 rows for a refused file, with nothing to query them by.

## Options for finding the import of a file

### A. A `file_key` column, unique, with the user's id and a random part

- For: the worker finds the import by the key that S3 reports, with nothing to build, and two imports never share a file.
- Against: the key must exist when the import is created, before its id, so it cannot hold the import's id.

### B. No column: the key is built from the user's id and the import's id, and the worker reads them back from it

- Against: the worker has to parse the key, and a key in another form finds nothing.

## Decision

Option A for each point.

- `applications` has `import_id` and `row_number`, both empty for an application typed in a form. `applications_import_id_row_number_key` makes the pair unique, and `application_import_row_check` requires both or neither.
- `applications_import_id_user_id_fkey` goes from (`import_id`, `user_id`) to `imports` (`id`, `user_id`), with `ON DELETE RESTRICT`. The rule is written in the schema, as `onDelete: Restrict`: Prisma ORM 7.10.1 writes `RESTRICT` when it is left out, but Prisma's "Referential actions" page gives `SetNull` as the default for an optional relation.
- `imports` has `id`, `user_id`, deleted with the user, `file_key`, unique, `state`, `row_count`, `file_problems`, `invalid_rows`, `created_at` and `updated_at`.
- `state` is `InProgress` when the import is created by the upload, then `Finished` or `Refused`, set by the worker. Both are final: a corrected file is a new import.
- `import_state_check` ties each state to the columns it fills. `InProgress` fills none of `row_count`, `file_problems` and `invalid_rows`. `Finished` fills `row_count`, with at least 1, and neither reason. `Refused` fills exactly one of the two reasons, and no `row_count`.
- One count, `row_count`, the number of applications a finished import saved: a refused import saved none, and the number of its invalid rows is the length of `invalid_rows`.

## Consequences

- A second save of the same row fails in the database, so the worker can process a file again without duplicates, whether it saves the rows in one transaction or not.
- An application that the user deleted comes back if its import is processed again and the worker saves the rows one by one or skips duplicates.
- A refused file leaves its reasons on its import, for the page that shows the state of each import.
- An import that is never processed, because its upload failed or its message keeps failing, stays `InProgress` until the upload change decides otherwise.
- The check constraints are written in SQL in the migration, `20261223015018_add_imports`, because the Prisma schema cannot express them.
- Deleting a user deletes their imports, as it deletes their sessions and applications.

## Amendment, 31 December 2026: an import has 15 minutes to finish

The consequences above leave open what happens to an import that is never processed. It still stays `InProgress` in the database, but it now has a deadline (ADR 0044): 15 minutes after it was created, the worker no longer saves its file, and 1 minute later the page that lists the imports shows it as "Not finished". That state is worked out when the list is read, so the three states and `import_state_check` do not change.

The unique constraint on the import and the row number holds within one import. The deadline is what keeps two attempts with the same file from both adding their applications.
