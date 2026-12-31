# ADR 0044: A page follows each import until a deadline of 15 minutes

- Status: Accepted
- Date: 31 December 2026

## Context

A person uploads a CSV file and reads that it was received (ADR 0040). The worker then saves its rows or refuses it (ADR 0041, ADR 0042), and nothing tells the person which of the two happened. The reasons of a refused file are already on its import (ADR 0038).

An import can also stay in progress for ever: its file never reaches S3 (ADR 0040), or its message ends in the dead-letter queue (ADR 0039). At some point the page has to ask for the file again. If the worker could still save the first file after that, both attempts would add their applications, because the unique constraint of ADR 0038 refuses a row saved twice only within one import.

Most imports end within seconds. The longest case adds up to about 11 minutes: 5 while the signed form is valid (ADR 0040), about 1 for S3 to announce the file, and about 5 for the five deliveries of its message (ADR 0039). "Typically, event notifications are delivered in seconds but can sometimes take a minute or longer" (Amazon S3 User Guide, "Amazon S3 Event Notifications").

In this record, a reading is one request that the open page makes for the list of imports.

## Options for where the imports and the reasons are shown

### A. The form and the list on one page, and the reasons of a refused import on a page of their own

- For: a person looks for the result right after the upload, and the list is where they already are. The reasons of one import can reach 485 KB, and only their own page loads them.
- Against: it is unlike the applications, whose form and list are on separate pages (ADR 0029).

### B. Three pages: the form, the list and the reasons

- Against: one more step after each upload, and one before the next.

### C. One page, with the reasons inside the list

- Against: every visit and every reading would load the reasons of all the refused imports in the list, up to 485 KB for each.

## Options for the name of an import

### A. The date and time of its upload

- For: the import already has it.
- Against: two uploads in the same minute have the same name.

### B. The name of the file

- Against: it is not stored, so it needs a migration, and attempts with the same file usually share the name.

## Options for an import that does not end

### A. A deadline of 15 minutes, for the worker and for the page

- For: it is longer than the 11 minutes above, and the page asks for the file again only when the worker no longer saves the first one.
- Against: a file that the worker reaches after the deadline is not saved, even when it is valid.

### B. The same, with 1 hour

- Against: an upload that failed would show as in progress next to a second attempt that has already finished.

### C. The same, with 4 days, the time that a message stays in the queue

- Against: it comes too late to help anyone.

## Options for a file that the worker reaches after the deadline

### A. The worker reads it before it refuses the import

- For: a person with a wrong file sees its errors before sending it again.
- Against: the worker reads a file that it cannot save.

### B. The worker refuses the import without reading the file

- Against: a person with a wrong file sends it again, and only then sees its errors.

## Options for how the page reads the list again

### A. A Route Handler, `GET /api/imports`, called with `fetch`

- For: a reading that fails changes nothing on the page, and a reading does not wait for a Server Action. The Next.js documentation does the same with a client library: "the browser uses the URL for revalidation and polling" (Next.js documentation, "How to fetch client-side data with SWR").
- Against: one more address that gives a user's data, with a session check of its own.

### B. `router.refresh()`

- For: no new address, because it asks for the page again.
- Against: when its request fails, Next.js 16.4.6 goes on with a browser navigation ("Falling back to browser navigation", in its `fetch-server-response.js`). With no network, the browser's error page took the place of the page.

### C. `router.refresh()`, with `experimental.useOffline`

- For: a reading that fails would stay pending until the network is back.
- Against: the option also sends an interrupted Server Action again: "any navigation, prefetch, or Server Action waits for the next connectivity check to succeed, whether it was newly issued or already in flight when the connection dropped" (Next.js documentation, "useOffline"). That action may already have reached the server.

### D. A Server Action that returns the list

- Against: "Next.js dispatches Server Actions one at a time per client" (Next.js documentation, "Server Actions and Mutations"), so a reading would wait for the start of an upload, and the start of an upload for a reading.

## Decision

Option A for each point.

- `/imports` holds the form of ADR 0040 and, below it, the user's 20 most recent imports, newest first. It takes the place of `/imports/new`. The limit is there because no import is deleted, and each failed upload adds one. The list has no index on `imports.user_id`: that would be a migration, for a small table.
- `/imports/[id]` lists the reasons of a refused import. An import that is not refused, a missing one, another user's and an id that is not a number all give "Import not found", with the status 200, as the edit page does for an application (ADR 0029). `parseApplicationId`, which ADR 0030 names, checks this id too, so it is now `parseRecordId`, in `app/lib/record-id.ts`.
- An import is named by the date and time of its upload in London, to the minute, such as `31 December 2026 at 14:05 GMT`. `GMT` or `BST` tells apart the hour that comes twice when summer time ends.
- `app/lib/import-deadline.ts` holds the 15 minutes, counted from the import's `created_at`. The page adds 1 minute, for a save that starts just before the deadline: the slowest one measured took 6.1 seconds. From 16 minutes on, an import still in progress shows as "Not finished", with "Upload the file again." That state is worked out each time the list is read, and never stored.
- `processImport` still reads the file first. A file that is not valid and a missing one refuse the import with their own reasons, however late. A valid file is saved only when its import is less than 15 minutes old. The age is part of the condition of the update that saves the rows, and the time is taken after the file has been read. Otherwise the import is refused with "The import did not finish within 15 minutes, so no application was saved. Upload the file again."
- The page reads the list as soon as an upload creates an import, and then every 5 seconds while the list shows one in progress. A reading that fails, or that has no answer after 5 seconds, leaves the page as it is, and the next one tries again. `GET /api/imports` answers 401 without a valid session, which counts as a reading that fails.
- A visually hidden paragraph with `aria-live="polite"` announces each import whose state has changed since the last reading, and a new one that had already ended when it was first read. It says nothing when the page opens. Each announcement is a new element, so one with the same text as the last is announced too.
- The list stays outside the part of the screen that is reset when it is hidden (ADR 0029), so the browser's Back shows it as it was last read. The link "Back to your imports" shows it as it is now.
- No link in the tracker leads to `/imports` yet. S3 can receive a file and its answer be lost: the form then asks for the file again, and the worker saves both. The change that ends the import of a failed upload closes that case, and adds the link.

## Consequences

- A message sent back from the dead-letter queue after the deadline no longer saves its file. The person has to upload it again.
- After a stop of more than 15 minutes, the worker refuses the valid files whose messages waited in the queue for that long.
- A save held for more than 1 minute can still end after the page has asked for the file again. Both attempts then add their applications.
- An upload that fails still shows as "In progress" until the deadline, although the form has already said that the file could not be sent.
- An open page sends a request every 5 seconds while it shows an import in progress, for up to 16 minutes after the upload.
- While every reading fails, as after the session has ended, the page keeps the list as it was and goes on trying for as long as it is open. It does not say that the session has ended.
- The database schema does not change.
