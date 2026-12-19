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
| `2026-12-19`, `2028-02-29` | Accepted |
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
- turns a day into that day at midnight UTC, a 29 February in a leap year included
- rejects %p, with `it.each`, for two days that do not exist, a day written as `19/12/2026`, a day with a time, and a word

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
- rejects a wrong field when the stage is valid
- reports a wrong stage together with the other wrong fields

## Unit tests: application id

In `app/lib/application-id.test.ts`. `parseApplicationId`, in `app/lib/application-id.ts`, checks the id of an edit and of a delete, which arrives as text from a hidden field, and the id in the address of the edit page.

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

## Integration tests

Checkpoint 1 left them out: the unit tests covered the rules, and the manual checks covered the path. They came back in Checkpoint 2, because a user reading and updating only their own applications is a rule that needs server code and a database to be proved.

They call the data-access functions in `app/lib/applications.ts` directly, so the Server Actions stay thin.

### Written

In `app/lib/applications.integration.test.ts`:

- a new application keeps its date and its notes. The day is also read from PostgreSQL as text, to show that it is the same day
- a new application can have neither a date nor notes
- the database refuses empty notes, notes made only of white space and 5,001 characters, with `test.each`. These tests write with Prisma directly, because the validation would stop the values first
- the database accepts notes of 5,000 characters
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

### How they run

- `npm run test:integration` runs every `app/**/*.integration.test.ts` file. `npm test` skips those files, so the unit tests still run without a database.
- They use a separate PostgreSQL server, the `test-db` service in `compose.yaml`, with its own user and password, so the test credentials reach no other database. Its data is held in memory (`tmpfs`), so the database is empty each time its container starts. Its connection string is `TEST_DATABASE_URL`. The reasons are in ADR 0012.
- Before any test runs, `jest.integration.global-setup.ts` refuses to start when `TEST_DATABASE_URL` is missing or equals `DATABASE_URL`, because the tests delete data. Then it applies the migrations to the test database with `npx prisma migrate deploy`.
- `jest.integration.setup.ts` points `DATABASE_URL` at the test database before each test file loads, so the app's own Prisma client connects there.
- Each test deletes every user before it runs. Sessions and applications are deleted with their user, so every test starts from empty tables.
- The files run one at a time (`maxWorkers: 1`), so two files never empty the same tables at once.
- Jest runs with Node's `--experimental-vm-modules` flag. Prisma 7's generated client loads its query engine from an ES module, and Jest loads an ES module from a CommonJS test only with that flag (Jest documentation, "ECMAScript Modules"). Each run prints an `ExperimentalWarning`, which is expected.
- The CI workflow follows the same rule: it starts a PostgreSQL 18 service container that holds only the `tracker_test` database and is removed when the job ends, and runs the integration tests after the unit tests.

### Candidates not written yet

- creating a valid application stores it with the stage Saved and the right owner
- an invalid submission stores nothing
- listing returns only the signed-in user's applications, newest first
- a database failure returns the error result and never reports success

## End-to-end tests

With Playwright, in `e2e/`, against the production build and the test database. The choices are in ADR 0031.

- a signed-out visitor sees the landing page and the way to sign in
- a signed-in user adds an application, sees it first in the list and moves it to Interview. The test adds two applications, because "first" means nothing in a list of one, and reloads the page at the end, to show that the change is stored
- a signed-in user gives an application a date and notes, changes both and removes both

The first two were written after the features, as a safety net for the main flow. To show that the second one can fail, the app was broken in three ways, one at a time: the list sorted with the oldest first, the edit leaving the stage out, and the form's button no longer submitting. It failed each time. The third fault passes every Jest test. The third test failed when the notes field lost its `name`, so that the form no longer sent it, which every Jest test passes too.

How they are written:

- Elements are found by role and name, as a person or a screen reader finds them. `getByRole` also ignores hidden elements, which matters here: Next.js keeps the last screens in the page, hidden, so the same field can exist twice.
- `await expect(...)` tries again until the condition is met or the time runs out, so no test waits for a fixed time.
- The landing page test runs signed out. The other two each sign in as a new user, so the tests do not depend on each other and can run at the same time.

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
