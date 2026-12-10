# ADR 0025: The root address shows a landing page when signed out, and the tracker when signed in

- Status: Proposed
- Date: 10 December 2026

## Context

The root address, `/`, showed the tracker. Signed out, it showed one sentence, "You need to sign in to see the applications.", and a link to sign in. Visitors arrive at the root without knowing the app: people who may try it, and engineers who want to see how it is built. One sentence tells neither of them what the app does.

The project uses Cache Components. A page whose components depend on nothing that changes between requests, such as cookies, the current time or uncached data, is prerendered at build time and served the same to every visitor (Next.js documentation, "Building public pages"). A component that reads the session reads a cookie, so it must sit inside a `<Suspense>` boundary and render at request time (Next.js documentation, "Authentication with Cache Components").

After sign-in, `/auth/callback` sends the browser to `/`. After sign-out, Cognito sends the browser to the sign-out URL registered with the app client, which is also `/` (ADR 0024).

## Options

### A. Two addresses: the landing page at `/`, the tracker at `/applications`

- For: `/` reads no session and no database, so it is prerendered completely.
- Against: the landing page cannot tell who is signed in, so a signed-in visitor sees it too, and needs a second step to reach their list. Signed out, `/applications` still shows the bare prompt to sign in. The callback must send the browser to `/applications`.

### B. One address: `/` shows the landing page when signed out, and the tracker when signed in

- For: one address. A signed-in visitor goes straight to their list, and a signed-out visitor never sees the bare prompt. The callback, the sign-out and the Cognito app client stay as they are.
- Against: `/` reads the session cookie on every request, so only its static shell is prerendered, and the landing page renders at request time. Both views share one title and one description.

## Decision

Option B.

- `app/page.tsx` reads the session once, inside a `<Suspense>` boundary. Without a session it renders the landing page, from `app/ui/landing/`. With one, it renders the tracker and passes it the session.
- The boundary's fallback is the shared header, so the static shell matches the top of both views.
- The landing page and the tracker share the header and the footer, `app/ui/site-header.tsx` and `app/ui/site-footer.tsx`.

## Consequences

- `npm run build` lists `/` as partially prerendered.
- Without a session cookie, `readSession` returns before any database query, so a new visitor gets the landing page even when the database is down. A visitor whose cookie no longer matches a session, because it expired or was deleted, also gets the landing page.
- The tracker no longer reads the session itself, so a signed-in request reads it once.
- The Cognito app client keeps the same callback and sign-out URLs, so `JobTrackerAuth` is not deployed again.
