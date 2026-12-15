# ADR 0033: The load balancer redirects HTTP to HTTPS

- Status: Accepted
- Date: 15 December 2026

## Context

The load balancer had one listener, for HTTPS on port 443 (ADR 0011). When CDK adds a listener, it also opens that port to the internet in the load balancer's security group, so only port 443 was open.

An address typed as `http://`, or a link written with `http://`, goes to port 80. The security group dropped those requests without an answer, so the browser waited until it gave up, and the app did not open.

## Options

### A. HTTPS only

- For: nothing to add, and nothing answers on port 80.
- Against: the `http://` address never answers, and the person sees a timeout rather than the app.

### B. A listener on port 80 that redirects to HTTPS

The load balancer answers every request on port 80 with a permanent redirect to the same host, path and query over HTTPS (Elastic Load Balancing User Guide for Application Load Balancers, "Redirect actions").

- For: one listener, with no change to the app. The app never receives plain HTTP.
- Against: port 80 is open to the internet, although it serves nothing but the redirect.

### C. A listener on port 80 that forwards to the app, and the app redirects

- For: the app decides what to do with plain HTTP.
- Against: the app would need code to tell the two apart, from the `X-Forwarded-Proto` header that the load balancer adds, and the load balancer can already do the redirect without it.

## Decision

Option B.

- `infra/lib/service-stack.ts` calls `addRedirect()` on the load balancer, with its defaults: a listener for HTTP on port 80, open to the internet, that redirects to HTTPS on port 443 with status `301`.
- `APP_URL`, the certificate, the Cognito URLs and the DNS record do not change. They all use the `https://` address.

## Consequences

- The redirect is the only answer on port 80. The target group, and its health check on `/health`, stay on the HTTPS listener.
- The first request to an `http://` address travels unencrypted. The session cookie is `Secure`, so the browser does not send it on that request.
- The app sends no `Strict-Transport-Security` header, so a browser asks over HTTP again each time someone types the `http://` address.
- Browsers remember a `301`. If port 80 ever has to answer something else, browsers that have seen the redirect keep following it until their cache expires.
- The release workflow deploys `JobTrackerService`, so the listener is created by the first release after the change, with no deployment from a computer.
- After a release by hand, step 8 of "Releasing by hand" in the README checks the redirect.
