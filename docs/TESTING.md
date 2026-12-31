# Test plan

## How I work

1. Write one failing test that names a behaviour.
2. Write the smallest code that makes it pass.
3. Refactor with the tests green.
4. Commit. One behaviour per commit where practical.

Test first applies to the code under test, which in Checkpoint 1 is the input validation. The pages, the forms and the database wiring are checked by hand and by the end-to-end tests.

The page that reads from PostgreSQL is an async Server Component. Jest does not support those, and the Next.js documentation recommends end-to-end tests for them, so the test that could come before the page is an end-to-end test.

In Checkpoint 2, the ownership integration test was written after the feature, not before it. To show that it can fail, I removed `userId` from the `where` of the function that changed the stage: the test that changes another user's application failed. With `userId` restored, every test passed. That function is now part of the edit, and its tests are the editing ones below.

## Levels

| Level | What runs | Example in this project | Tool | Status |
|---|---|---|---|---|
| Unit | One function on its own. No database, no browser | A job title made only of spaces is rejected | Jest | Test first |
| Integration | Server code together with a real PostgreSQL test database. No browser | A user cannot edit another user's application, its stage included | Jest, with its own configuration | Added in Checkpoint 2, for the ownership rules |
| End-to-end | The whole app as a user sees it: a script drives a real browser against the running app and its database | Fill in the form, save, and see the application first in the list | Playwright | The landing page and the main flow, written after the features |
| Manual | The same path as end-to-end, done by hand in the browser and pgAdmin, with the result written down | The completion checklist from the brief | Browser, pgAdmin | Required by the brief; results in `docs/PROCESS.md` |

Manual checks and end-to-end tests cover the same ground. The difference is who runs them: a person, when they remember to, or a script, on every pull request.

Integration tests call the server code directly, so they reach cases that are awkward to produce from a browser, such as an unknown stage or an ID with no record.

## Facts behind the validation tests

Checked by running them in Node, not taken from memory.

What `formData.get(name)` returns:

| The request | The value |
|---|---|
| A text field with a value | A string, with any spaces the user typed |
| A text field left blank | An empty string |
| No field with that name | `null` |
| A file sent under that name | A `File`, not a string |
| A text area with line breaks, sent by Chrome | A string in which each line break is two characters, `\r\n`, although the browser counts one |

What `new Date(text)` does with a day:

| Text | Result |
|---|---|
| `2026-12-19` | 19 December 2026 at midnight UTC, whatever the time zone of the computer |
| `2026-02-30` | No error: it becomes 2 March 2026, so the day needs its own check before |

What Zod's `z.iso.date()` does:

| Text | Result |
|---|---|
| `2026-12-19`, `2028-02-29`, `0001-01-01` | Accepted |
| `0000-01-01`, `0000-12-31` | Accepted, although PostgreSQL has no year 0000, so the year needs its own check |
| `2026-02-30`, `2027-02-29` | Rejected: the day does not exist |
| `19/12/2026`, `2026-12-19T10:00:00Z`, an empty string | Rejected |

What the built-in URL parser does:

| Text | Result |
|---|---|
| `https://example.com/jobs/1` | Parses |
| `example.com`, `www.example.com/jobs`, `not a url` | Rejected: no scheme |
| `ftp://example.com/file`, `javascript:alert(1)`, `mailto:someone@example.com` | Parses: the parser accepts any scheme, so the scheme needs its own check |
| `http:example.com` | Parses, and becomes `http://example.com/` |
| `https://`, `http://exa mple.com`, an empty string, spaces only | Rejected |
| `  https://example.com  ` | Parses: the spaces around it are ignored |

How the parser reports its answer:

| Call | Text it can parse | Text it cannot parse |
|---|---|---|
| `new URL(text)` | Returns a `URL` object. In an `if`, an object is always true | Throws a `TypeError` with the message "Invalid URL". It never returns `null` or `false` |
| `URL.canParse(text)` | Returns `true` | Returns `false` |
| `URL.parse(text)` | Returns a `URL` object | Returns `null` |

`URL.canParse()` and `URL.parse()` are newer than `new URL()`. They were checked in Node 22, and the project uses Node 24. `parseHttpUrl`, in `app/lib/http-url.ts`, uses `new URL()` inside a `try`, and returns `null` when it throws.

What the `URL` object holds:

- `protocol` is the scheme, in lower case and with the colon. `HTTPS://Example.COM/Jobs/1` gives `https:`, and `ftp://example.com/file` gives `ftp:`.
- `href` is the normalised text. `https://www.google.co.uk` gives `https://www.google.co.uk/`, and `http:example.com` gives `http://example.com/`.

What a link does with `http:example.com`, stored as typed. It depends on the page that shows it:

| The page | Where the link points |
|---|---|
| `http://localhost:3000/` | `http://localhost:3000/example.com`: read as a path inside the same site |
| A page served over https | `http://example.com/` |

Checked in Node with `new URL(text, base)`, and by following the link in Chrome on both pages. The `href` form, `http://example.com/`, points to the same place on any page.

## Unit tests: create input

The create input has five fields: company, job title, URL, the date of the application and notes. The last three are optional. The stage is not one of them. The brief says every application starts as Saved, so nobody submits a stage on create and the database default sets it. The stage is validated when an application is edited (see "Unit tests: edit input").

Names only. Each one starts as a failing test.

In the test data, an empty string stands for a field left blank in the form, and `null` stands for a field that is missing from the request. They are two cases: the form can only produce the first.

A valid URL comes back in its normalised form, the `href` of the parsed URL: `http:example.com` comes back as `http://example.com/`, and `https://www.google.co.uk` gains a final slash. A URL field that is not text is treated as no URL.

A valid date comes back as a `Date` at midnight UTC of that day. Notes come back trimmed, with each line break as one character, and the characters are counted after both changes.

- accepts a company and a job title and returns them trimmed
- rejects the company %p, with `it.each`, for an empty value, `null` and spaces only
- rejects the job title %p, with the same three values
- reports every field that is wrong (no other test notices a function that stops at the first wrong field)

The URL:

- turns an empty value and `null` into `null`
- accepts an http and an https address
- rejects any other scheme, and text that is not a URL

The application date:

- turns an empty value and `null` into `null`
- turns a day into that day at midnight UTC, a 29 February in a leap year and the first day of the year 0001 included
- rejects %p, with `it.each`, for two days that do not exist, a day written as `19/12/2026`, a day with a time, and a word
- rejects %p, a day in the year 0000, with the message for a wrong date, with `it.each`, for `0000-01-01` and `0000-12-31`

The function accepted both days of the year 0000 before the rule for that year (ADR 0037, amendment of 28 December 2026). It accepted `0001-01-01` from the start, and that test failed when the rule refused every year that begins with `000`.

The notes:

- turns %p into `null`, with `it.each`, for an empty value, spaces only, line breaks only and `null`
- trims the notes and keeps the line breaks inside them
- turns the line breaks that a browser sends into single characters
- accepts 5,000 characters, and rejects 5,001
- leaves the surrounding white space out of the count
- counts each line break as one character

## Coverage

`npm test` runs the unit tests and measures coverage, because `collectCoverage` is set in `jest.config.ts`, so the CI workflow measures it too. `npm run test:coverage` gives the same report.

- The table at the end of the output is the summary: the share of statements, branches, functions and lines that ran, and the numbers of the lines that never ran. A branch is one side of a decision, such as each side of an `if`.
- The full report is `coverage/lcov-report/index.html`. It shows each file with the lines that never ran marked.
- The report lists only the files that a test imports. 100% for `validation.ts` says nothing about the rest of the app.
- Coverage shows which lines ran, not which behaviours are checked. Two cases from Checkpoint 1, both with 100%: a copy of the function that stopped at the first wrong field passed the first ten tests, and a copy that turned a missing job title into the text "null" passed the first eleven. With thirteen tests, each of five deliberate breaks is noticed by at least one test: stopping at the first wrong field, turning a missing field into text, returning the URL as typed, accepting any scheme, and not trimming.

## Unit tests: edit input

`validateApplicationEdit`, in `app/lib/validation.ts`, applies the rules of the create input and also checks the stage. The stage arrives as text, from a select. Nobody types it, but anyone can send other values.

- accepts each of the four stages, with the other fields validated
- turns the optional fields into `null` when they are emptied. `null` matters here: Prisma reads `undefined` as "leave this field alone", and the old value would stay
- rejects the stage %p, with `it.each`, for a name outside the four, a name in another case, an empty value, `toString`, `null` and the number 1
- rejects %p, a day in the year 0000, with the message for a wrong date, with `it.each`, for the two days of the create input
- rejects a wrong field when the stage is valid
- reports a wrong stage together with the other wrong fields

## Unit tests: CSV rows

In `app/lib/csv-rows.test.ts`. `readCsvRows`, in `app/lib/csv-rows.ts`, takes the bytes of a CSV file and returns either its applications, each with its row number, or the reasons for refusing the whole file. Each row goes through `validateApplicationEdit`, so the rules are the forms' own. Only the reasons for a wrong stage and a wrong date are the file's own (ADR 0037). `processImport` calls the function, and its own tests are under "Integration tests".

Each test builds its file from text, so every case is written out in full. The tests check the exact text of each reason, because a person reads it to correct the file.

A file is checked in three steps, and each step stops the next:

1. The text: not UTF-8, a NUL character, semicolons between the columns, or a malformed double quote, in that order. One reason, because the rest of the file cannot be read reliably.
2. The shape: every problem of the header, no rows, and more than 1,000 rows, reported together, in at most nine reasons.
3. The rows: every invalid row, each with one reason for each wrong column.

Names only. All but two were seen failing first, against a version of the function that accepted every file and returned no rows. The two written after their code, text after a closing double quote and each problem of the header named once, failed when that part of the code was removed.

The rules for the NUL character and for the year 0000 came later (ADR 0037, amendment of 28 December 2026). Their tests were seen failing first, against the function without them. A NUL in a cell and both days of the year 0000 were accepted. The other files with a NUL were refused for the wrong reasons: an unknown column whose name held the NUL, a double quote inside a cell, or semicolons. The file made only of NUL characters got four reasons.

The limits on the reasons about the header and on the rows kept came later still (ADR 0037, amendment of 31 December 2026). They changed the reasons that one earlier test expects, "reports every problem of the header at once", and added 20 tests. Of these 21, 18 were seen failing first, against the version without the limits, which gave each unknown column a reason of its own, quoted every name whole, put the missing columns last and kept every row. The other three, the two names of 50 characters and the double quote below empty lines, check what the change has to keep. They passed against that version, and failed against broken versions of the new one (see "How they were seen failing").

The header:

- accepts a file with only the title and company columns
- accepts the six columns in any order
- refuses a header with no %s column, and names it, with `it.each`, for `title` and `company`
- refuses a column whose name is not one of the six, and names it
- compares the names exactly, so %p has an unknown column and lacks a required one, with `it.each`, for `Title,company` and `title, company`
- refuses a column with no name
- refuses a column named twice, and names it
- names each problem of the header once, however often its column appears
- reports every problem of the header at once
- puts the unknown columns %p in one reason, in the order of the header, with `it.each`, for two and three columns
- names the first 20 of %i unknown columns, and counts any others, with `it.each`, for 20, 21 and 30
- names an unknown column that appears twice once, and counts it once, in a header %s, with `it.each`, for a header with two different unknown names and one with 20
- quotes a column name of %s whole, with `it.each`, for 50 characters and 50 emoji
- cuts a column name of %s after the 50th, and adds "…", with `it.each`, for 51 characters and 51 emoji
- gives the missing columns right after the unknown ones
- gives nine reasons, in order, for a file with every kind of problem in its header and no rows. The repeated columns are not in the app's own order, so the test also shows that their reasons follow the header
- gives four reasons for a file of 1 MB made only of different column names. The file has 209,715 names of four characters, so its first reason ends with "and 209,695 more"
- quotes only the first 50 characters of a column name of 1 MB
- refuses a file whose first line is empty, because the header is always row 1
- refuses a file separated by semicolons, and asks for commas
- asks for commas when a file separated by semicolons has a cell in quotes. Read whole, such a file breaks at the quote first, so the header is read on its own before the rest

The text:

- accepts a file that begins with a byte order mark, and reads its first column as title
- refuses a file that is not UTF-8, and asks for UTF-8, with `Café` saved as Windows-1252
- refuses %s, and says that the file has a character that cannot be saved, with `it.each`, for a NUL in a cell, a NUL in the header, two UTF-16 files with no byte order mark, one with its header in double quotes and one with semicolons between its columns, and a file made only of NUL characters
- refuses a UTF-16 file with a byte order mark as not UTF-8, although it is full of NUL characters
- accepts rows that end in %s, with `it.each`, for CRLF, LF, and both in the same file
- reads a cell in double quotes whole, with its commas, doubled quotes and line breaks
- refuses an unclosed double quote, and gives the row where the quoted cell begins
- refuses a double quote inside a cell that is not in quotes, and gives its row
- refuses text after the closing double quote of a cell, and gives its row
- refuses %s, and says that it has no rows, with `it.each`, for an empty file, a header with no rows, with and without a line break, and a file whose rows are all blank

Row numbers:

- numbers the header row 1 and the first row below it 2, as a spreadsheet does
- counts a notes cell with a line break as one row
- skips the blank row %p, and counts it in the numbering, with `it.each`, for an empty line, `,`, `,,,` and spaces
- counts the empty lines above an unclosed double quote. Lines 2 and 4 are empty, and the quote opens on line 5
- accepts 1,000 rows below the header
- refuses 1,001 rows below the header, and gives the limit
- leaves blank rows out of the limit
- gives the rows the same numbers each time it reads the same file

The rules of each row:

- refuses a row with %s cells than the header, and gives both numbers, with `it.each`, for more and fewer
- trims the job title and the company, and turns empty optional cells into null
- refuses an empty %s, with the form's reason, with `it.each`, for the job title and the company
- accepts an https URL, in the form the forms save it
- refuses the URL %p, with the form's reason, with `it.each`, for an `ftp:` address and one with no scheme
- accepts notes of 5,000 characters, counting each line break as one
- refuses notes of 5,001 characters, with the form's reason
- accepts the stage %s, with `it.each`, for the four
- gives an empty stage cell the stage Saved
- refuses the stage %p, and lists the four, with `it.each`, for `applied`, `toString`, `Archived` and ` Applied`
- turns the date %p into that day at midnight UTC, with `it.each`, for `2026-12-19` and `0001-01-01`
- refuses the date %p, and shows the format with an example, with `it.each`, for `19/12/2026`, `2026-02-30`, `0000-01-01` and `0000-12-31`
- lists every invalid row in order, with each wrong column and its reason
- does not check the rows of a file that has a problem

The rows kept:

- a process with 50 MB of memory reads a file of 1 MB with %s, with `it.each`, for only line breaks, the header and then only line breaks, and 524,285 rows. Each file has exactly 1,048,576 bytes. esbuild puts the function in one file, and Node runs it in a process of its own, started with `--max-old-space-size=50`, which limits the memory of its JavaScript objects. The third file has only `title` in its header, so it also lacks `company`

### Facts behind these tests

Checked by running them in Node with `csv-parse` 7.0.3, and in the package's own type definitions. `readCsvRows` reads the text twice. The first time it reads only the header, and skips no line, so the header is always row 1. The second time it reads the whole text and skips the empty lines, and an `on_record` function keeps the first 1,000 rows that are not blank and counts the others. In that second read, a row's number is `records + empty_lines`: the records read so far, the row's own included, plus the empty lines skipped so far.

| The input | What happens |
|---|---|
| A file whose first line ends in CRLF and a later one in LF, with the default options | `csv-parse` takes CRLF from the first line as the only line ending, and reads the LF as part of a cell: `Acme\nQA` |
| The same file, with `record_delimiter: ["\r\n", "\n"]` | Each line is a row |
| An empty line, with `skip_empty_lines` off, its default | A record of one empty cell |
| An empty line, with `skip_empty_lines: true` | No record. The line adds one to `empty_lines`, a count that `on_record` receives and that the errors carry |
| A row of commas only, `,,,` | A record of empty cells. `skip_empty_lines` does not skip it |
| An `on_record` function that returns `null` | `csv-parse` keeps nothing for that record, and still counts it in `records` |
| An unclosed double quote | The error `CSV_QUOTE_NOT_CLOSED`. Its message names the last line of the file. Its `records` is the number of records read before the one where the quote opens, and its `empty_lines` the number of empty lines skipped before it |
| A double quote inside a cell that is not in quotes | The error `INVALID_OPENING_QUOTE`. Its message names a line of the text, which is not the spreadsheet's row after a cell with a line break |
| Text after a closing double quote, as in `"Dev"x` | The error `CSV_INVALID_CLOSING_QUOTE` |
| The option `to: 1` | Reads the header and stops, even when a later row has a malformed double quote |
| An empty text | No records, and no error |
| `max_record_size` | 0 by default: no limit, so an unclosed double quote is reported at the end of the file, not at a size |
| `new TextDecoder("utf-8", { fatal: true })` on bytes that are not UTF-8, such as `é` saved as Windows-1252, the byte `E9` | Throws a `TypeError` |
| The same decoder on a file that begins with `EF BB BF` | Leaves the byte order mark out of the text, because `ignoreBOM` is false by default |
| The same decoder on UTF-16 text in ASCII characters, with no byte order mark | Accepts it, with a NUL after each character. With the byte order mark, `FF FE`, it throws |

### How they were seen failing

Once every test passed, the function was broken in these ways, one at a time. Each time the tests named here failed, and every test passed again once the code was restored.

| The fault | The tests that failed |
|---|---|
| The line endings left to `csv-parse` | accepts rows that end in CRLF and LF in the same file |
| The row of a quote error taken from the line in `csv-parse`'s error | the unclosed double quote, which named row 6, the last line, instead of row 3; the one below empty lines, which named row 6 instead of row 5; and the double quote inside a cell, which named row 4 instead of row 3 |
| The empty lines left out of the row of a quote error | the unclosed double quote below empty lines: it named row 3 instead of row 5 |
| The empty lines left out of a row's number | skips the blank row "", which numbered the next row 3; and the same numbers each time |
| A header read that skips empty lines too | refuses a file whose first line is empty: the file was accepted, with the names of its columns as the first application |
| The reader that keeps every row | the three files of 1 MB read with 50 MB of memory |
| The semicolons checked only after the whole file is read | asks for commas when a file separated by semicolons has a cell in quotes: it gave the reason for a double quote on row 2 |
| Rows of commas or spaces counted as rows | a file whose rows are all blank; the blank rows `,`, `,,,` and "  ,  "; and blank rows left out of the limit |
| A decoder that does not refuse invalid UTF-8 | refuses a file that is not UTF-8: the company was read as `Caf�`; and the UTF-16 file with a byte order mark, which got the reason for a NUL |
| The NUL looked for before the check for UTF-8 | the UTF-16 file with a byte order mark: it got the reason for a NUL |
| The NUL looked for only after the whole text is read | the two UTF-16 files with no byte order mark: they got the reasons for a double quote and for semicolons |
| The NUL looked for only in the header | a NUL in a cell: the file was accepted |
| Every year that begins with `000` refused | turns the date 0001-01-01 into that day |
| A decoder that keeps the byte order mark | accepts a file that begins with a byte order mark: the first column was read as an unknown name |
| Only the first problem of the header reported | both cases of "compares the names exactly"; each problem of the header named once; every problem of the header at once; the missing columns right after the unknown ones; the nine reasons; the two headers of 1 MB; and the file whose first line is empty |
| The repeated columns given in the app's own order | the nine reasons |
| An unknown column named each time it appears | each problem of the header named once; and both headers with an unknown name twice |
| A name cut after its 49th character | both names of 50, both of 51, and the column name of 1 MB |
| A name cut with `slice(0, 50)`, which counts the units of a JavaScript string | the names of 50 and of 51 emoji: each was cut after its 25th emoji |
| The rows checked until the first invalid one | lists every invalid row in order |
| A blank row that does not allow spaces | a file whose rows are all blank; and the blank row "  ,  " |
| No default stage | gives an empty stage cell the stage Saved, and the other 21 tests of a file accepted with no stage |
| The forms' reasons for the stage and the date | the four stage refusals, the four date refusals, and every invalid row in order |

## Unit tests: record id

In `app/lib/record-id.test.ts`. `parseRecordId`, in `app/lib/record-id.ts`, checks the id of an edit and of a delete, which arrives as text from a hidden field, and the id in the address of the edit page and of the page of a refused import.

Why the id is validated although the database generates it: autoincrement decides the id of a new row. The id of an edit or a delete arrives in a request, as text, and a request can be written by hand with any value.

- accepts a whole number written as text
- accepts the first id, 1
- accepts the largest id that a PostgreSQL integer holds, 2147483647
- rejects the first id above it, 2147483648
- rejects the id 0
- rejects the id %p, with `it.each`, for `abc`, `1.5`, `-3`, an empty value, ` 12` with a leading space, and `1e3`
- rejects %p, which is not text, with `it.each`, for the number 12, `null` and `undefined`

## Unit tests: http and https addresses

In `app/lib/http-url.test.ts`. `parseHttpUrl`, in `app/lib/http-url.ts`, is used twice: by the validation of both forms, before a URL is saved, and by the list, before a saved URL becomes a link. The second check covers a value written to the database by another route, such as pgAdmin.

- accepts an https and an http address, with `it.each`
- gives the host name of the address, which the list shows as the link's text
- rejects `javascript:`, `data:`, `ftp:` and `mailto:` addresses, with `it.each`
- rejects text that is not a full address, with `it.each`, for `example.com/jobs`, `not a url` and an empty value

## Unit tests: the day of an application

In `app/lib/application-day.test.ts`. `app/lib/application-day.ts` turns the stored date into the text in the list and into the value of the date field. Both use UTC, because Prisma returns the day as midnight UTC: in a time zone behind UTC, local time would show the day before. The tests were also run with the computer's time zone set to Los Angeles.

- writes a day as text, such as 19 December 2026, with `it.each`
- gives a day back to the date field unchanged, with `it.each`
- leaves the date field empty when there is no date

## Unit tests: database connection string

In `app/lib/database-url.test.ts`. `databaseUrl`, in `app/lib/database-url.ts`, gives the app and the Prisma CLI the same connection string: `DATABASE_URL` when it is set, or one built from the five `DATABASE_` variables of the deployed tasks (ADR 0016, ADR 0018).

- returns `DATABASE_URL` unchanged when it is set
- returns `undefined` when no database variable is set
- treats an empty `DATABASE_URL` as not set
- builds the URL from the separate variables, with the password encoded and TLS required
- throws an error that names only the missing variables

The test password, `p@ss/w:rd`, contains `@`, `/` and `:`, which would break the connection string if they were not percent-encoded.

## Unit tests: sign-in attempt

In `app/lib/login-attempt.test.ts`. `parseLoginAttempt`, in `app/lib/login-attempt.ts`, reads the short-lived cookie in which `/auth/sign-in` keeps the `state` value and the PKCE verifier, before `/auth/callback` uses them. A visitor can change a cookie, so its value is checked before it is used. When it is not valid, the callback treats the sign-in as failed.

- returns the state and the code verifier of a valid cookie
- leaves out any other field
- returns null for %s, with `it.each`, for a missing cookie, an empty cookie, text that is not JSON, a number, `null`, a missing state, a missing code verifier, a state that is not text, an empty state and an empty code verifier

## Unit tests: the size of an upload

In `app/lib/upload-limit.test.ts`. `checkUploadFile`, in `app/lib/upload-limit.ts`, is the check that the import page makes before it asks for a signature. `MAX_UPLOAD_BYTES` is the limit that the page and the signed policy share (ADR 0040).

- refuses when no file is chosen, with "Choose a CSV file."
- refuses a file of 1,048,577 bytes, with "Choose a file of 1 MB or less."
- accepts a file that is %s, with `it.each`, for exactly 1,048,576 bytes and an empty file
- allows 1 MiB

All four were seen failing first, against a version that refused every file with no message and set the limit to 0.

## Unit tests: the upload's signature

In `app/lib/s3-upload.test.ts`. `signUpload` and `importsBucket`, in `app/lib/s3-upload.ts`. The tests sign with an S3 client that has fake credentials and the Region `eu-west-2`. Signing a policy reads no network, so nothing reaches AWS. `Date.now` is fixed, so the dates in the form and the policy are known.

- signs a form for the bucket's address: the URL, the bucket, the key, the algorithm, the credential's scope and the date
- allows from 0 to 1,048,576 bytes, for the bucket and the exact key, for 5 minutes. The policy, decoded from base64, holds `content-length-range`, the bucket and the key, no `starts-with` condition, and an expiry 5 minutes after the signature
- reads the bucket's name from `IMPORTS_BUCKET`
- is missing when `IMPORTS_BUCKET` is missing
- is missing when `IMPORTS_BUCKET` is empty

How they were seen failing:

| The version | The tests that failed |
|---|---|
| `createPresignedPost` with neither conditions nor an expiry | the policy test, on the expiry: 1 hour, the SDK's default |
| The same with the 5 minutes | the policy test, on the size range |
| A `starts-with` condition on the key added | the policy test, on `starts-with` |
| Another bucket signed | both signing tests, on the address and on the bucket's condition |
| `IMPORTS_BUCKET ?? null` | the empty `IMPORTS_BUCKET`: it gave `""` |
| A fixed bucket name returned | the three tests of `importsBucket` |

The first signing test passed against the first version, because the address, the bucket field and the credential come from the SDK. It failed when another bucket was signed.

## Unit tests: the import message

In `app/lib/import-message.test.ts`. `readImportMessage`, in `app/lib/import-message.ts`, reads the body of a message of the import queue. It gives the bucket and the key of each file that S3 announces, or says that the message is the one that S3 sends to test the notification, `s3:TestEvent`. S3 writes the key as in a URL, with `+` for a space, so the function decodes it (ADR 0042).

- gives the bucket and the key of the file that S3 announces
- reads the key %s, encoded as in a URL, as %s, with `it.each`, for `42/a+file%C3%A9`, which is `42/a fileé`, and `42/1%2B1`, which is `42/1+1`
- gives both files of an event with two records, in order
- recognises S3's test message
- fails for %s, with `it.each`, for text that is not JSON, an empty text, JSON that is neither of the two, another event of S3, `null`, records that are not a list, an event with no records, a record with no key, with an empty key and with no bucket, a record that is `null`, a second record with no key, and a key that is badly encoded

All 18 were seen failing first, against a version that gave no files for any body. Then the function was broken in these ways, one at a time, and every test passed again once the code was restored:

| The fault | The tests that failed |
|---|---|
| The key not decoded | both encoded keys, and the key that is badly encoded |
| `+` turned into a space after the decoding, not before | the key `42/1%2B1` |
| `+` left as it is | the key `42/a+file%C3%A9` |
| Only the first record read | the event with two records, and the second record with no key |
| The records read from the last to the first | the event with two records |
| The test message not recognised | its own test |
| Any message with an `Event` taken for the test message | another event of S3 |
| An empty list of records accepted | an event with no records |
| Neither the bucket nor the key checked | the five records that lack one |
| Only the key checked | a record with no bucket |
| An empty key accepted | a record with an empty key |
| A fixed bucket name returned | the first test |
| Text that is not JSON taken for the test message | text that is not JSON, and an empty text |

## Unit tests: the date and time of an import

In `app/lib/import-time.test.ts`. `formatImportTime`, in `app/lib/import-time.ts`, writes the date and time in London that names an import (ADR 0044).

- writes a winter time as `GMT`, with `it.each`, for 31 December 2026 at 14:05 and 1 January 2027 at 00:05
- writes a summer time as `BST`, one hour ahead of UTC, with `it.each`, for 14:05 UTC, which is 15:05, and 23:30 UTC, which is 00:30 of the next day
- tells apart the two times that a clock in London shows twice when summer time ends

All five were seen failing first, against a version that wrote the time in UTC, with no time zone.

## Unit tests: an import in the list

In `app/lib/listed-import.test.ts`. `toListedImport`, in `app/lib/listed-import.ts`, turns a stored import into what the list shows: its name, its state and its count (ADR 0044).

- shows an import in progress as in progress just before 16 minutes, and as not finished at exactly 16
- shows a finished and a refused import as they are when they are %i ms old, with `it.each`, for 0, 16 minutes and a year
- gives a finished import with a row count of %i the count %s, with `it.each`, for `1 application`, `3 applications` and `1,000 applications`
- names an import by the date and time of its upload in London, and keeps its id

All eight were seen failing first, against a version that showed every import as in progress, named it by its date in UTC and gave no count. The first also failed with the deadline set to 14 minutes, and to 16.

## Unit tests: the changes to announce

In `app/lib/import-changes.test.ts`. `describeChanges`, in `app/lib/import-changes.ts`, compares the list with the one read before, and writes what the visually hidden paragraph announces (ADR 0044).

- names an import in progress that has changed to %s, with the whole text, with `it.each`, for the three other states
- names an import shown as not finished that ends after all
- names every import that has changed, in the order of the list
- leaves out an import that keeps its state
- says nothing when no import has changed
- says nothing of a new import that is in progress
- names a new import that had already ended when it was first read

All nine were seen failing first, against a version that announced the whole list each time.

## Integration tests

Checkpoint 1 left them out: the unit tests covered the rules, and the manual checks covered the path. They came back in Checkpoint 2, because a user reading and updating only their own applications is a rule that needs server code and a database to be proved.

They call the functions in `app/lib/applications.ts`, `app/lib/imports.ts`, `app/lib/process-import.ts` and `app/lib/import-worker.ts` directly, so the Server Actions and the worker's entry file stay thin. The tests of the imports' rules write with Prisma directly instead, because they check the database's own rules.

### Written

In `app/lib/applications.integration.test.ts`:

- a new application keeps its date and its notes. The day is also read from PostgreSQL as text, to show that it is the same day
- a new application can have neither a date nor notes
- the database refuses empty notes, notes made only of white space and 5,001 characters, with `test.each`. These tests write with Prisma directly, because the validation would stop the values first
- the database accepts notes of 5,000 characters
- the list shows the applications of one import in the order of the file, also after the first of them is edited
- in the list, an application added after an import stays above its applications, and one added before it stays below
- a user can delete their own application: the result is `true`, and the row is gone
- deleting one application leaves the user's other applications
- a user cannot delete another user's application: the result is `false`, and the row is still there
- deleting a missing application gives the same result as another user's
- a user can read the details of their own application
- another user's application reads the same as a missing application: both give `null`
- a user can edit their own application, its stage included
- a user can remove the date and the notes of their own application
- a user cannot edit another user's application, its stage included: the result is `false`, and the row stays exactly as it was
- editing a missing application gives the same result as another user's

To show that the reading and editing tests can fail, `userId` was removed from the `where` of `findApplication` and `setApplicationDetails`: the two tests about another user's application failed. With it restored, every test passed.

The tests for the date and the notes were written before the change to `findApplication` and `setApplicationDetails`. The three that read, edit and empty the two fields failed first. The type check does not find that fault: both functions name their fields one by one, and a field left out is not an error.

The first test of the list's order failed before the change to `listApplications`: once the first application was edited, it moved below the others. The second passed before the change, because it checks what the new order has to keep. It failed when the list was sorted by the row number before the time: the application added after the import moved below it. Both failed when the last row came first.

In `app/lib/imports.integration.test.ts`, the rules of ADR 0038. A test that expects a refusal checks the name of the constraint in the error, so that another constraint cannot pass for it.

A row saved twice:

- the database refuses the same row of the same import saved twice, and the import keeps one application for that row
- the database accepts two rows of the same import
- the database accepts the same row number in two imports
- the database accepts two applications with neither an import nor a row number
- the database refuses an application with %s, with `test.each`, for an import and no row number, and a row number and no import

The owner and deleting:

- the database refuses a row of an import that another user owns
- the database refuses to delete an import that has applications, and the import and its application stay
- deleting a user deletes their imports and the applications of those imports, and leaves another user's

The imports table:

- a new import is in progress, with its owner and its file key, and no row count and no reason
- a new import written in SQL is in progress too
- the database refuses a second import with the same file key, from %s, with `test.each`, for the same user and another user
- the state check accepts %s, with `test.each`, for a finished import with a row count of 1 and of 1,000, and a refused import with only file problems and with only invalid rows
- the state check refuses %s, with `test.each`, for ten imports that fill the wrong columns for their state
- a refused import keeps %s exactly as readCsvRows gives them, with `test.each`, for its file problems and its invalid rows

These tests were written against the new schema, so each was seen failing on the test database with one rule changed at a time, and passing again once the rule was put back:

| The rule changed | The tests that failed |
|---|---|
| The unique index on the import and the row number removed | the same row of the same import: the second save was accepted |
| The same index on the import only | two rows of the same import |
| The same index on the row number only | the same row number in two imports |
| The same index with `NULLS NOT DISTINCT` | two applications with neither an import nor a row number |
| `application_import_row_check` removed | both applications with one of the two columns: each was accepted |
| The composite foreign key removed | a row of an import that another user owns: it was accepted |
| The composite foreign key with `ON DELETE CASCADE` | deleting an import that has applications: the delete was accepted |
| The owner key of `imports` with `ON DELETE RESTRICT` | deleting a user: the delete was refused by `imports_user_id_fkey` |
| The database's default state set to `Refused`, with the state check removed | a new import written in SQL: its state was `Refused` |
| The schema's default state set to `Refused`, and the client generated again | a new import: its state was `Refused` |
| The unique index on the file key removed | both cases of a second import with the same file key |
| A state check that allows only 2 to 999 rows and needs both reasons | the four accepted states |
| The state check removed | the ten refused states: each was accepted |
| The two reason columns as `VARCHAR(40)` | both refused imports: the reasons were too long to keep |

Starting an import, with `startImport` (ADR 0040). Each test gives it an S3 client of its own: one with fake credentials, or one whose credentials fail. None depends on the AWS settings of the terminal that runs it. `IMPORTS_BUCKET` is set for each test, and put back after it.

- signs a form for a key of the user's id, a slash and a UUID, and records the import in progress with that key
- gives two imports of the same user different keys
- records no import when the signing fails, and the error reaches the caller
- answers that importing is not available, and records no import, when the bucket's name is %s, with `test.each`, for missing and empty

The five were seen failing first, against a version that recorded the import before it signed, with the key `<user id>/file`, and used a bucket name of its own when `IMPORTS_BUCKET` was missing. The first failed on the key, the second on the unique file key, the third on the import left in progress, and the last two because the version signed a form instead of refusing.

Reading the imports, with `listImports` and `findRefusedImport` (ADR 0044):

- the list gives the user's 20 most recent imports, newest first, and none of another user
- the list shows an import in progress as not finished once it is 16 minutes old, and does not store it
- the list gives no import to a user who has none, while another user has one
- a user can read %s, for their own refused import, with `test.each`, for the problems of its file and its invalid rows
- an import that is %s reads like a missing one, with `test.each`, for in progress and finished
- another user's refused import reads like a missing one

All eight were seen failing against a version that listed every user's imports, oldest first and with no limit, and that found any import, whatever its owner and its state, with `null` in the place of an empty list of reasons. Then the queries were broken in these ways, one at a time, and every test passed again once the code was restored:

| The fault | The tests that failed |
|---|---|
| The owner left out of both queries | the 20 most recent imports, the user who has none, and another user's refused import |
| The list sorted by the import's id | the 20 most recent imports |
| The import's age ignored | the import that is 16 minutes old, which was shown as in progress |
| A late import refused in the database when the list is read | the same test, on the stored state |
| The state left out of the second query | the import in progress and the finished one |

In `app/lib/process-import.integration.test.ts`, `processImport` (ADR 0041). Each test creates an import and gives the function its key and the bytes of a file, so none needs S3 or SQS.

A valid file:

- a valid file becomes one application for each row, with its fields and its row number, and finishes the import with their number. The file has the six columns and a blank row in the middle, so the second application has row number 4
- the applications belong to the import's owner, even when the file key starts with another user's id
- the first and the last day that a date can have are saved, and PostgreSQL gives the same days back, for `0001-01-01` and `9999-12-31`

A refused file:

- a file with %s refuses the import, with exactly what readCsvRows gives, and saves no application, with `test.each`, for a problem, and one invalid row among valid ones
- a file with several invalid rows refuses the import, and every invalid row is saved with all its reasons, in order
- a file with nine problems refuses the import, and the nine reasons are saved, in order
- a column name with an emoji as its 50th character refuses the import, and the saved reason quotes the first 50 characters, the emoji whole
- a missing file refuses the import, and asks for the file again
- a file with %s refuses the import, with the NUL reason as its only file problem, with `test.each`, for a NUL in a cell, and UTF-16 text with no byte order mark

The same file again:

- processing a finished import again with %s changes nothing: an edit stays, and a deleted application does not come back, with `test.each`, for the same file and no file
- processing a refused import again with %s changes nothing: it keeps its reasons, and no application is saved, with `test.each`, for the same file, a valid file and no file
- a key that no import has makes the function fail with %s: the error names the key, and nothing is saved, with `test.each`, for a valid file, a refused file and no file
- two runs of the same file at the same time save each row once, and neither fails. A transaction holds the import's row until PostgreSQL's `pg_stat_activity` shows that both runs wait for it, so they always overlap

A save that fails in the middle:

- when the database refuses %s, nothing is saved and the import stays in progress, and the next run saves every row once, with `test.each`, for a row, and the state `Finished`. A temporary check constraint, `forced_failure_check`, makes the database refuse it, and is removed after each of these tests, even one that fails

The deadline of 15 minutes (ADR 0044). These tests set the age of an import by moving its `created_at` back:

- a valid file is saved while its import is 14 minutes 50 seconds old
- at 15 minutes 10 seconds, a valid file refuses its import, with the reason for the deadline, and no application is saved
- the time that the reading of the file takes counts towards the deadline. The import is 14 minutes 50 seconds old at the start, and the clock moves 20 seconds on while the file is read, so the valid file is refused
- at 15 minutes 10 seconds, %s refuses its import with its own reasons, with `test.each`, for a file with a problem, a file with an invalid row and a missing file
- a %s import that is 15 minutes 10 seconds old does not change when it is processed again with %s, with `describe.each` and `test.each`, for a finished and a refused import, each with a valid file, a refused file and no file

Of the first 22, 19 were seen failing first, against a version that saved nothing and always answered `Finished`. The other three, the several invalid rows, the nine problems and the emoji, came with the limits on the reasons (ADR 0037, amendment of 31 December 2026), and compare the whole text of each reason. The nine problems and the emoji failed first, because `readCsvRows` still put the missing columns last and quoted the name whole. The several invalid rows passed at once, because `processImport` already saved every one of them. Then `processImport`, or the reasons that `readCsvRows` gives it, were broken in these ways, one at a time, and every test passed again once the code was restored:

| The fault | The tests that failed |
|---|---|
| The rows numbered by their position among the rows saved | the valid file: the second application had row number 3 |
| The row count taken from the last row's number | the valid file: 3 instead of 2 |
| The owner taken from the file key | the import's owner: the composite foreign key refused the rows. With that key removed from the test database, the import's owner got no application |
| The day built with `Date.UTC`, which reads the year 1 as 1901 | the first and the last day |
| The reasons shortened before they are saved | the eight refusals, and the three cases of a refused import processed again, which compare the reasons too |
| Only the first problem of the file and the first invalid row saved | the nine problems, and the several invalid rows. No other test has more than one |
| Only the first reason of each invalid row saved | the one invalid row among valid ones, the several invalid rows, and the three cases of a refused import processed again |
| A column's name cut with `slice(0, 50)` | the emoji: PostgreSQL refused the reason, with "invalid input syntax for type json", and the function failed |
| A missing file read as an empty one | the missing file: it got the reason for a file with no rows |
| No check for the NUL in `readCsvRows` | both files with a NUL: PostgreSQL refused the row of the first and the reason of the second, and the function failed |
| The update matching the key and not the state | the finished and the refused imports processed again, and the two runs at the same time |
| The file saved over a finished or a refused import, skipping the rows already there | the finished and the refused imports processed again: the deleted application came back, and a refused import became finished |
| A key that no import has answered as already processed | its three cases |
| Prisma's own error, `P2025`, left to reach the caller | the same three, because that error does not name the key, the finished and the refused imports processed again, and the two runs at the same time |
| The state read first, and the import then updated by its key alone | only the two runs at the same time: the second failed on the unique constraint. With that constraint removed from the test database, both runs answered `Finished` |
| The state saved first, and the rows after it | only the refused row: the import was finished, with no application |
| The rows saved first, and the state after them | the refused state: the three applications stayed, with the import in progress; and the two runs at the same time |
| Every database error answered as already processed | both saves that fail in the middle |

The 12 tests of the deadline were written before it. Two failed against the code of that moment, the late valid file and the reading of the file, because both files were saved. The other ten passed, because they check what the deadline must not change. They were seen failing in the same way, one fault at a time:

| The fault | The tests that failed |
|---|---|
| The time taken before the file is read | only the reading of the file: it was saved |
| The deadline applied to every file | the three late files with reasons of their own |
| No update that looks at the state | the six late imports that had already ended |
| The late refusal matching the key and not the state | the finished and the refused imports processed again with a valid file, late or not, the two runs at the same time, and two tests of the worker: `import_state_check` refused the update |
| Every valid file that matches no import in time taken for a late one | the same imports processed again with a valid file, the two runs at the same time, and the key that no import has, with a valid file |
| A late file not refused | the late valid file and the reading of the file: both were answered as already processed |
| A deadline of 14 minutes | the file at 14 minutes 50 seconds, which was refused, and the two late refusals, whose reason said 14 |
| A deadline of 16 minutes | the late valid file and the reading of the file: both were saved |

In `app/lib/import-worker.integration.test.ts`, `runImportWorker`, the loop of the background worker (ADR 0042). Each test starts the loop with the test database, a folder of its own for the sign of life, and clients that send their requests to a local server, `e2e/fake-aws-server.ts`, which answers in the place of SQS and S3:

- A test gives the server the queue's answers, in order: a message, no message or a refusal. Once they are used up, the server holds the worker's next request, as the queue does while it has no message. The test then knows that the worker has finished its work, with no wait of a fixed time.
- The server holds the files of S3, each under its bucket and its key. For a key with no file it answers `NoSuchKey`, and for a file marked as refused `AccessDenied`, as S3 does.
- The server records each request, and a test can look at the database or at the sign of life before the request is answered.

A file and its message:

- a valid file becomes one application for each row, and its message is deleted only when the import is finished. The state is read from the database as the request to delete the message arrives
- a file with an invalid row refuses the import, and its message is deleted
- a file that S3 no longer has refuses the import, asks for the file again, and its message is deleted
- a message that fails stays in the queue, and the next one is processed, when %s, with `test.each`, for S3 refusing to give the file, no import with the key, the database refusing the save, and a message that cannot be read. The database refuses the save with the temporary constraint of the tests above
- the same message delivered twice saves each row once, and is deleted both times
- when the queue refuses to delete a message, the worker logs the error and goes on, and the next delivery saves nothing and is deleted
- S3's test message is deleted, and S3 receives no request
- a message with two files is deleted only after both have ended
- when the first of two files fails, the second is still processed, and the message is not deleted
- every request asks for one message: the first does not wait, and the others wait up to 20 seconds

The start and the sign of life. In all of these but the second and the last, the server looks for the sign of life as each request arrives, and removes it, so the next request shows whether the worker has written it again:

- while the queue refuses the requests of the start, the worker logs the error, tries again and gives no sign of life
- with no address for the queue, the worker stays running, names the missing variable and gives no sign of life
- the sign of life is written again at each turn, with an empty queue and after an error of the queue
- the sign of life is written again after a file that has %s, with `test.each`, for ended and failed
- the sign of life is written after the last file, before its message is deleted
- while S3 does not answer, the sign of life is not written again. The message comes with the queue's second answer, so its file is read in an ordinary turn, not at the start

Of the 20, 19 were seen failing first, against a version that asked for up to 10 messages at a time, waited 5 seconds, deleted each message without reading it, hid every error and gave no sign of life. The test of S3's test message passed against it, and failed when that message was left in the queue. Then the loop was broken in these ways, one at a time, and every test passed again once the code was restored:

| The fault | The tests that failed |
|---|---|
| The message deleted before its files are read | the valid file: its import was still in progress at the delete; the failures other than the message that cannot be read; both tests of two files; and the three signs of life after a file |
| The message deleted even when a file failed | the same three failures, and the first of two files that fails |
| A message that cannot be read deleted | its own case |
| The message deleted after its first file | the two files: the second import was still in progress at the delete; and the sign of life after a file that has ended |
| The files after a failed one skipped | the first of two files that fails, and the sign of life after a file that has failed |
| A missing file taken for a failure | the file that S3 no longer has |
| Every error of S3 taken for a missing file | S3 refusing to give the file, and the first of two files that fails |
| An import already processed taken for a failure | the same message delivered twice, and the refused delete |
| A refused delete taken for a failed turn | the refused delete: the worker logged the wrong error |
| S3's test message left in the queue | its own test |
| Up to 10 messages asked for at a time | the test of every request, and the five tests that look for the sign of life at each request |
| A first request that waits | the same six |
| No request that waits | the test of every request, the start, each turn, and the sign of life after the last file |
| The first sign of life given before the queue has answered | the five tests that look for the sign of life at each request |
| Each turn's sign of life given after the queue has answered | each turn, and the sign of life after the last file |
| No sign of life after a file | after a file that has ended, after one that has failed, and after the last file |
| A sign of life only after a file that has ended | after a file that has failed |
| The last sign of life given after the message is deleted | after the last file |
| The sign of life given by a timer, from the queue's first answer or only once the start has ended | while S3 does not answer, and no other test |
| An error at the start that ends the worker | the start, and no address for the queue |
| An error of the queue that ends the worker | each turn |
| The queue's address not checked | no address for the queue |
| The bucket's name fixed, not read from the message | 15 tests |
| The message of the first request ignored | 15 tests |
| Every file read as an empty one | 12 tests |
| The outcome not logged | the valid file, the file with an invalid row, and the same message delivered twice |

### Facts behind the import tests

Checked on the test database with Prisma ORM 7.10.1.

| The input | What happens |
|---|---|
| `prisma.import.create()` with no state, while the database's default is another state | The import has the schema's default, `InProgress`: Prisma sends the default itself. The database's default applies only to a row written another way, such as SQL, so a separate test writes one in SQL |
| The two reason columns as `TEXT` instead of JSONB | The reasons still come back unchanged through Prisma, which turns the JSON into text and back. The round-trip test shows that the reasons are kept, not that the columns are JSONB |
| A unique or a foreign key violation | Prisma's error names the constraint, as in "Unique constraint failed on the constraint: `applications_import_id_row_number_key`" |
| A check constraint violation | Prisma's error quotes PostgreSQL's message, which names the constraint |
| `prisma.import.update()` that also creates applications, with `createMany` inside it | One transaction: an `UPDATE` that matches the file key and the state, one `INSERT` with every row, and a `COMMIT`. A list of rows in `create` sends the same SQL |
| The same update, when nothing matches | A `ROLLBACK` and the error `P2025`, both when no import has the key and when its import is no longer in progress |
| The same update, with a time for `createdAt` in its `where` | The time joins the key and the state in the condition of the same `UPDATE`, so PostgreSQL checks the import's age as it takes the row |
| The same update, with 1,000 rows | Every application has the same `created_at`, so the time alone gives the list no order for them |
| A NUL in a text column, a NUL in a JSONB column, and a day in the year 0000 | PostgreSQL refuses each one, with the codes `22021`, `22P05` and `22008` |
| Half of an emoji, one of the two units it takes in a JavaScript string, in a JSONB column | PostgreSQL refuses it, with the code `22P02` |

### Facts behind the worker's tests

Checked with `@aws-sdk/client-sqs` and `@aws-sdk/client-s3` 3.1196.0 against the local server. The two marked "read" come from the code of those packages, and were not tried.

| The input | What happens |
|---|---|
| An SQS client with no endpoint set, and a queue on another host | The requests go to the host of the queue's address. The client writes a warning for each one, because that host is not the Region's |
| The same client, and an empty or an invalid address for the queue (read) | The requests go to the real SQS of the Region, so the worker checks for an empty address itself |
| An S3 client with `AWS_ENDPOINT_URL_S3` set to a numeric address | The bucket goes in the path, with no setting for it |
| An `AbortSignal` given with a request | When it aborts, the request fails at once with `AbortError` |
| A request that gets no answer (read) | The S3 client sets no time limit, and the SQS client one of 15 minutes. So only the missing sign of life shows in time that the worker hangs. In the production image, the worker still waited for S3 after 3 minutes |
| AWS keys in the variables, with `AWS_CONTAINER_CREDENTIALS_FULL_URI` set too | The keys are used, and nothing is asked over HTTP |
| The worker's process once its loop has ended | Idle database connections keep it alive for 10 seconds, and one that waits for an answer keeps it alive for ever. So the entry file ends with `process.exit(0)` |

### How they run

- `npm run test:integration` runs every `app/**/*.integration.test.ts` file. `npm test` skips those files, so the unit tests still run without a database.
- They use a separate PostgreSQL server, the `test-db` service in `compose.yaml`, with its own user and password, so the test credentials reach no other database. Its data is held in memory (`tmpfs`), so the database is empty each time its container starts. Its connection string is `TEST_DATABASE_URL`. The reasons are in ADR 0012.
- Before any test runs, `jest.integration.global-setup.ts` refuses to start when `TEST_DATABASE_URL` is missing or equals `DATABASE_URL`, because the tests delete data. Then it applies the migrations to the test database with `npx prisma migrate deploy`.
- `jest.integration.setup.ts` points `DATABASE_URL` at the test database before each test file loads, so the app's own Prisma client connects there.
- Each test deletes every user before it runs. Sessions, applications and imports are deleted with their user, so every test starts from empty tables.
- The files run one at a time (`maxWorkers: 1`), so two files never empty the same tables at once.
- Jest runs with Node's `--experimental-vm-modules` flag. Prisma 7's generated client loads its query engine from an ES module, and Jest loads an ES module from a CommonJS test only with that flag (Jest documentation, "ECMAScript Modules"). Each run prints an `ExperimentalWarning`, which is expected.
- The CI workflow follows the same rule: it starts a PostgreSQL 18 service container that holds only the `tracker_test` database and is removed when the job ends, and runs the integration tests after the unit tests.

### Candidates not written yet

- creating a valid application stores it with the stage Saved and the right owner
- an invalid submission stores nothing
- listing returns only the signed-in user's applications
- a database failure returns the error result and never reports success

## End-to-end tests

With Playwright, in `e2e/`, against the production build and the test database. The choices are in ADR 0031.

- a signed-out visitor sees the landing page and the way to sign in
- a signed-in user adds an application, sees it first in the list and moves it to Interview. The test adds two applications, because "first" means nothing in a list of one, and reloads the page at the end, to show that the change is stored
- a signed-in user gives an application a date and notes, changes both and removes both

The first two were written after the features, as a safety net for the main flow. To show that the second one can fail, the app was broken in three ways, one at a time: the list sorted with the oldest first, the edit leaving the stage out, and the form's button no longer submitting. It failed each time. The third fault passes every Jest test. The third test failed when the notes field lost its `name`, so that the form no longer sent it, which every Jest test passes too.

The upload, in `e2e/imports.spec.ts` (ADR 0040):

- a signed-in user uploads a CSV file straight to S3, under the key of their new import. The request goes to the bucket's address, the file is the last field of the form, its key is the key of the user's only import in the test database, and that import is in progress. The page then says "Received applications.csv. The list below shows its import."
- an import appears in the list as soon as it is created, while its file is being sent. The test holds S3's answer until the list shows the import
- when the reading that follows the creation of an import fails, the next one shows the import
- when S3 %s, the page says that the file could not be sent, for an answer of 403, and for no answer, as after a CORS error. The import stays in progress
- with no file chosen, the page asks for one and sends nothing: no POST at all, and no import
- a file of 1,048,577 bytes is refused on the page, and nothing is sent: no request to S3, no POST at all, and no import

No file reaches AWS. `page.route` answers every request to `amazonaws.com` in S3's place, with the CORS header that S3 gives an allowed origin, and records it. `playwright.config.ts` gives the app the values of `e2e/fake-aws.ts`: a bucket name, the Region, and AWS credentials that are plain words, not in the form of a real key. It also gives it an empty `AWS_PROFILE` and an empty `AWS_SESSION_TOKEN`. Playwright passes the terminal's environment to the test server, and when `AWS_PROFILE` has a value, the SDK's default credential chain skips the keys in the environment and signs with the profile (`@aws-sdk/credential-provider-node`, `defaultProvider`). Run with `AWS_PROFILE=e2e-missing-profile` exported, the tests passed. Without the empty `AWS_PROFILE`, the upload test failed: the SDK warned "This SDK will proceed with the AWS_PROFILE value", found no credentials, and the action logged `import.start.failed`.

How they were seen failing:

| The version | The tests that failed |
|---|---|
| A form that checked no file and said the file was received whatever S3 answered | both answers from S3, no file chosen and a file of 1,048,577 bytes: each message was missing |
| The check's message shown, but the action still called | no file chosen and a file of 1,048,577 bytes, on the POST that should not exist. The check of the database after it did not run |
| The file put before the signed fields | the upload, on the last field of the form |

The upload test passed against the first version, which sent the file the same way. It failed when the file came first. The two tests of the list came with ADR 0044, and the table for `e2e/import-status.spec.ts`, below, shows how they were seen failing.

The background worker (ADR 0042). `e2e/worker-process.ts` copies the built file, `build/import-worker.mjs`, to an empty folder, and starts it there as a process of its own, with the test database. The local server of the integration tests answers in the place of SQS and S3. The worker gets only the variables written in that file, so none comes from the terminal. They hold no AWS keys: the local server gives the worker fake credentials over HTTP, through `AWS_CONTAINER_CREDENTIALS_FULL_URI`, as ECS does for a task. The two files that could hold AWS profiles are set to `/dev/null`. When a test fails, Playwright attaches the worker's output to it.

In `e2e/imports.spec.ts`:

- the worker saves an uploaded file: with no reload, its import goes from in progress to finished, with its count, and its applications then appear in the tracker in the order of the file. The test takes the key and the bytes that the page sent to S3, and gives them to the local server, with the message that S3 would send. The form still shows its message at the end
- the worker refuses a file with an invalid row: with no reload, the list links to the reasons

In `e2e/import-worker.spec.ts`:

- with nothing listening at the database's address, the worker stays running, logs the error every 5 seconds, gives no sign of life and sends no request to the queue
- on SIGTERM while it waits for a message, the worker exits with code 0
- on SIGTERM while it waits to try the database again, the worker exits with code 0
- on SIGTERM while the database accepts the connection and does not answer, the worker exits with code 0
- on SIGTERM in the middle of a file, the worker ends the import, deletes the message, asks for no other and exits with code 0

The first three `SIGTERM` tests give the worker 2 seconds. A limit of 5 would hide a fault: a worker whose pause of 5 seconds does not end with the signal exits just before it.

How they were seen failing, one fault at a time. The refused file came later, with ADR 0044, and is in the table for `e2e/import-status.spec.ts`, below:

| The fault | The tests that failed |
|---|---|
| An entry file that does not listen for `SIGTERM` | the four `SIGTERM` tests: the signal ended the process |
| A wait for a message that the signal does not end | while it waits for a message: the worker never exited |
| A pause that the signal does not end | while it waits to try the database again: 4.8 seconds |
| A first query that the signal does not end | while the database does not answer: the worker never exited |
| No `process.exit` in the entry file | while it waits for a message, after 10 seconds; and while the database does not answer, where the worker never exited |
| A signal that ends the process at once, or that leaves the message in the queue | in the middle of a file |
| The queue asked before the database, or the database not asked | nothing listening at the database's address, on the requests to the queue; and the two `SIGTERM` tests with no database |
| A failed start that ends the process | nothing listening at the database's address; and while it waits to try the database again, with exit code 1 |
| A sign of life before the start, or another try after 1 second | nothing listening at the database's address |
| A bundle that does not make its own `require` | all five |
| The packages left out of the bundle | all five, and the uploaded file, whose message was never taken |
| The rows numbered from the last to the first | the uploaded file, on the order of the list |
| Credentials read only from the variables | the uploaded file, on the request for credentials |
| The import left in progress | the uploaded file, on the import's state |

The state of each import, in `e2e/import-status.spec.ts` (ADR 0044). Each test writes its imports in the test database with SQL, so it chooses their state, their reasons and their age, and can end one while the page is open.

Signed out:

- %s leads to the landing page, for `/imports`, `/imports/1` and `/imports/new`
- the address that the page reads the list from, `/api/imports`, answers 401, with no list

The list and the reasons:

- with no imports, the list says so
- the list shows each import by its date and time in London, with its state and what comes next to it. The test compares the whole text of the list, which has the four states and both `3 applications` and `1 application`, and follows the link to the reasons
- the page of a refused import shows its date and time, and every problem of its file
- the page of a refused import shows every invalid row with its number, and each reason with its column, or alone when it has none
- %s gives "Import not found", with the status 200, for an import in progress, a finished import, an id that no import has, an id that is not a number, and the old address of the upload page
- another user's refused import gives "Import not found", with the status 200, in the same browser and at the same address where its owner has just read the reasons
- the link back to the imports shows the list as it is now, and nothing is announced
- the browser's Back returns to the list as it was last read, and nothing is announced

While the page is open:

- nothing is announced when the page opens, and then a change is, with the import's name and new state
- two imports that change in the same reading are both announced
- a change with the same text as the one before is announced again
- an import that reaches 16 minutes while the page is open shows as not finished, and the readings stop. The import is 15 minutes 50 seconds old at the start. Once it shows as not finished, the test moves the browser's clock on by 1 minute, and the page sends no request
- with no network the page stays as it is, and the list is up to date again once the network is back
- a reading that the server answers with an error leaves the list as it is, and the next one updates it
- a reading with no answer after 5 seconds is given up, and the next one updates the list

These tests, but for two, were written before the pages, with the new and the changed tests of the upload. All of them failed except `/imports/new` signed out, because the old page also led to the landing page. The other two, the browser's Back and the reading with no answer, came after the pages. Then the app was broken in these ways, and every test passed again once the code was restored:

| The fault | The tests that failed |
|---|---|
| `/imports` left open to a signed-out visitor | signed out, `/imports` |
| `/imports/[id]` left open to a signed-out visitor | signed out, `/imports/1` and `/imports/new` |
| An empty list in the place of the answer 401 | the answer 401 |
| No text for an empty list | no imports |
| The link to the reasons without the import's date and time | the list |
| Only the first problem of the file shown | every problem |
| A reason with no column shown with an empty one | every invalid row |
| Any import found by the page of the reasons, whatever its owner and its state | an import in progress, a finished one, and another user's |
| The id not checked | an id that is not a number, and the old address |
| The list of an earlier visit kept | the link back: the import was still in progress |
| The list kept in the part of the screen that starts afresh when it is hidden | the browser's Back: the import was in progress again |
| The hidden paragraph kept out of that part | the browser's Back: the old announcement was still there |
| Every import announced as the page opens | nothing announced when the page opens, and the link back |
| Only the first change announced | the two imports |
| The new announcement written in the same element | the change with the same text |
| No reading every 5 seconds | the three tests that wait for an announcement, the 16 minutes, the network, and the server's error; in the upload tests, both files that the worker processes, and the reading that fails after the creation |
| Readings that never stop | the 16 minutes: 12 requests in the minute after |
| `router.refresh()` in the place of the reading | the network: the browser's error page replaced the page |
| The body of an error taken for a list | the server's error |
| No limit to the time of a reading | the reading with no answer |
| No reading when an import is created | in the upload tests, the import that appears as soon as it is created, and the reading that fails after the creation |
| The import read only once its file has been sent | the first of those two |
| The reading after the creation not tried again | the second of those two |
| The form's old message | in the upload tests, the upload and both files that the worker processes |

How they are written:

- Elements are found by role and name, as a person or a screen reader finds them. `getByRole` also ignores hidden elements, which matters here: Next.js keeps the last screens in the page, hidden, so the same field can exist twice.
- `await expect(...)` tries again until the condition is met or the time runs out, so no test waits for a fixed time. In one test of the worker, the local server holds S3's answer for half a second, so that `SIGTERM` comes before the file does.
- The page reads the list of imports every 5 seconds, so a test that waits for the next reading allows it 10: `NEXT_READING`, in `e2e/imports-page.ts`. The same file finds the list, the reasons and the hidden paragraph in the page. That paragraph has no name, so it is found by its class and its `aria-live` attribute.
- The landing page test and the four signed-out tests of the imports run signed out, and the tests in `e2e/import-worker.spec.ts` open no page. The others each sign in as a new user, so the tests do not depend on each other and can run at the same time. `signInAsNewUser` returns the new user's id, so a test can write that user's imports in the test database and read them, with `query` in `e2e/database.ts`.
- The upload button stays disabled until the page is interactive, and Playwright clicks a button only once it is enabled, so no test submits the form before the page can check the file.

## Manual checks

See the table in `docs/PROCESS.md`. It follows the completion checklist one line at a time.

How to reach the cases that the interface does not offer:

- An invalid stage: on the edit page, change the value of an option in the browser's developer tools, then choose it and save.
- Notes over the limit: on the add page, remove the `maxlength` attribute of the notes in the browser's developer tools, paste more than 5,000 characters and save. The page shows "Use 5,000 characters or fewer" and keeps the text.
- A valid ID with no matching record: with the edit page open, delete the row in pgAdmin, then save.
- A database failure during a write: stop the database with `docker compose down`, submit the form, then start it again with `docker compose up -d`.
- Another user's application: signed in as account B, open the edit page of one of B's applications and the developer tools. Change the value of the form's hidden `id` input to the id of one of account A's applications, which pgAdmin shows. Choose a stage and save. The page says that the application could not be found, and pgAdmin shows A's row unchanged. The same works for the delete form in the list: after confirming, the page says that the application could not be found, and pgAdmin still shows A's row.
- A deleted application in another tab: open the tracker in two tabs, delete an application in one, then choose "Delete" for it in the other. The page says "This application could not be found. It may have been removed."
- An action without a session: open the tracker in two tabs, sign out in one, then submit a form in the other. The page says "Your session has ended. Please sign in again.", and nothing is saved.
- An expired session: in pgAdmin, set the `expires_at` of your row in `sessions` to a time in the past, then refresh the tracker. The page shows the landing page, and the row is gone.
- A failed callback: in a signed-out window, open http://localhost:3000/auth/callback directly. The page shows "Sign-in failed. Please try again.", and the window stays signed out.

### The landing page and the tracker

`/` shows the landing page when signed out and the tracker when signed in. The end-to-end tests cover the main flow. The rest is checked by hand, in the browser's developer tools:

- `npm run build` lists `/` as `◐ (Partial Prerender)`.
- In a private window, with the database stopped (`docker compose down`), `/` still shows the landing page, because without a session cookie the session is not looked up.
- "Sign in or create an account" opens the Cognito sign-in page. After sign-in, `/` shows the tracker, with "Signed in as" and the account's email in the header.
- "Sign out" returns to `/`, which shows the landing page.
- The browser tab shows "Job Application Tracker" in both views.
- Keyboard: pressing Tab reaches every link, field and button in order, and each one shows a visible outline. On the landing page the order is the button, then the footer links. In the tracker it is "Sign out", "Add an application", then for each application its link, when it has one, "Edit" and "Delete", then the footer links.
- The Accessibility panel shows one `h1` in each view, and the landmarks `banner`, `main` and `contentinfo`. On the landing page, the preview is a table with the caption "Sample applications. The companies are invented.". Each row is headed by a job title and a company, and has "Current stage" under exactly one stage.
- At 360 px wide in the device toolbar, and at 200% zoom in a desktop window, nothing scrolls sideways in either view. At 360 px, the preview's stage columns show the numbers 1 to 4, and the stage names are listed above the table.
- With `prefers-color-scheme: dark` emulated in the Rendering panel, both views use the dark colours, all the text stays readable, and the stage list on the edit page opens in dark colours too.
- On the add page, submitting the form empty shows "Enter the job title" and "Enter the company's name" in the error colour, in both themes.
- With `prefers-reduced-motion: reduce` emulated, nothing changes, because nothing on the page moves.
- The links in the footer open the pages they name.
- "Delete" opens the browser's dialog, which names the job title and the company. "Cancel" keeps the application, in the list and in pgAdmin, and the focus stays on "Delete". "OK" removes it from both.
- Keyboard and delete: Tab to a "Delete" button and press Enter, then choose "OK". The message "Deleted" followed by the job title and company appears above the list, with the focus on it and a visible outline. The next Tab reaches the first link of the first application left.
- A delete sent before the page is interactive: in the Network panel, set the throttling to "Slow 4G" and reload. Choose "Delete" as soon as the list appears. The dialog still appears before anything is deleted.
- In the Accessibility panel, each "Delete" button is named with its application, such as "Delete Data analyst at Brackenfield Rail".
- From 1024 px wide, the list has a column for each stage, as on the landing page, and the filled dot of each application is under its stage. Below 1024 px there are no columns: each application shows "Stage:" and the name of the stage, followed by four small dots. At both sizes, the Accessibility panel shows the stage as text and leaves out the column names and the dots.
- An application saved with a URL shows the address's host name, as a link. An arrow after the host name shows that the link opens in a new tab, and it does: the tracker stays open in the first tab. In the Accessibility panel its name is the host name followed by "job posting for", the job title, the company and "opens in a new tab". An application saved without a URL shows no link.
- A URL that is not http or https, set in pgAdmin, such as `javascript:alert(1)`: after a refresh, that application shows no link.
- A long host name wraps onto a second line at 360 px, and nothing scrolls sideways.
- The GitHub and LinkedIn icons in the footer are black in the light theme and white in the dark theme. In the Accessibility panel they are links named "GitHub" and "LinkedIn". In the Network panel, only the LinkedIn logo for the current theme is downloaded.

### Uploading a CSV file

The end-to-end tests answer in S3's place, so S3's own CORS rule and size limit are checked here, by hand, on the deployed app (ADR 0040). So are the worker's permissions to read the queue and the file (ADR 0042). No link leads to the page yet: open `/imports` by its address.

Locally:

- With `IMPORTS_BUCKET` empty, `/imports` says "Importing from a CSV file is not available here.", with no file field. The list is still below it, and says "No imports yet." for an account with none.
- The tracker shows no link to the page.

The list and the reasons, locally. No file can be uploaded there, so the imports are written by hand: in pgAdmin, run this statement with the id of your row in `users`. It adds five imports: one in progress, one finished, two refused, and one that did not finish. The first also shows as "Not finished" after 16 minutes, so run the statement again when the checks take longer.

```sql
INSERT INTO imports (user_id, file_key, state, row_count, file_problems, invalid_rows, created_at, updated_at)
SELECT <your id>, gen_random_uuid(), state, row_count, file_problems, invalid_rows, now() AT TIME ZONE 'UTC' - age, now()
FROM (VALUES
  ('InProgress'::import_states, NULL::int, NULL::jsonb, NULL::jsonb, interval '0 minutes'),
  ('Finished', 3, NULL, NULL, interval '5 minutes'),
  ('Refused', NULL, '["The file has no rows. Write the column names in row 1, and one application in each row below it."]', NULL, interval '10 minutes'),
  ('Refused', NULL, NULL, '[{"row": 3, "reasons": [{"column": "title", "reason": "Enter the job title"}]}, {"row": 5, "reasons": [{"column": null, "reason": "The row has 2 cells, and the header has 6"}]}]', interval '15 minutes'),
  ('InProgress', NULL, NULL, NULL, interval '20 minutes')
) AS example (state, row_count, file_problems, invalid_rows, age);
```

- At 360 px wide in the device toolbar and in a wide window, in both themes, the list and both pages of reasons are readable, and nothing scrolls sideways.
- With a screen reader on, such as VoiceOver, open `/imports`: no import is announced. Then end the import in progress with the statement below. At the next reading, within about 5 seconds, the screen reader says once that the import is finished, with its date and time and "3 applications", and the list shows it as "Finished" with no reload.

```sql
UPDATE imports SET state = 'Finished', row_count = 3
WHERE state = 'InProgress' AND created_at > now() AT TIME ZONE 'UTC' - interval '15 minutes';
```

On AWS, between the deploy of `JobTrackerImports` and the approval of the release: `aws s3api get-bucket-cors` shows one rule, `POST` from the app's address alone, as in [Releasing a version](../README.md#releasing-a-version). The command prints the app's address, so it runs only in your own terminal.

On AWS, after the release, once the worker runs, as in [Checking the worker](../README.md#checking-the-worker). Work at the page's address on the deployed app, with the browser's developer tools open. Run the AWS CLI commands in `infra/`, after `export AWS_PROFILE=<profile>`, and keep the bucket's name:

```bash
BUCKET=$(aws cloudformation describe-stacks --stack-name JobTrackerImports --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)
```

1. Before the upload, prepare the size check of step 3, because its 5 minutes start when the form is signed, as "Upload file" is chosen in step 2.

   - Make a file of exactly 1,048,577 bytes:

     ```bash
     head -c 1048577 /dev/zero > too-large.csv
     ```

   - Copy the two commands of step 3 into a new document in a text editor, and do not save it: the values of step 2 go into it. The signed fields go with `--form-string`, which sends a value as it is. Only the file goes with `-F`, where a value that starts with `@` or `<` names a file.

2. Upload a small valid CSV file, with at least two rows. The page says "Received" with the file's name, and "The list below shows its import." The list shows a new import, "In progress", named by the date and time of the upload. The console shows no CORS error. In the Network panel, the POST to the bucket's address answers `204`. Its Payload shows the form's fields, `key` among them.
3. At once, within 5 minutes of choosing "Upload file", send the file of step 1 with the same signed form: S3 refuses it, and keeps the small file. Fill in each value from the request of step 2: its URL, and each field of its Payload. The signed fields hold `X-Amz-Security-Token`, a temporary token of the app's task role. They stay on your computer, in that unsaved document and in the terminal, and go nowhere else. Close the document without saving when the check ends. First note the small file's size and time, then send:

   ```bash
   aws s3api head-object --bucket "$BUCKET" --key "<key>" --query "[ContentLength, LastModified]" --output text
   curl -i "<the request's URL>" \
     --form-string "bucket=<bucket>" \
     --form-string "X-Amz-Algorithm=<X-Amz-Algorithm>" \
     --form-string "X-Amz-Credential=<X-Amz-Credential>" \
     --form-string "X-Amz-Date=<X-Amz-Date>" \
     --form-string "X-Amz-Security-Token=<X-Amz-Security-Token>" \
     --form-string "key=<key>" \
     --form-string "Policy=<Policy>" \
     --form-string "X-Amz-Signature=<X-Amz-Signature>" \
     -F "file=@too-large.csv;type=text/csv"
   ```

   S3 answers with an error, not `204 No Content`. Read the `Code` and the `Message` in the XML body of the answer: they must speak of the file's size. If they speak of the signature, of the policy's expiry or of a field, the check proves nothing: the form was refused for another reason. Start again from step 2, with a new upload. When the answer speaks of the size, run the `head-object` command again: it prints the same size and the same time as before. Delete `too-large.csv`.
4. The small file is in the bucket, under the key of step 2, which starts with a number, the user's id, and a slash. The worker has imported it: with no reload, the list on `/imports` has gone from "In progress" to "Finished", with the file's number of applications. This usually takes seconds, and sometimes a minute or more. In the tracker, the file's applications are at the top of the list, in the order of the file. The worker's log has one line for that key, `import.processed`, with the outcome `Finished`: the refused file sent no message. A second file accepted under the same key would add a line with the outcome `AlreadyProcessed`.

   ```bash
   aws s3api list-objects-v2 --bucket "$BUCKET" --query "Contents[].[Key, Size, LastModified]" --output text
   aws logs tail /tracker/app --log-stream-name-prefix worker --since 15m
   ```

5. Through the page, a file of exactly 1,048,576 bytes is received. Make it with `head -c 1048576 /dev/zero > exactly-1-mib.csv` and upload it. The page says "Received exactly-1-mib.csv. The list below shows its import.", and `list-objects-v2` shows a new key with the size `1048576`. The file holds only NUL characters, so the worker refuses it: its log has the line `import.processed` for the new key, with the outcome `Refused`, and the list shows the import as "Refused". "See the reasons" leads to one reason, "The file has a character that cannot be saved (code 0)" and how to save the file. The tracker shows nothing new.
6. Upload a small file with an invalid row, such as one whose row 3 has a company and no title. The list goes from "In progress" to "Refused" with no reload, and "See the reasons" leads to "Row 3" and "title: Enter the job title". The tracker shows nothing new.
7. An action without a session: open the page in two tabs, sign out in one, then upload a file in the other. The page says "Your session has ended. Please sign in again.", and `list-objects-v2` shows no new key.
