# ADR 0037: The rows of a CSV file follow the forms' rules, and one invalid row refuses the file

- Status: Accepted. The NUL character and the year 0000 were refused on 28 December 2026, and the reasons about the header and the rows kept were limited on 31 December 2026: see the amendments at the end
- Date: 22 December 2026

## Context

The planned CSV import adds applications from a file that a person uploads. A later change will run it in the background and refuse a row saved twice when an import is retried. Before any of that, the app needs a function that turns the bytes of a file into applications ready to save, or into the reasons why the file is refused.

The forms already have the rules of an application, in the Zod schemas of `app/lib/validation.ts` (ADR 0030). A row of the file is one application, with the same fields: `title`, `company`, `url`, `stage`, `applied_on` and `notes` (ADR 0034).

A person will most often write the file in a spreadsheet. Microsoft's "Import or export text files" says that Excel takes the separator of a CSV file from the Windows region settings, and uses a semicolon where the decimal separator is a comma. Its "Opening CSV UTF-8 files correctly in Excel" says that Excel opens such a file normally if it was saved with a byte order mark, the bytes `EF BB BF`. A notes cell may hold commas, double quotes and line breaks.

## Options for an invalid row

### A. Import the valid rows, and report the invalid ones

- For: one wrong date in a list of 300 rows does not hold back the other 299.
- Against: after a correction, the natural step is to send the whole file again. The rows imported the first time would then be imported twice, with no warning, because the protection against duplicates that is planned holds within one import only.

### B. Refuse the whole file, and list every invalid row

- For: a file is imported whole or not at all, so sending it again after a correction duplicates nothing. Every invalid row is listed, so all of them can be corrected at once.
- Against: one wrong cell holds back the whole file.

## Options for the date

### A. Only `2026-12-19`

- For: one way to read a date, the one the forms already accept.
- Against: Excel saves a date as the cell shows it, so many files will need the column formatted first.

### B. Also `19/12/2026`

- For: the way a date is written in the UK.
- Against: `05/06/2026`, written in the American order, would be read as 5 June with no warning. A refused date gets corrected, and a date read wrongly goes unnoticed.

## Options for a file separated by semicolons

### A. Change nothing

- For: no code. The file is read as one column named `title;company;...`, and refused for an unknown column.
- Against: the reason names a column that the person never wrote, and does not say what is wrong.

### B. Refuse it, with its own reason that asks for commas

- For: the reason says what to change. Accepting both separators can still be added later.
- Against: a person whose Excel saves with semicolons has to change a setting or the save option.

### C. Accept both separators, read from the header

- For: the file is accepted as Excel saved it.
- Against: going back from it later would refuse files that were accepted before.

## Options for reading the text

### A. Code of our own

- For: no dependency.
- Against: a split on commas is wrong for a cell in double quotes, which may hold commas, doubled double quotes and line breaks (RFC 4180).

### B. Papa Parse

- For: it runs in the browser and in Node.
- Against: with an unclosed double quote, it joins the rows that follow into one, and puts the error in a separate list.

### C. `csv-parse`

- For: with an unclosed double quote, it stops and reports an error, with the number of records read before it, from which the row can be named. Its sync API reads a whole text in one call.
- Against: its own message names a line of the text, which for an unclosed quote is the last line of the file, so the row has to be worked out from the error's record count.

## Decision

Option B for an invalid row, option A for the date, option B for a file separated by semicolons, and option C, `csv-parse` 7.0.3 with its sync API (`csv-parse/sync`), to read the text.

- The file is UTF-8 text, separated by commas (RFC 4180), with a header row of fixed column names. `title` and `company` are required, and `url`, `stage`, `applied_on` and `notes` may be left out, in any order. Names are compared exactly.
- A file is refused for text that is not UTF-8, semicolons between the columns, a malformed double quote, an unknown, repeated or missing column, no rows, or more than 1,000 rows.
- A row's number is the one a spreadsheet shows: the header is row 1. A blank row is skipped, keeps its number, and does not count towards the limit.
- A row is invalid when its number of cells differs from the header's, or when a cell breaks a rule of the forms. The rows go through `validateApplicationEdit`, so each rule lives in one place.
- An empty stage, or no `stage` column, gives the stage Saved. The other values are exactly Saved, Applied, Interview and Closed.
- The forms keep their messages. The reasons for a wrong stage and a wrong date are the file's own: the stage reason lists the four values, and the date reason shows the format with an example. In the forms, the stage comes from a list and the date from a date field, so those reasons would never show there.

## Consequences

- `app/lib/csv-rows.ts` holds the function, `readCsvRows`. No page uses it yet. The upload and the background processing will call it in later changes.
- A new rule in `app/lib/validation.ts` applies to the rows of a file too.
- A file saved with semicolons, or as anything other than UTF-8, has to be saved again before it can be imported.
- The same file always gives its rows the same numbers, so a later change can use the number to refuse a row saved twice.
- Accepting semicolons, other date formats, or column names matched on a screen remain possible later, without refusing a file that is accepted now.

## Amendment, 28 December 2026: the NUL character and the year 0000

The rules above accept two values that PostgreSQL cannot store. The save would then fail each time, and the import would stay in progress for ever, with no reason:

- The NUL character, code 0. PostgreSQL stores it neither in text nor in JSONB (PostgreSQL 18, "Character Types" and "JSON Types"). In a cell, the database refuses the rows. In the header, it refuses the reason, which quotes the column's name. A UTF-16 file with no byte order mark is full of NUL characters. When its text is ASCII only, it is also valid UTF-8, so the check for UTF-8 lets it through.
- A day in the year 0000. Zod's `z.iso.date()` accepts it, and PostgreSQL refuses it, because "there is no `0 AD`" (PostgreSQL 18, "Date/Time Functions and Operators").

Options for the NUL:

- A. Refuse the whole file, with a reason of its own. For: one rule, wherever the character is, and the reason says how to save the file.
- B. An invalid row for a NUL in a cell, and a problem of the file for one in the header. Against: two rules, and a UTF-16 file with its header in double quotes would get a reason about quotes, which is wrong.
- C. Remove the character. Against: the text saved would differ from the file, with no warning.

Decision: option A.

- `readCsvRows` looks for the character after the check for UTF-8, and before it reads the separators, the quotes and the header. The reason is: `The file has a character that cannot be saved (code 0), which usually means that it was not saved as UTF-8. Save it as UTF-8, such as "CSV UTF-8 (Comma delimited)" in Excel.`
- The date rule in `app/lib/validation.ts`, which the forms and the file share, refuses a day in the year 0000. The forms keep their message, "Enter a valid date", and a row gets the reason that a wrong date already has.

Consequences of the amendment:

- Any day that the app accepts, from 1 January 0001 to 31 December 9999, can be saved.
- `processImport` now calls `readCsvRows` (ADR 0041), so the reasons it gives are saved on the import.
- The forms do not check for a NUL. The database refuses it, and nothing is saved, as before.

## Amendment, 31 December 2026: the reasons about the header, and the rows kept

Nothing limited the reasons about the header. Each column that the app does not know gave a reason of its own, which quoted the column's whole name. A file of 1 MB made only of different column names gave about 219,000 reasons, 31 MB of JSON, all saved on the import. A file of one line of 1 MB with no comma gave one reason that quoted all of it. `readCsvRows` also kept rows that the app does not use: the blank ones, and those over the limit of 1,000.

Options for the unknown columns:

- A. One reason for all of them, which names the first 20 and counts the others. For: the list of reasons stays short, and still says what to correct.
- B. One reason for each of the first 20. Against: the same sentence would repeat up to 20 times.
- C. The whole list cut after 20 reasons. Against: the missing columns came last, so a header with many unknown columns would no longer say that `title` and `company` are missing.
- D. One reason with only the number of columns, for a header with more than six. Against: a person with one column too many would not see which one it is.

Decision: option A.

- The reason names the unknown columns in the order of the header, each different name once. A header with up to 20 of them shows them all, so a person corrects the file in one go, as with the invalid rows.
- A name is cut after its 50th character, and "…" follows it. That is enough to recognise the column, and 20 names of 50 characters give a reason of about 1,200. The cut counts code points, not the units of a JavaScript string. Most emoji take two units, so a cut by units can keep half of one, and PostgreSQL refuses that half in JSONB. The save would then fail each time, and the import would never end.
- The reasons about the header and the number of rows come in this order: the unknown columns, a missing `title`, a missing `company`, a column with no name, each repeated column, and no rows or too many. So there are at most nine. The missing columns come right after the unknown ones, because the two often go together: a header with `Title` has an unknown column and lacks `title`.
- The invalid rows get no limit of their own. A file has at most 1,000 rows, and their reasons quote no text of the file: 1,000 rows with five wrong cells each give 485 KB. A person still sees every invalid row at once.
- An import refused before this change keeps its reasons as they were saved.
- `readCsvRows` keeps the first 1,000 rows that are not blank, and only counts the others. `csv-parse` skips the empty lines, and the `on_record` function that `readCsvRows` gives it decides whether to keep each row. A row's number is the records read plus the empty lines skipped, two counts that `csv-parse` gives, so the numbers stay the same.
- The header is still read on its own, without skipping an empty line, so it is always row 1. Otherwise a file whose first line is empty, which is refused, would be accepted.

Consequences of the amendment:

- The reasons about the header and the number of rows take a few KB at most.
- A person whose header has more than 20 unknown columns sees the names of the others only after correcting the first 20 and sending the file again.
- The files that the app accepts, and the numbers of their rows, are the same as before.
