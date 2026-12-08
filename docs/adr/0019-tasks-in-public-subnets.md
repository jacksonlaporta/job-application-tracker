# ADR 0019: The tasks run in public subnets, without a NAT gateway

- Status: Accepted
- Date: 7 December 2026

## Context

The app and the migrations run as ECS Fargate tasks (ADR 0013). The tasks connect to services outside the VPC: Amazon ECR for the image, Secrets Manager for the credentials, CloudWatch Logs for the logs, and the token endpoint of the Cognito domain when someone signs in.

"For a task on Fargate to pull a container image, the task must have a route to the internet" (Amazon ECS Developer Guide, "Fargate task networking"). VPC endpoints are the alternative: private connections from the VPC to one AWS service each.

The database is in subnets with no route to the internet (ADR 0015). The tasks reach it inside the VPC, so this decision does not affect it.

Prices are for `eu-west-2`, before VAT (AWS Price List API, 5 December 2026).

## Options

### A. Public subnets, with a public IP address for each task

- For: nothing extra to run. A public IPv4 address costs 0.005 US dollars an hour, about £2.82 a month.
- Against: each task has an address on the internet, so its security group is what keeps unwanted traffic out.

### B. Private subnets and a NAT gateway

- For: the tasks cannot be reached from the internet, whatever their security groups allow.
- Against: 0.05 US dollars an hour, about £28 a month, plus a charge per GB. That is more than the database and the app's task together.

### C. Private subnets and VPC endpoints

- For: traffic to AWS services stays inside the AWS network.
- Against: sign-in would not work. Authorisation code grants and the other OAuth 2.0 workflows that use the Cognito domain "are inaccessible through VPC endpoints" (Amazon Cognito Developer Guide, "Amazon Cognito user pools and AWS PrivateLink"). Most of the endpoints are also charged by the hour.

## Decision

Option A.

- The VPC spans two Availability Zones, with no NAT gateway. Each zone has a public subnet and a subnet with no route to the internet.
- The app's tasks and the migration task run in the public subnets, each with a public IP address.
- The app's security group accepts traffic only from the load balancer's security group.

## Consequences

- A task started without a public IP address cannot pull its image, so it never starts. The migration task is started by hand, so its command must ask for the address.
- A mistake in a task's security group would expose that task to the internet.
- Moving to option B later changes the subnets and the routes, not the app or its images.
