# ADR 0001: Where the application's files live

- Status: Accepted
- Date: 16 November 2026

## Context

Next.js gives a meaning only to the routing files and folders inside `app/`. Everything else can be organised freely, and its documentation describes more than one valid layout.

The list of applications brings the first files that are not routes: the Prisma client, a data-access function and a list component. They need a home now, because every later file will import them by path.

What is known about the next checkpoints:

- more routes, for signing in with Amazon Cognito;
- infrastructure code, for Docker and AWS CDK;
- possibly a background job that imports a CSV file through Amazon SQS. It would run outside Next.js and reuse the validation and the data access.

## Options

### A. Everything inside `app/`

`app/lib` for code that is not a component, and `app/ui` for components. This is the layout of the official Next.js examples and documentation.

- For: the same paths as the official examples, and a single tree.
- Against: `app/` mixes routes with code that is not a route. Code shared with a process outside Next.js would live in the routing folder. The Prisma client file moves away from the path used in the Prisma guide.

### B. `app/` for routes, top-level folders for the rest

`lib/` for code that does not depend on Next.js, and `components/` for React components. The Next.js documentation describes this layout as well, and `lib/prisma.ts` is the path used in the Prisma guide.

- For: the `app/` tree reads as the map of the URLs. Tests, scripts or a worker can import from `lib/` without reaching into the routing folder.
- Against: more top-level folders. The paths differ from those in the Next.js examples. The generated Prisma client stays in `app/generated/prisma`, where the Prisma guide puts it, which is an exception to "only routes in `app/`".

### Not pursued

- A `src/` folder. The project was scaffolded without one, and moving now would change the Prisma output path and the path alias for no gain.
- Folders split by feature. There is one feature so far.

## Decision

Option A.

- `app/lib`: code that is not a component, such as the Prisma client, the data access and the validation.
- `app/ui`: React components.
- The routing files, such as `page.tsx` and `layout.tsx`, sit in `app/` and in the route folders.

The application stays in one tree, with the same paths as the official Next.js examples and documentation, so the code can be compared with them file by file. The advantage of option B, code that a process outside Next.js can import, does not apply yet: nothing runs outside Next.js today, and moving the folder later is listed under the consequences.

Option B was accepted first, on the same day, and replaced by option A before any file was committed.

## Consequences

- Imports use `@/app/lib/...` and `@/app/ui/...`.
- `app/lib/prisma.ts` imports the generated client from `../generated/prisma/client`. The Prisma guide keeps this file in `lib/` at the root, so that one path differs from the guide.
- Server Actions stay thin. They call functions in `app/lib`, which also keeps those functions easy to test.
- A folder inside `app/` becomes a route only when it contains a `page.tsx` or a `route.ts`, so `app/lib` and `app/ui` are not reachable by URL.
- To revisit: if code has to run outside Next.js, for example a worker for the CSV import, move `app/lib` to a top-level `lib/`. While the project is small, that means moving files and updating imports.
- Revisited on 29 December 2026: the worker for the CSV import runs outside Next.js, and `app/lib` stays where it is. The reasons are in ADR 0042.
