# ADR 0030: The input of an application is validated with Zod

- Status: Accepted
- Date: 12 December 2026

## Context

`app/lib/validation.ts` checks what the add and the edit forms send, on the server. Until now it was written by hand: one function for each form, and separate types for the raw input, the valid data and the error messages.

A new field had to be added in each of those places, and nothing checked that the types and the function said the same thing. More fields may be added to an application, and the planned CSV import will check every row of a file against the same rules.

The Next.js documentation suggests a schema library such as Zod for validation on the server ([Forms guide](https://nextjs.org/docs/app/guides/forms)).

## Options

### A. Keep the validation written by hand

- For: no dependency. Every rule is plain TypeScript.
- Against: each field is described several times. The code grows with every field and with every new kind of input.

### B. Describe the input with Zod schemas

- For: one schema holds the rules, and TypeScript takes the types from it. The edit schema extends the one for a new application, so shared rules are written once. The CSV import can use the same schema for its rows.
- Against: one more package in the app, with its own major versions to follow. Zod reports a list of issues, while the forms show one message for each field, so a small function has to convert them.

## Decision

Option B, with Zod 4.

- `validateApplicationInput` and `validateApplicationEdit` keep their names and the shape of their results, so the Server Actions, the forms and the tests did not change. Nothing outside `validation.ts` uses Zod.
- `parseHttpUrl` stays, and the schema calls it. Zod's own `z.url()` accepts any scheme by default, such as `javascript:`, and the list also uses `parseHttpUrl` before it shows a saved URL as a link.
- `parseApplicationId` stays as it is: it is a single rule for a single value.

## Consequences

- A new field is one line in the schema, and its type follows.
- The behaviour is the same. The 25 unit tests passed without a change, and the old and the new versions gave identical results, messages included, for 176,000 combinations of valid and invalid values.
- Zod runs only on the server. The browser files of the production build do not contain it.
- The examples in the Next.js guide use the syntax of Zod 3, such as `invalid_type_error`. In Zod 4 the option is `error`.
- The check constraints in the database stay. They cover rows written without the app.
