# ADR 0029: Adding and editing an application have their own screens

- Status: Accepted
- Date: 12 December 2026

## Context

The tracker could add an application, change its stage and delete it. A wrong job title, company or URL could not be corrected: the only way was to delete the application and add it again, which lost its stage.

The form to add an application sat above the list, on the same page. More fields may be added to an application later.

## Options

### A. Edit in the list, inside the row

- For: quick, with no change of page.
- Against: each row already had a form to change the stage and a delete button. The fields and their error messages do not fit well in it, least of all on a phone. It needs a second form, next to the one that adds an application.

### B. Separate screens to add and to edit

- For: one form serves both, with room for more fields and for an error message under each one. The list page shows only the list. An edit page has its own address.
- Against: one more step to reach the form. The edit page reads one application by an id in its address, which anyone can change, so that read needs its own ownership check.

## Decision

Option B.

- `/applications/new` adds an application, and `/applications/[id]/edit` edits its job title, company, URL and stage. Both use `app/ui/application-form.tsx`.
- The list shows the stage but does not change it. The small form that changed it in each row is removed, so there is one place to change an application, and the rows are easier to read.
- The add screen has no stage field: every application starts as Saved.

## Consequences

- No migration is needed.
- `findApplication` matches the id and the owner in one query. Another user's application, a missing one and an id that is not a number all show the same "Application not found" page, so the answer never reveals that an application exists.
- That page is sent with status 200, not 404, because the response has started streaming before the application is read (Next.js documentation, "notFound").
- `setApplicationDetails` updates only the row that matches the id and the owner, in one operation. The stage is saved by that same operation, so there is no separate action for it.
- Changing only the stage takes one more step than before: open the edit screen, choose the stage and save.
- Signed out, both addresses lead to the landing page. After signing in, the user arrives at the list, not at the page they asked for.
- When the same application is edited in two tabs, the last save wins, for every field. A tab opened before a change of stage puts the old stage back when it is saved.
- After a save, the form's address is replaced in the browser's history, so the Back button does not return to a form that was already sent.
- With Cache Components, Next.js hides a page on navigation instead of removing it, with its form values and messages (Next.js documentation, "How Next.js preserves UI state with Activity"). Each signed-in screen is reset when it is hidden, so what was typed and not saved is lost on leaving the screen, also with the Back button.
