# Process notes: Checkpoint 1

## Before coding

### 1. Which component would fetch the application list? Which part of the form needs code running in the browser?

The application list page component (server component), is responsible for fetching the list on the server. In contrast, the form submission triggered by the save button is the part that requires client-side code running in the browser.

### 2. Where does the data go between clicking Save and seeing the application in the list?

From the 'Add Application' page, client-side form data is sent to the server via a server function (HTTP POST). The server persists this data to the database through the ORM (after validation). Upon a successful database response, the application list page cache is invalidated and the user is redirected to the application list page, triggering a fresh HTTP GET request to fetch the updated data.
Flow: Server -> Database (ORM) -> Server -> Reloaded Data

### 3. Which rules would I validate in the Server Action? Which should also be enforced by the database?

Server Action validations:

Company:

- is not null
- is not empty
- is a string

Job title:

- is non null
- is not empty
- is a string

Job listing URL:

- is a valid URL

Stage:

- has "Saved", "Applied", "Interview" or "Closed" value

Database validations:

Company:

- is not null

Job title:

- is not null

Stage:

- is not null
- has "Saved", "Applied", "Interview" or "Closed" value

### 4. What should the user see if saving fails? How will I check that the app only shows success after saving?

If saving fails because of server validation, the user should see an error message or error messages listing the reasons and the form values should be kept.

If saving fails in the database, the server should log the errors and the user should see a message like: "An error occurred, please try again."

A database failure can be simulated to check if the app is only showing success after saving. Debugging the application and check the logs can also be used to check the behaviours.

### To check during implementation

- My answer 2 describes a separate page and a redirect. The brief asks for one page with the form and the list, so there is no redirect. The list is read from the database on every request, so there is no cache to invalidate either. To confirm while building the form: the Server Action calls `refresh()` from `next/cache`, and Next.js renders the page again in the same response.

## AI usage

I use three AI tools in this project: Claude in a chat, Claude Code for pull request reviews, and the assistant in the Prisma documentation. A detailed table comes with the final version of this document. In short:

- Tutor and reviewer. I write the application code and the answers above myself. When I am stuck, Claude gives me a complete example in another domain, such as a list of books, and I adapt it. It also reviews what I write and points out gaps, which I fix by hand.
- Set-up and infrastructure, where the assistant wrote the most. It proposed or wrote out the Docker Compose file, the CI workflows, the Prisma schema with the stage enum, the SQL of the two check constraints, the Prisma client set-up file from the Prisma guide, the logger and `instrumentation.ts`. I typed them in, changed what did not fit and ran them.
- Second opinion. I asked the assistant in the Prisma documentation about check constraints and about each version of my schema.
- Documents. Claude drafts the README and the notes in this file, and I review them. The four answers under "Before coding" are mine.
- Pull request review. Claude Code reviews every pull request automatically. The review is advisory: I read it and write any fix by hand.

How I check the results: every change goes through the lint, the type check, the unit tests and the production build in the CI workflow, and I check the behaviour by hand in the browser and in the database. That is how a wrong suggestion was caught: an optional logging setting for Prisma made Next.js report an error while it prerendered the page, so I removed it.

# Process notes: Checkpoint 2

## Before coding

### 1. The callback can already show an email. What needs to happen so the app knows who is visiting when the next request arrives?

Once the callback checks pass, the app finds or creates the user in the `users` table by their Cognito `sub`, creates a session row linked to that user with an `expires_at`, and sets a cookie. The cookie holds only a random, opaque session identifier: never the `sub`, the email or a Cognito token. It is `HttpOnly`, `SameSite`, and `Secure` over HTTPS, and the database keeps only a hash of the identifier.

On each subsequent request, the browser sends the cookie back. The server hashes the identifier, looks up the session row, checks `expires_at`, and loads the user the row points to. If any step fails, the visitor is treated as signed out.

### 2. Why link applications to Cognito's stable `sub` claim for this pool? What happens if someone changes their email?

The `sub` claim is unique within this user pool and its value never changes, and according to the Cognito documentation it is the most reliable way to identify a user ([Understanding the ID token](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-id-token.html)). It is only unique inside one pool: a new pool would give the same person a new `sub`.

If someone changes their email address, their `sub` stays the same, so their applications stay linked to them. By contrast, linking applications by email could cause a user to lose access to their records, and another account could later claim the old address and gain access to them.

### 3. With two users signed in, what will the server check before changing the stage of an application? Where in the code should that decision happen?

The server checks that the request has a valid session and that the application belongs to the signed-in user. There are no roles in this checkpoint, so being authorised means being the owner.

The check follows the order of the request. First, `changeApplicationStage` checks the session itself, because Server Actions are public endpoints, and it takes the user from the session, never from the form. The form only sends the application id and the stage, and the visitor can change both. Then the action passes the user's id to `setApplicationStage`, in the data-access layer, which puts both the application id and the owner in the `where` of the same `updateMany`. There is no separate read before the write, so nothing can change between the check and the update.

If the application belongs to the other user, the update changes no rows, exactly as for a missing application. The user gets the same "not found" message in both cases, and cannot tell whether someone else's record exists.

### 4. What should happen to the existing Checkpoint 1 rows when ownership is added, and how will I verify it?

Checkpoint 1 never recorded an owner, so there is no original owner to find for the existing rows. They are fictional and exist only in my local database, so a quick, straightforward approach is to reset the local database with `npx prisma migrate reset` before applying the ownership migration, which adds the owner column as required. The migration itself deletes nothing: on a database that still has rows, it fails instead of removing data.

To verify it, I follow the README from a clean clone and check in pgAdmin that the `applications` table starts empty, with the owner column required and a foreign key to `users`, and that `npx prisma migrate status` reports no pending migration. Then I sign in as accounts A and B, create one application with each, and check in pgAdmin that every row has an owner and that it is the right account.

In production, I would keep the rows. Because no owner was ever recorded, an account has to be chosen explicitly, in three steps: a first migration adds the owner column as optional, a script assigns every existing row to the chosen account, and a second migration makes the column required. The chosen account must have signed in once before the script runs, so that its `users` row exists.
