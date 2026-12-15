# ADR 0003: Observability starts with structured logs

- Status: Accepted
- Date: 16 November 2026

## Context

Checkpoint 1 runs on one machine, with one user. The brief asks for one piece of observability: when the database fails, the interface shows a simple message and the technical details are logged on the server.

Checkpoint 3 deploys the app to Amazon ECS. Its plan includes checking the health check, following the logs in CloudWatch, and detecting and rolling back a failed release.

Observability has three kinds of signal: logs, metrics and traces. The question is which of them to add now, while the app is still local.

## Options

### A. Nothing beyond `console.error` in the Server Action

- For: no extra work, and it meets the brief.
- Against: free text, with a different shape at every call, and nothing for the errors that the code does not catch.

### B. Structured logs now

One JSON line per event, written to the server's output through one small function. `instrumentation.ts` logs every server error that the code did not handle, with `onRequestError`.

- For: small, with no dependency and no infrastructure, because the lines go to the terminal. On Amazon ECS the same lines can go to CloudWatch Logs, where each JSON field can be searched. One place catches what the code missed.
- Against: a JSON line is harder to read in the terminal than plain text. A hand-written logger has no levels to switch off, no redaction and no child loggers.

### C. A logging library, such as pino

- For: the usual choice when there are many log calls. It is fast and has levels, redaction and child loggers.
- Against: one more dependency for a handful of calls. Its output has the same format as option B, so moving to it later does not change the calls.

### D. Traces and metrics now, with OpenTelemetry

- For: the full picture, and the Next.js documentation covers the set-up.
- Against: traces need a collector and a back end before they can be seen at all, and metrics need a service that stores them. Neither exists before Checkpoint 3.

## Decision

Option B, in its own pull request before the form that creates an application, so that the first code that logs, that form's Server Action, starts on the final format.

- `app/lib/logger.ts`: `logger.info`, `logger.warn` and `logger.error`. Each takes an event name and a context.
- `instrumentation.ts`, at the project root: `onRequestError` logs the event `request.failed`.

Rules for what is logged:

- The event name goes from the general to the specific, with dots, such as `application.create.failed`.
- No form values and no personal data in the context.
- No request headers: they can carry cookies and tokens.
- An error is written with its name, its message and its stack, plus its `code` and its `digest` when it has them. The code is the short reason, such as `ECONNREFUSED` when the database cannot be reached. The digest is the identifier that Next.js gives to an error: in production the browser receives only that value, so it links what the user saw to the log line.
- The user never sees the technical details. They get a plain message, and the details stay in the log.

The logger reads the time with `performance.timeOrigin + performance.now()`, not with `new Date()`. The project uses Cache Components, and Next.js rejects `new Date()` while it prerenders a page. A log line written during a render would trip that check. The Next.js documentation gives this form for absolute time in observability code.

Not adopted: printing the SQL queries in development with the `log` option of the Prisma client. I tried it in the same pull request, and the page then showed the error "Next.js encountered the unstable value `new Date()` while prerendering", pointing at the line that reads the list. Removing the option and restarting the dev server removed the error. If the queries need to be seen, PostgreSQL can log every statement on its side, which does not touch the app.

## Consequences

- An error that the code catches and returns as a value is logged where it is caught. An error that the code does not catch reaches `onRequestError`. Each error is logged once.
- Nothing in the code has to change for Checkpoint 3 to send the logs to CloudWatch.
- The HTTP status does not show every failure. The list is inside a `<Suspense>` boundary, so the response has already started with status 200 when the query fails: the first check by hand logged `GET / 200` next to the error. The log line is what shows the failure.
- Next.js prints the same error on its own, as free text over several lines. The JSON line is the one meant to be searched.
- To revisit in Checkpoint 3: the health check, a request ID in every line, traces with OpenTelemetry, metrics and alarms, and whether the hand-written logger gives way to pino.
