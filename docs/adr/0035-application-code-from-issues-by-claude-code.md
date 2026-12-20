# ADR 0035: Claude Code writes the application code from an issue, and the author reviews every pull request

- Status: Accepted
- Date: 19 December 2026

## Context

Until now the author wrote the application code by hand, apart from the changes that `docs/PROCESS.md` lists under "AI usage", which an assistant wrote at the author's request. Claude Code reviewed each pull request, and an assistant wrote the infrastructure code at the author's request (ADR 0005).

The repository already has what is needed to check a second writer:

- Every change reaches `main` through a pull request, and the `check` job must pass: the lint, the production build, the type check, the unit tests, and the integration and end-to-end tests against a PostgreSQL database that the job starts (ADR 0012, ADR 0031).
- None of those checks needs AWS or Cognito, so they can run wherever the code is written.
- A branch or a pull request cannot get AWS credentials (ADR 0027).

Three parts of the repository are outside that safety net:

- `infra/` is a separate CDK app. The root type check, lint and tests leave it out, and a release deploys two of its stacks with `--require-approval never` (ADR 0028).
- A migration in `prisma/` runs against the deployed database in the release that follows its merge (ADR 0013). What it removed stays removed.
- `.github/` defines the checks and the release themselves.

So the question is which changes Claude Code may write, and who checks them.

## Options

### A. The author writes all application code by hand

- For: the author types every line, and knows it.
- Against: the checks that would let a second writer work safely already run on every pull request, and stay unused. The author's time goes to typing, not to stating the task and checking the result.

### B. Claude Code writes every change from an issue, in every folder

- For: one route for every change.
- Against: no check covers `infra/`, a migration cannot be taken back after it has run, and a change to a workflow changes the checks. A mistake there is found late, or by a user.

### C. Claude Code writes from an issue where `check` proves the result, and writes the rest in a session with the author

- For: the writer is checked by tests wherever it works alone. The author is present for the changes that no test catches.
- Against: two routes to keep apart. A feature that needs a new column takes two pull requests, the migration first.

## Decision

Option C.

- Claude Code writes the changes to `app/` and `e2e/`, their tests included, and keeps the README, `docs/TESTING.md` and the decision records in line with them.
- Each change starts from a GitHub issue approved by the author. It states the goal and how the result will be checked. Claude Code may draft the issue from the author's notes, and first asks the author about each decision the notes leave open.
- Claude Code runs every command of the `check` job before it reports. Its report names, for each point the issue asks for, the test that proves it and how that test was seen to fail.
- A decision that the issue and the decision records leave open stays with the author. Claude Code asks in the issue, and does not choose.
- The author reads every pull request, and is the one who merges it.
- Everything else is outside this route: `prisma/`, `infra/`, `.github/`, the configuration files at the root, `CLAUDE.md`, `.claude/` and `docs/PROCESS.md`. It changes only in a session with the author. There Claude Code writes what the author asks for, the schema and the migrations included, and the change reaches `main` through a pull request like any other. One exception: `package.json` and its lock file may gain a dependency that the issue names. When an issue needs any other change there, Claude Code says so in the issue and stops.
- `CLAUDE.md` holds these rules, for Claude Code as a writer and as a reviewer.

## Consequences

- The author's work moves to the issue and to the review. A vague issue gives a wrong change, and a careless review lets it in.
- A passing `check` says that the tests pass, not that they test the right thing. That is why each new test has to be seen failing, as `docs/TESTING.md` already asked of the author.
- Nothing in GitHub enforces the list of folders. It is an instruction, and the author's review is what catches a change outside it.
- The automatic review of a pull request is also done by Claude Code, in a session that has not seen the code being written. It catches what a fresh reading catches, and it can share the writer's blind spots.
- Merging still starts a release (ADR 0028).
- The application code merged before this record did not follow this route.
