# ADR 0041: One Prisma operation saves the rows of a file and ends its import

- Status: Accepted. Since 31 December 2026, a valid file is saved only within 15 minutes: see the amendment at the end
- Date: 28 December 2026

## Context

A CSV file that reaches S3 has an import in progress (ADR 0040), and nothing processes it yet. S3 sends one message to the import queue for each new file, and the queue delivers it at least once (ADR 0039). A worker, which comes in the next change, will receive the message, read the file and pass it to a function that saves its rows or refuses it. This record is about that function, `processImport`.

Two earlier records left questions for it:

- An application that the user deleted could come back when its import is processed again (ADR 0038).
- A second run can start while the first is still working, and a message sent back from the dead-letter queue can arrive after its file has expired (ADR 0039).

The worker has no signed-in user. What it has is the file's key, from the message.

The list of applications was sorted by `created_at` alone, newest first. Applications created together have the same `created_at`, so nothing fixed the order of one import's applications, and an edited one moved below the others.

## Options for what one message stands for

### A. One whole file

- For: S3 already sends one message for each file, and a retry processes the whole file again.
- Against: a whole file has to be processed within the queue's visibility timeout, 1 minute (ADR 0039).

### B. One batch of rows

- For: each message is a shorter piece of work.
- Against: the app would have to split the file, send the messages and count the finished batches, and a file could stay half saved.

## Options for saving the rows and the state

### A. One Prisma operation: an update of the import, with the applications created inside it

- For: "A nested write performs multiple operations on related records in a single transaction" (Prisma ORM 7, [Transactions and batch queries](https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions)). The rows and the state are saved together, or not at all.
- Against: nothing cancels it, so a connection that hangs holds the worker.

### B. An interactive transaction

- For: it has a time limit, and Prisma cancels it when the limit passes.
- Against: the limit is 5 seconds by default. In a local container limited to 0.25 of a CPU, the size of the app's task, the first import of 1,000 rows was cancelled at 6.4 seconds. Option A saved it.

### C. The rows first, and the state afterwards

- Against: a crash between the two leaves rows in the list with the import still in progress.

## Options for the order of one import's applications in the list

### A. The first row of the file at the top

- For: the list shows them as the spreadsheet does.

### B. The last row at the top

- Against: the list would show the file upside down.

## Decision

Option A for each point.

- `processImport(fileKey, file)`, in `app/lib/process-import.ts`, takes the file's key and the bytes of the whole file, or `null` in place of the bytes when S3 no longer has it. It returns `Finished`, `Refused` or `AlreadyProcessed`, for the worker to log. Any other error reaches the caller.
- The update matches the file's key and the state `InProgress`. When every row is valid, it sets the state `Finished` and the row count, and creates the applications. When the file is refused, it sets the state `Refused` and the reasons.
- The unique constraint of ADR 0038 stays, and still refuses a duplicate row from any other code. Option D of that record, which was left out, relied on this update alone. Here the two work together.
- The function receives no user's id. The owner comes from the import: the key is unique, so it finds one import, and the applications are created through it, which gives them its id and its owner together. The update therefore matches the key and the state, and not the owner. This is an exception to the rule of `CLAUDE.md` that every query on a user's data matches the owner. That rule protects a request from a signed-in user, and here there is none. The composite foreign key of ADR 0038 still refuses a row whose owner is not its import's owner.
- When no import in progress has the key, the function looks for the import by the key alone, because Prisma gives the same error, `P2025`, in two different cases:
  - The import is already `Finished` or `Refused`. The function ends without an error, so that the worker deletes the message. Both states are final (ADR 0038).
  - No import has the key. The function fails, with an error that names the key, so that the message ends in the dead-letter queue.
- A missing file refuses the import for good, with "The file is no longer available. Upload it again."
- The list is sorted by `created_at`, newest first, and then by `row_number`.

## Consequences

- An import processed again changes nothing. An application that the user edited keeps the edit, and one that the user deleted does not come back.
- When two runs of the same file overlap, the second waits until the first has ended the import. It then finds no import in progress and answers `AlreadyProcessed`, before it reaches the unique constraint.
- When the save fails, nothing is saved and the import stays in progress, so the next delivery of the message starts again from the file.
- Nothing cancels a save that hangs, so the worker's health check must notice it.
- Nothing calls the function yet. The next change adds the worker, which reads the queue and S3.
- The database schema does not change.

## Amendment, 31 December 2026: a valid file is saved only within 15 minutes

The update that saves a valid file now also requires the import to be less than 15 minutes old (ADR 0044). The time is taken after the file has been read, and the age is in the condition of the update, with the key and the state. The update of a refused file does not look at the age.

- When the update of a valid file matches nothing, the function tries a second one, which refuses the import with the reason for the deadline. It matches the key and the state `InProgress`, so an import that has already ended still does not change. Only when that one matches nothing too does the function look for the import by its key, as above.
- When the save fails, the next delivery still starts again from the file. Once the deadline has passed, that delivery refuses even a valid file, so a message sent back from the dead-letter queue later than that saves nothing.
