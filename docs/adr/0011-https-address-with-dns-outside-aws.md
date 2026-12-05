# ADR 0011: The deployed app lives on a subdomain of a domain I own, with the DNS kept outside AWS

- Status: Accepted
- Date: 5 December 2026

## Context

The brief for Checkpoint 3 asks for the app behind an HTTPS load balancer. A public certificate from AWS Certificate Manager (ACM) needs a domain name I control. I own a domain whose DNS is run by a provider outside AWS.

The usual way to let AWS manage only a subdomain is to create a Route 53 hosted zone for it and add `NS` records for that subdomain at the parent domain's DNS provider (Amazon Route 53, [Creating a subdomain that uses Route 53 without migrating the parent domain](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/CreatingNewSubdomain.html)). My DNS provider allows `NS` records only for the whole domain, not for a subdomain.

ACM proves control of a name with a `CNAME` record. Validation fails after 72 hours without it, and the certificate renews automatically only while the record stays in place ([ACM DNS validation](https://docs.aws.amazon.com/acm/latest/userguide/dns-validation.html)).

## Options

### A. Keep the DNS at the current provider, and add the records by hand

- For: no cost, and the other records of the domain are not touched.
- Against: CDK cannot create the records. Two `CNAME` records are added by hand at the DNS provider: the ACM validation record, and the subdomain pointing to the load balancer's DNS name. That name changes when the load balancer is recreated, so the second record must then be updated.

### B. Move the DNS of the whole domain to Route 53

- For: CDK creates the validation record and an alias record for the load balancer, and keeps them correct after every deployment.
- Against: every existing record of the domain has to be copied to Route 53 before the name servers change, or the rest of the domain stops working. A hosted zone costs 0.50 US dollars a month, about £0.39.

## Decision

Option A, with one subdomain of my domain as the app's address.

- The address, with `https://`, is the `APP_URL` of the deployed app.
- The Cognito app client allows the address followed by `/auth/callback` as a callback URL, and the address followed by `/` as a sign-out URL, next to the `localhost` ones.
- The ACM certificate is for that subdomain, in `eu-west-2`, the region of the load balancer, with DNS validation.
- The domain and the DNS provider are not named in this repository. Code and documents use `jobs.example.com` in its place, and the real address is supplied at deploy time.

## Consequences

- During the first deployment, the validation `CNAME` from ACM is added at the DNS provider while `cdk deploy` waits for the certificate, or the certificate is created first in a stack of its own. The record stays in place afterwards, for renewals.
- The stack outputs the load balancer's DNS name. After a fresh deployment, the subdomain's record is checked against it.
- If the domain has `CAA` records, one must allow `amazon.com`, or ACM cannot issue the certificate ([Set up to use ACM](https://docs.aws.amazon.com/acm/latest/userguide/setup-caa.html)).
- The cleanup after the review removes the subdomain's record, so the name does not point to an address that AWS may give to someone else.
- The README lists the two records, so that someone else deploying the app knows what to add at their own DNS provider.
