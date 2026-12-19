# ADR 0034: An application has an optional date and optional notes

- Status: Accepted
- Date: 19 December 2026

## Context

An application holds a job title, a company, a URL and a stage. It does not say on which day the person applied, and it has no place for free text.

The table already has `created_at`, the moment the row was saved. That is not always the day of the application: an application can be added days later, and one in the stage Saved has not been sent at all. The planned CSV import will also add old applications, all saved within seconds of each other.

The forms are the only way into the table today. The CSV import will be a second one.

## Options for the date

### A. Use `created_at`

- For: nothing to add.
- Against: it answers a different question, and it would be wrong for every application that is added late or imported.

### B. A new column with a date and a time

- For: the same type as the other dates in the table.
- Against: the person knows the day, not the time, so the app would have to invent one. The same moment can also fall on different days in different time zones.

### C. A new column with a day and no time

PostgreSQL's `date` type.

- For: it stores what the person knows, a day in the calendar, and the day does not depend on a time zone.
- Against: JavaScript has no such type in common use. Prisma returns the column as a `Date` at midnight UTC, so the code that shows it has to use UTC too.

## Options for the rules of the notes

### A. Check them in the app only

- For: one place, `app/lib/validation.ts`, with a message for the person.
- Against: a row written another way skips the rules.

### B. Check them in the app and in the database

- For: the database refuses a wrong row whoever writes it, as it already does for a blank job title or company.
- Against: the limit is written in two places, and the two have to stay the same.

## Decision

Option C for the date, and option B for the notes.

- `applied_on` is a `date`. It is optional and has no default value: an empty one means that the person gave no date.
- `notes` is text, for general notes on the application. It is optional. An empty field is stored as `NULL`, never as an empty text, so there is one way to say "no notes".
- Notes have at most 5,000 characters and cannot be only white space. The app checks both, and so do check constraints in the database, written by hand in the migration because the Prisma schema cannot express them.
- The app stores each line break in the notes as one character, `\n`, and counts the characters after that change. Browsers send a line break in a form as two, `\r\n`. Without the change, notes that the form accepted could be refused by the server for being too long.
- The add and the edit screens have both fields. The list shows the date and leaves the notes out, because it is a summary.

## Consequences

- Applications saved before the migration have neither a date nor notes. The migration does not guess a date from `created_at`.
- The migration only adds columns that can be empty, so the version of the app that is running keeps working while a release replaces it.
- A check constraint accepts `NULL` (PostgreSQL documentation, "Constraints"), so the rules apply only when there are notes.
- The date is formatted in UTC wherever it is shown or put back into a form. In a time zone behind UTC, formatting it in local time would show the day before.
- The list keeps its order, newest first by `created_at`.
