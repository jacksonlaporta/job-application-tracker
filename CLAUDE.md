@AGENTS.md

## Who writes what

Claude Code writes the changes to `app/` and `e2e/`, their tests included, from a GitHub issue, and keeps the README, `docs/TESTING.md` and `docs/adr/` in line with them. The author reviews and merges every pull request (ADR 0035).

Everything else is reserved: it changes only in a session with the author. That covers `prisma/`, `infra/`, `.github/`, the configuration files at the root, `CLAUDE.md`, `.claude/` and `docs/PROCESS.md`. One exception: `package.json` and its lock file may gain a dependency that the issue names. When an issue needs any other reserved change, describe it in a comment on the issue and stop.

## Working from an issue

1. Read the issue. Its goal and its acceptance criteria are the whole scope. When it leaves open a decision that `docs/adr/` does not settle, such as a new dependency or a rule about the data, ask in the issue and stop: decisions are the author's.
2. Write each test before the code it checks, at the level `docs/TESTING.md` gives for that kind of code, and see it fail for the reason it names. For a test written after its code, break the behaviour, watch the test fail, and restore the code.
3. Bring the README and `docs/TESTING.md` in line with the change. When the issue states a decision the author took, draft its record in `docs/adr/`, in the form of the latest ones.
4. Run every command of the `check` job in `.github/workflows/ci.yml`, in its order. README, "Verification commands", says what the integration and the end-to-end tests need. The work is done when every command passes.
5. Report, for each acceptance criterion, the test that proves it and how you saw that test fail. Then list what a person still has to check in a browser, and what you noticed outside the scope and left alone.

## Rules of this codebase

- Every query on a user's data matches the owner in the same database operation, as in `app/lib/applications.ts`, and another user's record answers like a missing one. README, "How it works", has this and the other rules the code keeps: validation on the server and in the database, and a session check in every Server Action.
- Code carries no comments. The explanation goes in the pull request, the README or a decision record.
- British English, in code, interface text and documents.
- The project uses Prisma ORM 7. Before writing or commenting on database code, consult the Prisma skills in `.claude/skills`, and use no pattern from an older or a newer Prisma version.
- The project uses Prisma ORM 7.10. Its CLI reads `prisma7.config.ts`, the config file name from version 7.10 on, and finds it without a `--config` flag. `prisma.config.ts` is the name used by Prisma ORM 8 and by releases before 7.10.
- `infra/` is a separate AWS CDK app with its own `package.json`. The root type check, lint and tests leave it out.

## Code review

- Report correctness problems: bugs, missing validation, unhandled errors, a query that does not match the owner, and behaviour that contradicts `README.md` or the documents in `docs/`.
- When the pull request comes from an issue, check it against the issue: report an acceptance criterion that no test proves, a new test that the description does not show failing, and a change outside the issue's scope or to what "Who writes what" reserves.
- Explain what is wrong and why it matters. For a reserved change, do not write the corrected code.
- Skip formatting and style comments. ESLint covers those.
