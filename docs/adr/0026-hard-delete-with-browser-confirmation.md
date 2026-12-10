# ADR 0026: Deleting an application removes its row, after the browser's confirmation dialog

- Status: Proposed
- Date: 10 December 2026

## Context

The tracker can add an application and change its stage, but it cannot remove one. An application added by mistake, or no longer wanted, stays in the list for good.

Each application belongs to one user, and the queries use the owner's id from the session (ADR 0006). No other table refers to `applications`. A user's applications are deleted with the user.

Nothing in the app shows or restores applications that were removed.

Two choices follow: what happens to the row, and how the user confirms before it happens.

## Options

### How the row is removed

#### A. Hard delete: the row is deleted from `applications`

- For: no migration. The queries that list applications and change a stage stay as they are.
- Against: a deleted application cannot be restored.

#### B. Soft delete: the row stays, marked as deleted

- For: a deleted application could be restored.
- Against: a migration adds the mark, and every query that lists or changes applications must leave the marked rows out. A query that forgets shows or changes a deleted application. Nothing in the app restores an application, so the kept rows are never used.

### How the user confirms

#### A. The browser's confirmation dialog, `window.confirm()`

- For: built into every browser, and usable with the keyboard and a screen reader. The form needs no extra state.
- Against: its look cannot be changed, and its buttons are the browser's own, such as "OK" and "Cancel". It needs the page's JavaScript.

#### B. Two steps in the row: "Delete", then "Yes, delete" and "Cancel"

- For: it matches the rest of the page, and each button says what it does.
- Against: the form keeps state for the second step. It must move the focus to "Yes, delete", and back to "Delete" on cancel, so that keyboard and screen reader users know where they are.

#### C. No confirmation

- For: one action, and no extra code.
- Against: a slip of the mouse or of a key deletes an application that cannot be restored.

## Decision

Option A for the row, and option A for the confirmation.

- Deleting removes the application's row from `applications`, only when it belongs to the signed-in user.
- The delete form's action calls `window.confirm()` before it calls the Server Action. If the user cancels, nothing is sent.

## Consequences

- No migration is needed.
- A deleted application cannot be restored from the app.
- An application deleted in one tab still shows in another tab until that tab reloads. Choosing "Update" for it there gives the existing message, "This application could not be found. It may have been removed."
- The dialog's text is plain, and its look and its buttons are the browser's own.
- The dialog runs in the page's JavaScript. With JavaScript turned off, the tracker is not shown at all, because the page streams it in and needs JavaScript to reveal it, so no delete can be sent without the dialog that way.
- A form sent in the moment between the list appearing and the page becoming interactive is held, then sent once the page is ready (Next.js documentation, "Mutating data"). React sends a held form straight to the form's action, without running a submit handler. The dialog is in the action, not in a submit handler, so it still appears for a held form.
