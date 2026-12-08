# ADR 0021: The Cognito client secret is put into Secrets Manager by hand

- Status: Accepted
- Date: 7 December 2026

## Context

The app proves its identity to Cognito with a client secret, which it reads from `COGNITO_CLIENT_SECRET`. Cognito generates the value when the app client is created (ADR 0005). It is not an output of the stack.

The requirements ask for the secret to be injected at runtime. Amazon ECS can copy a value from AWS Secrets Manager into an environment variable when a task starts (Amazon ECS Developer Guide, "Pass Secrets Manager secrets through Amazon ECS environment variables"). So the value has to get from Cognito to Secrets Manager.

## Options

### A. By hand, once, with the AWS CLI

- For: the value goes from Cognito to Secrets Manager and nowhere else. CDK knows only the name of the secret.
- Against: a manual step before the first deployment, and a copy that goes stale if the client secret changes.

### B. With CDK

CDK can read the client secret and store it in a secret that it creates.

- For: no manual step, and the secret is removed with its stack.
- Against: CDK reads the value with a Lambda function that it adds to the stack, so the value passes through that function and through CloudFormation.

## Decision

Option A.

- One AWS CLI command reads the value from Cognito and creates the secret, without printing the value.
- The secret is named `job-tracker/cognito`, and the task definition of the app refers to it by that name.

## Consequences

- The name must not end with a hyphen and six characters, as `-secret` does. Secrets Manager adds an ending of that form to every secret's ARN, so it takes such a name for a complete ARN and does not find the secret (AWS Secrets Manager API Reference, "CreateSecret").
- The secret must exist before the service is deployed, or the app's tasks cannot start.
- If the app client is replaced, the secret is updated by hand. ECS reads it when a task starts, so the service then needs a new deployment.
- `cdk destroy` does not remove the secret. The cleanup deletes it with a command of its own.
- The ECS task execution role needs permission to read the secret.
