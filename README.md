# Job Application Tracker

Track job applications in one place: which roles are saved, applied for, at interview or closed.

> Status: updated on 15 December 2026. Checkpoints 1 to 4 are built. Signed out, the root address shows a landing page that explains the app and leads to sign-in. Signed in, it shows the tracker. Each user signs in with Amazon Cognito, and sees, edits and deletes only their own applications. The app runs on AWS, and GitHub Actions releases every merge to `main` once its checks pass. A failed migration stops the release before the app is updated, and a release that fails its health check is rolled back automatically.

## Tech stack

- Next.js with the App Router, React and TypeScript
- Tailwind CSS
- PostgreSQL 18, run locally with Docker Compose, and on AWS with Amazon RDS
- Prisma ORM 7 for data access and migrations
- Zod 4 to validate the input of the forms on the server
- csv-parse to read the rows of an uploaded CSV file
- Jest for unit tests, and for integration tests against a PostgreSQL test database
- Amazon Cognito for sign-in
- The AWS SDK for JavaScript, to sign the uploads of CSV files to Amazon S3, to read the uploaded files, and to read the import queue on Amazon SQS
- esbuild, to put the background worker and its packages in one file
- Docker and Amazon ECS, on AWS Fargate, to run the app and the background worker on AWS
- AWS CDK, which defines the AWS resources in `infra/`
- Playwright for end-to-end tests of the main flows

## Roadmap

The project is built in checkpoints. The last one is an outline and may change.

| Checkpoint | Scope                                                                                                                                | Status  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| 1          | Local application with Next.js and PostgreSQL: create applications, list them and change their stage                                 | Built   |
| 2          | Accounts and permissions with Amazon Cognito: sign-in, sessions, and each user limited to their own applications                     | Built   |
| 3          | Deployment and troubleshooting on AWS: Docker, AWS CDK, Amazon ECS, health checks, CloudWatch logs and rolling back a failed release | Built   |
| 4          | Releases from GitHub Actions: checks on every pull request, then each merge to `main` built, migrated, deployed and verified on AWS  | Built   |
| 5          | Importing applications from an uploaded CSV file in the background with Amazon SQS, where a retried import adds no duplicates        | Planned |

## Requirements

- Node.js 24, the major version set in `.nvmrc`. The production image uses the exact version set in the `Dockerfile`
- npm
- Docker, to run PostgreSQL and to build the production image
- An AWS account and the AWS CLI version 2, to deploy the Cognito user pool and the other AWS resources
- A domain whose DNS records you can change, only to deploy the app to AWS

## Getting started from a fresh clone

1. Install dependencies:

   ```bash
   npm ci
   ```

2. Create the environment file and review its values:

   ```bash
   cp .env.example .env
   ```

3. Start PostgreSQL. This starts two databases: one for the app, and one for the integration and end-to-end tests:

   ```bash
   docker compose up -d
   ```

4. Apply the migrations:

   ```bash
   npx prisma migrate deploy
   ```

   This creates the `applications`, `users`, `sessions` and `imports` tables, the stage and import state enums and the check constraints in the empty database. The Prisma client is not committed: `npm ci` generates it through the `postinstall` script.

5. Deploy the Cognito user pool and fill in the `COGNITO_` variables in `.env`, as described in [Setting up Cognito](#setting-up-cognito).

6. Start the app:

   ```bash
   npm run dev
   ```

7. Open http://localhost:3000. Signed out, the page describes the app and offers "Sign in or create an account". After sign-in, the same address shows the tracker.

### A local database from Checkpoint 1

Checkpoint 2 gives every application a required owner. A database that still holds applications from Checkpoint 1 cannot take that migration: those rows have no owner, so `npx prisma migrate deploy` fails and leaves them as they are. It never deletes them.

Those rows were fictional test data, so the treatment is to start clean. Reset the local database, which deletes every table and applies all the migrations again:

```bash
npx prisma migrate reset
```

This also deletes any accounts and sessions created while testing, so sign in again afterwards. `npx prisma migrate status` then reports that the database schema is up to date.

For a database with real data, the treatment would be different: add the owner as optional, assign the existing rows to an explicitly chosen account with a script, then make the owner required in a second migration.

### Setting up Cognito

The AWS resources are defined in `infra/`, a separate AWS CDK app with its own dependencies. Running the app locally needs only one of its stacks, `JobTrackerAuth`, which creates:

- a user pool where people sign up with an email address, confirmed with a code sent by email;
- an app client with a client secret, using the authorisation code flow;
- a domain for the sign-in pages that Cognito hosts, called managed login.

1. Sign in to the AWS CLI with a profile that can deploy CloudFormation stacks.

2. Install the dependencies of `infra/` and create `infra/.env`:

   ```bash
   cd infra
   npm ci
   cp .env.example .env
   ```

   The file holds `APP_DOMAIN`, the address of the deployed app, without `https://`. Every `cdk` command stops if it is missing. To run the app locally, leave the example address as it is.

3. Deploy the stack, from the same folder. `cdk bootstrap` is needed once for each account and Region:

   ```bash
   npx cdk bootstrap --profile <profile>
   npx cdk deploy JobTrackerAuth --profile <profile>
   ```

   The managed login domain prefix, `job-tracker-app`, is set in `infra/bin/infra.ts`. Every AWS account in a Region shares the same set of prefixes, so if the deploy reports that the domain already exists, choose another prefix and deploy again.

4. The deploy prints the stack's outputs. Copy three of them into the `.env` file at the root of the repository. The outputs whose names start with `PublishOutput` are for the other stacks:

   | Output            | Variable            |
   | ----------------- | ------------------- |
   | `Issuer`          | `COGNITO_ISSUER`    |
   | `ManagedLoginUrl` | `COGNITO_DOMAIN`    |
   | `ClientId`        | `COGNITO_CLIENT_ID` |
   | `UserPoolId`      | Used in step 5 only |

5. The client secret is not a stack output. Read it with the AWS CLI and paste it into the same file as `COGNITO_CLIENT_SECRET`. Do not commit it or paste it anywhere else:

   ```bash
   aws cognito-idp describe-user-pool-client --user-pool-id <UserPoolId> --client-id <ClientId> --query UserPoolClient.ClientSecret --output text --profile <profile>
   ```

The stack registers these URLs with the app client, and the same two for the deployed app, which start with `https://` and `APP_DOMAIN`:

| URL                                   | Purpose                                                    |
| ------------------------------------- | ---------------------------------------------------------- |
| `http://localhost:3000/auth/callback` | Callback URL: where Cognito sends the browser after sign-in |
| `http://localhost:3000/`              | Sign-out URL: where Cognito sends the browser after sign-out |

Cognito accepts only an exact match, so when the app runs locally, `APP_URL` must be `http://localhost:3000`, with no slash at the end. Cognito allows `http` only for `localhost`. To run the app at another address, add it to `appUrls` in `infra/bin/infra.ts` and deploy again.

### Environment variables

| Variable                | Purpose                                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_USER`         | Database user, created when the data volume is first initialised                                                      |
| `POSTGRES_PASSWORD`     | Password for that user                                                                                                |
| `POSTGRES_DB`           | Database created on first start                                                                                       |
| `POSTGRES_PORT`         | Port on your machine that maps to PostgreSQL. Defaults to 5432                                                        |
| `POSTGRES_CONTAINER_NAME` | Name of the app database's container. Optional: defaults to `postgres-dev`                                        |
| `DATABASE_URL`          | Connection string used by the app. It must match the values above                                                     |
| `DATABASE_HOST`         | Database host. Read only when `DATABASE_URL` is not set, as in the deployed tasks                                     |
| `DATABASE_PORT`         | Database port. Read only when `DATABASE_URL` is not set                                                               |
| `DATABASE_USER`         | Database user. Read only when `DATABASE_URL` is not set                                                               |
| `DATABASE_PASSWORD`     | Database password, percent-encoded in the connection string. Read only when `DATABASE_URL` is not set                 |
| `DATABASE_NAME`         | Database name. Read only when `DATABASE_URL` is not set                                                               |
| `TEST_POSTGRES_USER`    | Database user of the test database, a separate PostgreSQL server                                                      |
| `TEST_POSTGRES_PASSWORD` | Password for that user                                                                                               |
| `TEST_POSTGRES_DB`      | The test database, created each time its container starts                                                             |
| `TEST_POSTGRES_PORT`    | Port on your machine that maps to the test database. Defaults to 5434                                                 |
| `TEST_DATABASE_URL`     | Connection string used by the integration and end-to-end tests. It must match the `TEST_POSTGRES_` values, and differ from `DATABASE_URL` |
| `APP_URL`               | The address the app runs at, `http://localhost:3000`. The callback and sign-out addresses are built from it            |
| `COGNITO_ISSUER`        | The user pool's issuer URL, from the `Issuer` output                                                                  |
| `COGNITO_DOMAIN`        | The managed login domain, from the `ManagedLoginUrl` output                                                           |
| `COGNITO_CLIENT_ID`     | The app client's ID, from the `ClientId` output                                                                       |
| `COGNITO_CLIENT_SECRET` | The app client's secret. Read with the AWS CLI, never committed                                                       |
| `IMPORTS_BUCKET`        | The S3 bucket that CSV files are uploaded to. Empty locally. On AWS, `JobTrackerService` sets it from `JobTrackerImports` |
| `IMPORTS_QUEUE_URL`     | The address of the import queue on Amazon SQS. Only the background worker reads it. Empty locally. On AWS, `JobTrackerService` sets it from `JobTrackerImports` |

When `DATABASE_URL` is not set, the connection string is built from the five `DATABASE_` variables, with TLS required (ADR 0016, ADR 0018). Set all five or none: with only some of them, the app and the Prisma commands stop with an error that names the missing ones.

If another PostgreSQL is already listening on port 5432, set `POSTGRES_PORT` to a free port such as 5433 and use the same port in `DATABASE_URL`. The same applies to `TEST_POSTGRES_PORT` and `TEST_DATABASE_URL`.

The user, password and database name of the app's database are applied only when the data volume is first created. To change them later, reset the database. The test database keeps its data in memory, so it is created again, empty, each time its container starts, and new `TEST_POSTGRES_` values apply at the next start.

The test database has its own user and password, which reach no other database. The integration tests delete data and the end-to-end tests add some, so they never use the credentials of the app's database.

Without the `COGNITO_` variables and `APP_URL`, nobody can sign in, so the page only shows the landing page.

Leave `IMPORTS_BUCKET` empty locally. The imports page, `/imports`, then says "Importing from a CSV file is not available here." in the place of the file field, above the list of imports. Files are uploaded only from the deployed app, and the bucket's CORS rule does not name `http://localhost:3000` (ADR 0040). Leave `IMPORTS_QUEUE_URL` empty too: the worker runs only on AWS, and in the tests, which give it the address of a local server.

### Database commands

| Purpose                                    | Command                                                         |
| ------------------------------------------ | --------------------------------------------------------------- |
| Start both databases                       | `docker compose up -d`                                          |
| Check that they are running                | `docker compose ps`                                             |
| Stop both and keep the app's data          | `docker compose down`                                           |
| Reset the app's database to empty          | `docker compose down -v`                                        |

Stopping the test database's container deletes its data. The integration and the end-to-end tests apply the migrations before they run, so an empty test database needs no other step.

### Prisma commands

| Purpose                                                      | Command                                              |
| ------------------------------------------------------------ | ---------------------------------------------------- |
| Apply the committed migrations                               | `npx prisma migrate deploy`                          |
| Check which migrations are applied                           | `npx prisma migrate status`                          |
| Delete every table and apply the migrations again            | `npx prisma migrate reset`                           |
| Generate the client again after changing the schema          | `npx prisma generate`                                |
| Create a migration after changing the schema                 | `npx prisma migrate dev --name <name>`               |
| Write a migration without applying it, to edit its SQL first | `npx prisma migrate dev --create-only --name <name>` |

The Prisma CLI reads its settings, including the database URL, from `prisma7.config.ts`. That is the file name used by Prisma ORM 7.10 and later, and the CLI finds it without a `--config` flag.

Names: the Prisma schema uses singular models and camelCase fields, such as `Application` and `createdAt`. The database uses plural snake_case names, such as `applications` and `created_at`. SQL written by hand uses the database names.

## Running the production image locally

The `Dockerfile` builds two images from the same source, both for the processor architecture of the machine that builds them (ARM64 on Apple silicon):

| Target    | Image             | What it does                                                                              |
| --------- | ----------------- | ----------------------------------------------------------------------------------------- |
| `runner`  | `tracker`         | The app: the Next.js standalone server on port 3000, run as the unprivileged `node` user |
| `migrate` | `tracker-migrate` | Runs `prisma migrate deploy` once and exits                                               |

Both images are tagged with the short hash of the Git commit they were built from, so the running version can always be traced to a commit. Build from a clean working tree, or the image holds changes that the tag does not name.

1. Start the app's database with `docker compose up -d`, and stop `npm run dev` if it is running, so that port 3000 is free.

2. Build both images:

   ```bash
   TAG=$(git rev-parse --short HEAD)
   docker build --target migrate -t tracker-migrate:$TAG .
   docker build -t tracker:$TAG .
   ```

3. Create `.env.docker` at the root of the repository, with the six variables the app reads. Copy the values from `.env`, with two differences:

   - no quotes around any value, because `docker run --env-file` keeps quotes as part of the value;
   - `host.docker.internal` instead of `localhost` in `DATABASE_URL`, with the same port, because inside a container `localhost` is the container itself.

   ```
   APP_URL=http://localhost:3000
   COGNITO_ISSUER=<as in .env>
   COGNITO_DOMAIN=<as in .env>
   COGNITO_CLIENT_ID=<as in .env>
   COGNITO_CLIENT_SECRET=<as in .env>
   DATABASE_URL=postgresql://<user>:<password>@host.docker.internal:<port>/<database>
   ```

   Git ignores the file, through the `.env*` rule in `.gitignore`, and `.dockerignore` keeps it out of the image.

4. Apply the migrations from the `migrate` image:

   ```bash
   docker run --rm --env-file .env.docker tracker-migrate:$TAG
   ```

   The output names `host.docker.internal` with the port of `DATABASE_URL`, and ends with `No pending migrations to apply.` when the database is up to date.

5. Start the app from the `runner` image:

   ```bash
   docker run --rm --name tracker-local -p 3000:3000 --env-file .env.docker tracker:$TAG
   ```

6. In a second terminal, check which version is running:

   ```bash
   docker ps --filter name=tracker-local --format '{{.Image}}'
   ```

   It prints `tracker:` followed by the commit hash.

7. Open http://localhost:3000, sign in, create an application and change its stage.

8. Stop the app with `docker stop tracker-local`. The container is removed when it stops.

The image runs with `NODE_ENV=production`, so the session cookies are `Secure`. Chrome and Firefox accept `Secure` cookies on `http://localhost`.

`.env.docker` has no `IMPORTS_BUCKET`, so `/imports` says that importing is not available, as in local development.

The `runner` image also holds the background worker, `build/import-worker.mjs`, which these steps do not start. It runs only on AWS, where a second ECS service starts the same image with the command `node build/import-worker.mjs` (ADR 0042).

## Deploying to AWS

The app runs as an Amazon ECS service on AWS Fargate, behind an HTTPS load balancer, with its database on Amazon RDS. The load balancer also answers plain HTTP, on port 80, only to redirect to the same address over HTTPS. A second ECS service runs the background worker, which processes the uploaded CSV files. These CDK stacks create it all:

| Stack                    | What it creates                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------- |
| `JobTrackerAuth`         | The Cognito user pool, deployed in [Setting up Cognito](#setting-up-cognito)         |
| `JobTrackerCertificate`  | The HTTPS certificate for the app's address                                         |
| `JobTrackerImages`       | Two Amazon ECR repositories, `tracker` and `tracker-migrate`, for the Docker images. Each keeps its five most recently pushed images |
| `JobTrackerImports`      | The S3 bucket for uploaded CSV files, which deletes each file after 7 days and whose CORS rule names the app's address, and the import queue on Amazon SQS, with its dead-letter queue. The browser uploads to the bucket with a form that the app signs, and the worker reads the queue and the files |
| `JobTrackerData`         | The network, and the PostgreSQL database on Amazon RDS                              |
| `JobTrackerMigration`    | The ECS cluster, and the task that applies the database migrations                  |
| `JobTrackerService`      | The load balancer, the ECS service that runs the app, `tracker`, and the one that runs the worker, `tracker-import-worker` |
| `JobTrackerGitHubAccess` | GitHub's OIDC provider, and the role that GitHub Actions uses to release the app    |

The reasons behind this setup are in ADR 0011, ADR 0013 to ADR 0024, ADR 0027, ADR 0028, ADR 0032, ADR 0033, ADR 0039, ADR 0040, ADR 0042 and ADR 0043.

### Setting up the AWS resources

These steps are needed once. Follow [Setting up Cognito](#setting-up-cognito) first. It prepares `infra/` and the AWS account. Then, in each terminal you use, go to `infra/` and choose the AWS CLI profile. Its Region is where everything is created:

```bash
cd infra
export AWS_PROFILE=<profile>
```

1. Choose the app's address, a subdomain such as `jobs.example.com`. Set it as `APP_DOMAIN` in `infra/.env`, without `https://`. Git ignores that file.

2. Check the address, and whether Amazon may issue a certificate for it. A domain's `CAA` records list the authorities that may:

   ```bash
   (source ./.env; echo "Address: $APP_DOMAIN"; dig +short CAA "$APP_DOMAIN"; dig +short CAA "${APP_DOMAIN#*.}"; echo "done")
   ```

   If nothing is printed between the address and `done`, there are no `CAA` records, and nothing to do. If there are records but none names `amazon.com`, add `0 issue "amazon.com"` to the main domain at the DNS provider, and keep the others.

3. Deploy the certificate:

   ```bash
   npx cdk deploy JobTrackerCertificate
   ```

   The command waits until a DNS record proves that you control the address. Leave it running. After about a minute, ask for the record in a second terminal:

   ```bash
   CERTIFICATE=$(aws cloudformation describe-stack-resources --stack-name JobTrackerCertificate --query "StackResources[?ResourceType=='AWS::CertificateManager::Certificate'].PhysicalResourceId" --output text)
   aws acm describe-certificate --certificate-arn $CERTIFICATE --query "Certificate.DomainValidationOptions[0].ResourceRecord" --output table
   ```

   Add it at the DNS provider:

   | Field  | What to enter                                                                                                     |
   | ------ | ----------------------------------------------------------------------------------------------------------------- |
   | Type   | `CNAME`                                                                                                           |
   | Name   | The `Name`. Most providers add the main domain themselves, so `_abc.jobs.example.com.` is entered as `_abc.jobs` |
   | Target | The `Value`. If the provider refuses the dot at the end, leave it out                                             |

   The first terminal ends with `✅  JobTrackerCertificate`, usually within half an hour. Keep the record afterwards: AWS needs it to renew the certificate.

4. Deploy the image repositories, the database, and the bucket and the queue for CSV imports. Enter `y` if the command asks for approval:

   ```bash
   npx cdk deploy JobTrackerImages JobTrackerData JobTrackerImports
   ```

   Check the bucket and the import queue:

   ```bash
   BUCKET=$(aws cloudformation describe-stacks --stack-name JobTrackerImports --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)
   aws s3api get-bucket-lifecycle-configuration --bucket "$BUCKET" --query "Rules[].[ID, Status, Expiration.Days]" --output text
   aws sqs get-queue-attributes --queue-url "$(aws sqs get-queue-url --queue-name tracker-imports --query QueueUrl --output text)" --attribute-names VisibilityTimeout MessageRetentionPeriod RedrivePolicy --query Attributes --output json
   ```

   The first command prints `expire-uploaded-files`, `Enabled` and `7`. The second shows `"VisibilityTimeout": "60"`, `"MessageRetentionPeriod": "345600"`, which is 4 days, and a `RedrivePolicy` that names `tracker-imports-dead-letter`, with `"maxReceiveCount":5`. When the stack sets up the bucket's notification, S3 sends a test message, `s3:TestEvent`, to the queue. The worker deletes it once `JobTrackerService` is deployed. A message that nothing reads expires after 4 days.

   Then check the database:

   ```bash
   aws rds describe-db-instances --query "DBInstances[?DBName=='tracker'].{Status:DBInstanceStatus,Class:DBInstanceClass,Version:EngineVersion,StorageGB:AllocatedStorage,StorageType:StorageType,Encrypted:StorageEncrypted,Public:PubliclyAccessible}" --output table
   ```

   It shows `available`, `db.t4g.micro`, a version that starts with 18, 20 GB of `gp3` storage, `True` for `Encrypted` and `False` for `Public`.

5. Copy the Cognito client secret to AWS Secrets Manager. The value is not printed:

   ```bash
   POOL=$(aws cloudformation describe-stacks --stack-name JobTrackerAuth --query "Stacks[0].Outputs[?OutputKey=='UserPoolId'].OutputValue" --output text)
   CLIENT=$(aws cloudformation describe-stacks --stack-name JobTrackerAuth --query "Stacks[0].Outputs[?OutputKey=='ClientId'].OutputValue" --output text)
   aws secretsmanager create-secret --name job-tracker/cognito --secret-string "$(aws cognito-idp describe-user-pool-client --user-pool-id $POOL --client-id $CLIENT --query UserPoolClient.ClientSecret --output text)" --query Name --output text
   ```

   It prints `job-tracker/cognito`.

6. Give GitHub Actions access to AWS. GitHub Actions signs in to AWS through OpenID Connect (OIDC): each job gets a short-lived token from GitHub, and AWS swaps it for temporary credentials of one role. No AWS key is stored in GitHub. AWS accepts these tokens only from an OIDC provider, a record in the AWS account that names GitHub. An account can have only one for GitHub, and `JobTrackerGitHubAccess` creates it. Check that the account has none yet:

   ```bash
   aws iam list-open-id-connect-providers --query "OpenIDConnectProviderList[].Arn" --output text | tr '\t' '\n' | grep -c "token.actions.githubusercontent.com"
   ```

   It prints `0`. If it prints `1`, another project already created the provider: change `infra/lib/github-access-stack.ts` to import it with `iam.OidcProviderNative.fromOidcProviderArn` instead of creating one.

   The role trusts only the `demo` environment of the repository set in `infra/bin/infra.ts`: `gitHubRepository`, its name as `<owner>/<repository>`, and `gitHubOwnerId` and `gitHubRepositoryId`, the numeric IDs of the owner and of the repository. GitHub puts both IDs in the tokens of repositories created after 15 July 2026, and of older ones that opted in to immutable subject claims. In a fork, set all three first. The IDs are public:

   ```bash
   curl -s https://api.github.com/repos/<owner>/<repository> | jq '{gitHubOwnerId: .owner.id, gitHubRepositoryId: .id}'
   ```

   Then deploy the stack. Enter `y` when the command lists the new IAM permissions:

   ```bash
   npx cdk deploy JobTrackerGitHubAccess
   ```

   Check whom the role trusts:

   ```bash
   ROLE_ARN=$(aws cloudformation describe-stacks --stack-name JobTrackerGitHubAccess --query "Stacks[0].Outputs[?OutputKey=='RoleArn'].OutputValue" --output text)
   aws iam get-role --role-name "${ROLE_ARN##*/}" --query "Role.AssumeRolePolicyDocument.Statement[0].Condition" --output json
   ```

   It shows `sts.amazonaws.com` as the `aud` value, and `repo:<owner>@<owner ID>/<repository>@<repository ID>:environment:demo` as the `sub` value.

   If a release later fails with `Not authorized to perform sts:AssumeRoleWithWebIdentity`, compare that `sub` with the subject GitHub sent, which CloudTrail records for each attempt:

   ```bash
   aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=AssumeRoleWithWebIdentity --max-results 5 --query "Events[].CloudTrailEvent" --output json | jq -r '.[] | fromjson | [.eventTime, (.errorCode // "ok"), .userIdentity.userName] | @tsv'
   ```

7. Create the `demo` environment on GitHub. In the repository, open Settings → Environments → New environment, enter `demo`, and select Configure environment. The name must match `gitHubEnvironment` in `infra/bin/infra.ts`. Then:

   - Under Deployment branches and tags, choose Selected branches and tags, and add a rule for the branch `main`. A workflow run on any other branch cannot use the environment, so it cannot get the role's credentials.
   - Under Environment secrets, add `AWS_ROLE_ARN`, with the value that `echo "$ROLE_ARN"` prints, and `APP_DOMAIN`, with the value in `infra/.env`. Only jobs that name the `demo` environment receive them, and GitHub hides their values in the run logs.
   - Under Deployment protection rules, select Required reviewers, add your own account, and select Save protection rules. Leave Prevent self-review unselected: in a repository with one maintainer, the person who merges is the person who approves. Each release then waits for an approval (ADR 0036).

### Releasing a version

Every push to `main` starts a release. In the CI workflow, the `deploy` job follows the `check` job for the same commit, and never runs for a pull request. One release runs at a time: a merge during a release waits, and a newer merge replaces the one that waits.

A release waits for an approval before it changes anything (ADR 0036). Once `check` has passed, the run shows that `deploy` is waiting for a review. Open the run on the repository's Actions page, select Review deployments, tick `demo`, and select Approve and deploy. To stop the release, select Reject instead: the run fails, the running version keeps serving, and the commit goes out with the next approved release. When more than one release waits, reject the older ones and approve the newest, which contains their changes.

Once approved, the job:

1. builds both images for ARM64, tagged with the full commit hash;
2. compares the stacks that you deploy by hand with the code. If one of them is not deployed as in the code, the job stops before it changes anything in AWS (ADR 0043);
3. pushes the images to Amazon ECR;
4. deploys `JobTrackerMigration` with the new tag, runs the migration task, and stops unless it exits with `0`, so a failed migration leaves the running version as it is. Before the next release, follow [After a failed migration](#after-a-failed-migration);
5. deploys `JobTrackerService` with the new tag, to the app and to the worker. If the app's new version fails its health check, ECS goes back to the previous version, and the job fails. If the worker's does, the job fails too, and CloudFormation takes the whole update back, the app's new version included (ADR 0042);
6. checks the release. For the app and for the worker, the rollout is complete, and the running task uses the image that ECR holds for the commit. The worker's task is `HEALTHY`, and the app's `/health` answers 200 over HTTPS. The step waits up to 15 minutes for both services, and stops at once when a rollout is `FAILED`. It takes nothing back when it fails: the version that step 5 deployed stays.

In the log of step 6, the health of the app's task is always `UNKNOWN`: its container has no health check of its own, because the load balancer checks `/health`.

The runs are on the repository's Actions page. When a release fails after step 2, its last step shows the version that the app and the worker are set to run, what `/health` answers, and the latest events of both services. The run does not show the containers' logs, because anyone signed in to GitHub can read it. Read them from your computer. The app and the worker write to the same log group, and the prefix of the log stream tells them apart:

```bash
aws logs tail /tracker/migrate --since 1h
aws logs tail /tracker/app --log-stream-name-prefix app --since 1h
aws logs tail /tracker/app --log-stream-name-prefix worker --since 1h
```

The job deploys only `JobTrackerMigration` and `JobTrackerService`. The other stacks are deployed by hand, from your computer. When a merged change touches one of them, deploy it before you approve the release. Wait until the release asks for its approval. Then, from the root of the repository, after `export AWS_PROFILE=<profile>`, update `main` and deploy the stack. With an older `main`, the deploy would send the stack without the change:

```bash
git switch main
git pull
cd infra
npx cdk deploy <stack>
```

If you approve the release first, it stops at step 2, with nothing changed in AWS, and names the stacks to deploy. Deploy them as above, select Re-run failed jobs in the same run, and approve it again. Step 2 also stops a release in these cases:

- An update of `aws-cdk-lib` changed the template of one of these stacks. Deploy that stack in the same way.
- The run is of an older commit, and one of these stacks has changed since. Approve the release of the newest commit instead.
- CDK cannot compare a stack. The log shows CDK's error.

The step compares templates, so it does not see a change made in the AWS console.

`JobTrackerService` reads values from other stacks, such as the bucket's name and the queue's address from `JobTrackerImports`. `infra/cdk.json` makes CDK pass these values as weak references: the producing stack publishes outputs whose names start with `PublishOutput`, and the consuming stack reads them with `Fn::GetStackOutput`, which fails when they do not exist.

After you deploy `JobTrackerImports`, check the bucket's CORS rule before you approve the release:

```bash
BUCKET=$(aws cloudformation describe-stacks --stack-name JobTrackerImports --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)
aws s3api get-bucket-cors --bucket "$BUCKET" --output json
```

`CORSRules` holds one rule. Its `AllowedMethods` is `POST` alone, and its `AllowedOrigins` is the app's address alone, such as `https://jobs.example.com`.

[Release by hand](#releasing-by-hand) instead when:

- the load balancer is new, as in the first release, because `/health` answers only once the app's address points to it (step 7 of [Releasing by hand](#releasing-by-hand));
- `JobTrackerData` was removed. Until a release by hand creates it again, every release from the workflow stops at step 2. The `check` job is not affected.

### Releasing by hand

Use these steps for the first release, when the workflow cannot run, or to release a commit again. Check the Actions page first: a release by hand must not run at the same time as one in GitHub Actions. Both images are built from `main` and tagged with its latest commit. In a new terminal, choose the AWS CLI profile again with `export AWS_PROFILE=<profile>`, and start from the root of the repository.

1. Update `main`:

   ```bash
   git switch main
   git pull
   git status --short
   ```

   The last command must print nothing. Otherwise the images would hold changes that their tag does not name.

2. Build both images:

   ```bash
   TAG=$(git rev-parse HEAD)
   docker build --platform linux/arm64 --target migrate -t tracker-migrate:$TAG .
   docker build --platform linux/arm64 -t tracker:$TAG .
   ```

3. Push them to Amazon ECR:

   ```bash
   REGISTRY=$(aws ecr describe-repositories --repository-names tracker --query "repositories[0].repositoryUri" --output text | cut -d / -f 1)
   aws ecr get-login-password | docker login --username AWS --password-stdin $REGISTRY
   for IMAGE in tracker tracker-migrate; do
     docker tag $IMAGE:$TAG $REGISTRY/$IMAGE:$TAG
     docker push $REGISTRY/$IMAGE:$TAG
   done
   ```

4. Deploy the migration task. Enter `y` if the command asks for approval:

   ```bash
   cd infra
   npx cdk deploy JobTrackerMigration --parameters JobTrackerMigration:ImageTag=$TAG
   ```

5. Run the migrations, and wait for them to finish:

   ```bash
   NETWORK=$(aws cloudformation describe-stacks --stack-name JobTrackerMigration --query "Stacks[0].Outputs[?OutputKey=='NetworkConfiguration'].OutputValue" --output text)
   TASK=$(aws ecs run-task --cluster tracker --task-definition tracker-migrate --launch-type FARGATE --network-configuration "$NETWORK" --query "tasks[0].taskArn" --output text)
   aws ecs wait tasks-stopped --cluster tracker --tasks $TASK
   aws ecs describe-tasks --cluster tracker --tasks $TASK --query "tasks[0].[containers[0].exitCode, stoppedReason]" --output text
   ```

   The result must start with `0`. If it does not, stop here: the version already running is not affected. `aws logs tail /tracker/migrate --since 1h` shows what happened, and [After a failed migration](#after-a-failed-migration) shows how to recover.

6. Deploy the app. Enter `y` if the command asks for approval:

   ```bash
   npx cdk deploy JobTrackerService --parameters JobTrackerService:ImageTag=$TAG
   ```

   The command waits until the new version passes its health check. After three failed tasks of the app, ECS goes back to the previous version, and the command ends with an error. After three failed tasks of the worker, CloudFormation takes the whole update back, the app's new version included, and the command ends with an error too. To find out why, read the events of the app's service and then its logs. The commands for the worker are in [Checking the worker](#checking-the-worker):

   ```bash
   aws ecs describe-services --cluster tracker --services tracker --query "services[0].events[:20].[createdAt, message]" --output text
   aws logs tail /tracker/app --log-stream-name-prefix app --since 1h
   ```

7. If the load balancer is new, as in the first release, point the app's address to it. Add a record at the DNS provider, or update the one that is there:

   | Field  | What to enter                                                         |
   | ------ | --------------------------------------------------------------------- |
   | Type   | `CNAME`                                                               |
   | Name   | The subdomain, such as `jobs`                                         |
   | Target | The `LoadBalancerDnsName` output, printed at the end of the last step |

8. Check that the app answers, and which version is running:

   ```bash
   (source ./.env; curl -s -o /dev/null -w "%{http_code}\n" "https://$APP_DOMAIN/health")
   (source ./.env; curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "http://$APP_DOMAIN/health")
   aws ecs describe-task-definition --task-definition "$(aws ecs describe-services --cluster tracker --services tracker --query "services[0].taskDefinition" --output text)" --query "taskDefinition.containerDefinitions[0].image" --output text
   ```

   The first command prints `200`. The second prints `301`, followed by the same address with `https://`. The third prints the image, which ends with the tag of this release.

9. If this release created `JobTrackerService`, as the first release does, and any release after the stack was removed, [check the worker](#checking-the-worker) too.

The logs of the app and of the worker are in CloudWatch. `aws logs tail /tracker/app --follow` shows both as they arrive.

### Checking the worker

A release from the workflow checks the worker itself, in step 6 of [Releasing a version](#releasing-a-version). This check is required after a release by hand that creates `JobTrackerService`: the first release, and any release after the stack was removed. Such a release can end well with a worker that does not run, because CloudFormation may show a new service as complete before its first task fails its health check (ADR 0042).

In a terminal where `AWS_PROFILE` is set, read the state of the worker's deployment and the health of its task. The second command fails when no task is running at that moment:

```bash
aws ecs describe-services --cluster tracker --services tracker-import-worker --query "services[0].deployments[?status=='PRIMARY'].[rolloutState, failedTasks]" --output text
aws ecs describe-tasks --cluster tracker --tasks $(aws ecs list-tasks --cluster tracker --service-name tracker-import-worker --query taskArns --output text) --query "tasks[].[lastStatus, healthStatus]" --output text
```

| The answer                                                      | What to do                                                                    |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `COMPLETED`, and `RUNNING` with `HEALTHY`                       | The worker runs. Upload a file, as below                                      |
| `IN_PROGRESS`, or `COMPLETED` with a task that is not `HEALTHY` | Wait a minute and repeat both commands. After 15 minutes, treat it as `FAILED` |
| `FAILED`                                                        | The worker is broken. The app keeps working, and the messages about the uploaded files wait in the queue for up to 4 days. Once the worker runs again, it refuses a valid file whose import is 15 minutes old or more, and the person has to upload it again (ADR 0044). Read why with the commands below, and fix it in a new pull request |

The worker's events and logs say why it failed. The same two commands help when a later release fails because of the worker:

```bash
aws ecs describe-services --cluster tracker --services tracker-import-worker --query "services[0].events[:10].[createdAt, message]" --output text
aws logs tail /tracker/app --log-stream-name-prefix worker --since 1h
```

Then upload a small valid CSV file at `/imports` on the deployed app. This also checks the permission to read S3, which the health check does not see. The list below the form shows the import as "In progress" and then, with no reload, as "Finished" with its number of applications, usually within seconds, and sometimes after a minute or more. The applications are then at the top of the list on the home page, in the order of the file. If the import is still in progress after 5 minutes, the worker's logs say why.

When a release updates `JobTrackerService` and the update is still running after 20 minutes, take it back with `aws cloudformation cancel-update-stack --stack-name JobTrackerService`. CloudFormation then returns to the previous version.

### After a failed migration

A failed migration stops the release before the app is updated, so the running version keeps serving. Prisma records the failure in the `_prisma_migrations` table and applies no other migration until it is resolved: until then, every release stops at the migration step, including one that fixes or removes the migration.

These steps apply when the failed migration left the schema as it was, as a migration with a single statement does. If it applied part of its changes, read Prisma's [Patching and hotfixing](https://www.prisma.io/docs/orm/prisma-migrate/workflows/patching-and-hotfixing) guide first.

1. Read why it failed. The error names the migration:

   ```bash
   aws logs tail /tracker/migrate --since 1h
   ```

2. Mark the migration as rolled back. The task below runs the latest migration task definition, the failed release's, whose image contains the migration, with only its command changed. Set `MIGRATION` to the migration's folder name, such as `20261211095803_fail_test`:

   ```bash
   MIGRATION=<migration name>
   OVERRIDES=$(printf '{"containerOverrides":[{"name":"migrate","command":["node_modules/.bin/prisma","migrate","resolve","--rolled-back","%s"]}]}' "$MIGRATION")
   NETWORK=$(aws cloudformation describe-stacks --stack-name JobTrackerMigration --query "Stacks[0].Outputs[?OutputKey=='NetworkConfiguration'].OutputValue" --output text)
   TASK=$(aws ecs run-task --cluster tracker --task-definition tracker-migrate --launch-type FARGATE --network-configuration "$NETWORK" --overrides "$OVERRIDES" --query "tasks[0].taskArn" --output text)
   aws ecs wait tasks-stopped --cluster tracker --tasks $TASK
   aws ecs describe-tasks --cluster tracker --tasks $TASK --query "tasks[0].[containers[0].exitCode, stoppedReason]" --output text
   aws logs tail /tracker/migrate --since 10m
   ```

   The result must start with `0`, and the log must end with `Migration <migration name> marked as rolled back.` The record stays in the table, and Prisma ignores it from then on.

3. Fix or remove the migration in a pull request, and merge it. Its release applies the pending migrations as usual.

### Changing a wrong address

A certificate is valid only for the address it was requested for. If `JobTrackerService` is deployed, remove it first with `npx cdk destroy JobTrackerService`, because it uses the certificate. If the certificate is still being deployed, stop the command with `Ctrl+C`. Then delete the stack:

```bash
aws cloudformation delete-stack --stack-name JobTrackerCertificate
aws cloudformation wait stack-delete-complete --stack-name JobTrackerCertificate && echo "deleted"
```

When it prints `deleted`, remove the `CNAME` records of the old address from the DNS provider. Follow steps 1 to 3 of [Setting up the AWS resources](#setting-up-the-aws-resources) again, and update `APP_DOMAIN` in the `demo` environment's secrets on GitHub.

The next release must be [by hand](#releasing-by-hand), because it creates `JobTrackerService`, with a new load balancer. Its `cdk deploy JobTrackerService` also deploys the stacks that the service depends on, which `npx cdk list --show-dependencies` lists. Three of them hold the app's address. `JobTrackerCertificate` already holds the new one, from steps 1 to 3. The other two still hold the old one until they are deployed again: `JobTrackerAuth`, whose deploy registers the new address's callback and sign-out URLs with Cognito, and `JobTrackerImports`, whose deploy names it in the bucket's CORS rule, the only origin allowed to read S3's answer to an upload. Until both are deployed, sign-in and the uploads cannot work at the new address, and a release from the workflow stops before it changes anything and names them (ADR 0043). After the release by hand, check the CORS rule with `aws s3api get-bucket-cors`, as in [Releasing a version](#releasing-a-version).

If a later release from the workflow stops and names these three stacks although they are deployed, the `APP_DOMAIN` secret on GitHub holds another address. Correct the secret, and select Re-run failed jobs.

### Removing the AWS resources

Both options permanently delete the database, with all its data. Run the commands from `infra/`, after choosing the AWS CLI profile with `export AWS_PROFILE=<profile>`. Enter `y` when a command asks for confirmation.

To take the app down for a while, remove the app and the database. The certificate, the images, the bucket and the import queue, the Cognito client secret and GitHub Actions' access stay:

```bash
npx cdk destroy JobTrackerService JobTrackerMigration JobTrackerData
```

Then remove the subdomain's `CNAME` record from the DNS provider, because the load balancer it points to no longer exists. While the app is down, every push to `main` fails at the `deploy` job. To bring the app back, [release by hand](#releasing-by-hand): the missing stacks are created again.

To remove everything, empty the bucket first, because CloudFormation deletes a bucket only when it holds no file:

```bash
BUCKET=$(aws cloudformation describe-stacks --stack-name JobTrackerImports --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)
aws s3 rm "s3://$BUCKET" --recursive
npx cdk destroy JobTrackerService JobTrackerMigration JobTrackerData JobTrackerImports JobTrackerGitHubAccess JobTrackerImages JobTrackerCertificate
aws secretsmanager delete-secret --secret-id job-tracker/cognito --force-delete-without-recovery
```

If a file reached the bucket after it was emptied, the removal of `JobTrackerImports` fails. Run the `aws s3 rm` command again, then the `npx cdk destroy` command again.

Then remove both `CNAME` records from the DNS provider: the subdomain's and the certificate's. On GitHub, delete the `demo` environment (Settings → Environments → `demo` → Delete environment), which deletes its secrets too. To check that the stacks are gone, list the ones that are left:

```bash
aws cloudformation describe-stacks --query "Stacks[?starts_with(StackName, 'JobTracker')].StackName" --output text
```

It prints only `JobTrackerAuth`. Four things stay:

- `JobTrackerAuth`, because signing in locally uses it. `npx cdk destroy JobTrackerAuth` removes it, with every account in the user pool.
- The `CDKToolkit` stack, created by `cdk bootstrap`, because other CDK apps in the AWS account may use it.
- A small CloudWatch log group whose name starts with `/aws/lambda/JobTrackerData`, from a function that CDK adds to the network. There is one for each time the network was created.
- A small CloudWatch log group whose name starts with `/aws/lambda/JobTrackerImports`, from a function that CDK adds to set up the bucket's notification. There is one for each time `JobTrackerImports` was created.

## Verification commands

| Purpose                               | Command                    |
| ------------------------------------- | -------------------------- |
| Lint                                  | `npm run lint`             |
| Production build                      | `npm run build`            |
| Type check                            | `npm run typecheck`        |
| Unit tests                            | `npm test`                 |
| Unit tests, run again on every change | `npm run test:watch`       |
| Unit tests with a coverage report     | `npm run test:coverage`    |
| Integration tests                     | `npm run test:integration` |
| Build, then the end-to-end tests      | `npm run test:e2e`         |
| End-to-end tests, without a new build | `npx playwright test`      |

`npm run build` runs `next build`, and then esbuild, which writes the background worker and its packages to one file, `build/import-worker.mjs`. Git ignores the folder. `npm run build:worker` writes that file alone.

The coverage run prints a table and writes the full report to `coverage/`. To read it, open `coverage/lcov-report/index.html` in a browser.

The integration tests run against the test database, the `test-db` service, so it must be running first (see [Database commands](#database-commands)). Before the tests start, they:

- refuse to run when `TEST_DATABASE_URL` is missing, or when it is the same as `DATABASE_URL`, because the tests delete data;
- apply the migrations to the test database with `npx prisma migrate deploy`.

Each test empties the tables before it runs. The tests of the background worker give it a local server, `e2e/fake-aws-server.ts`, in the place of SQS and S3. Jest runs them with Node's `--experimental-vm-modules` flag, because Prisma 7's client loads part of itself as an ES module, so every run prints an `ExperimentalWarning` about VM Modules. That warning is expected.

The end-to-end tests drive a real browser against the production build, so they need Google Chrome on the machine, and the `test-db` service running. `playwright.config.ts` refuses to run in the same two cases as the integration tests, applies the migrations to the test database, starts the app at http://localhost:3100 and stops it at the end. Each test of the tracker signs in as a new user, with a session written straight into the test database, so Cognito is not involved. The reasons are in ADR 0031. The app under test also gets a fake bucket and fake AWS credentials from `e2e/fake-aws.ts`, and the upload tests answer in S3's place, so no file reaches AWS and no AWS account is needed. An exported `AWS_PROFILE` makes no difference: the test server gets it empty (ADR 0040). The tests of the background worker run the built file, `build/import-worker.mjs`, as a process of its own, from an empty folder and with the same local server as in the integration tests.

- After a change in the app or in the worker, use `npm run test:e2e`: without a new build, the tests run against the previous version.
- To watch the browser while a test runs, use `npx playwright test --headed`.
- When a test fails, Playwright keeps a recording of it in `test-results/` and prints its path. Open it with `npx playwright show-trace <path>`.
- `next start` warns that it "does not work" with `output: "standalone"`. The warning is expected, and the tests run.

## Two-account demo

The demo works locally and on the deployed app. Two browser profiles keep two separate sets of cookies, so two accounts can be signed in at once. A private window works as the second profile.

1. In the first profile, open the app, at http://localhost:3000 or at its deployed address, and choose "Sign in or create an account". On the Cognito page, choose "Sign up", register account A with an email address you can read, and enter the code sent to it. The page shows the tracker, with "Signed in as" and account A's email at the top.
2. In the second profile, do the same for account B, with a different email address.
3. Account A creates an application. Account B creates a different one.
4. Refresh both profiles. Each list shows only that account's application.
5. Each account chooses "Edit" on its own application, changes the stage, saves and refreshes. The list shows the new stage. Then each account creates a second application, deletes it and confirms. It disappears from that account's list only.
6. Account A chooses "Edit", changes the job title and saves. The list shows the new title. Then copy the address of account A's edit page into the second profile: account B sees "Application not found".
7. Only locally, because the deployed database cannot be reached from outside AWS: in pgAdmin, the `users` table has two rows, and the `user_id` of each application matches the account that created it.
8. In the first profile, choose "Sign out". The page shows the landing page, and a refresh keeps it signed out. Choosing "Sign in or create an account" again shows the Cognito sign-in page, because signing out also ended the Cognito session.

## Development workflow

- Claude Code writes the changes to the application code and its tests from a GitHub issue that states the goal and how the result will be checked. The author reviews and merges every pull request. The database schema, `infra/`, the workflows and the configuration files are outside that route: the author makes or supervises each change to them (ADR 0035).
- `main` is protected: every change goes through a pull request.
- The CI workflow must pass before merging. It runs the lint, the production build, the type check, the unit tests, and the integration and end-to-end tests against a PostgreSQL database that the workflow starts.
- A merge to `main` releases the app to AWS once the same checks pass for the merged commit and the author approves the release (ADR 0036). See [Releasing a version](#releasing-a-version).
- Each pull request is reviewed automatically by Claude Code once, when it is opened or marked ready for review, through a GitHub Actions workflow, and read by its author. The review is advisory: it never blocks a merge.
- Pull requests are squash merged, and their branches are deleted automatically.

## How it works

- Reading: the home page is a Server Component. It reads the session on the server, inside a `<Suspense>` boundary, and passes it to the tracker. Signed out, it shows the landing page, which describes the app and leads to sign-in. Without a session cookie, this needs no database query. Signed in, it shows the tracker, and the list component reads the signed-in user's applications from PostgreSQL through Prisma, on every request, newest first. The applications of one import have the same creation time, so they are listed in the order of the file, its first row at the top. The list sits inside a `<Suspense>` boundary, so the rest of the page is shown first and the list is streamed in. On a wide screen, the list shows the four stages in columns, as on the landing page, with a filled dot under the current one. On a narrow one, each application names its stage, next to four small dots. When an application has a URL, the list shows the address's host name, as a link that opens in a new tab. The URL is checked again before it becomes a link, so only an http or https address is ever linked, even one written to the database another way. When an application has a date, the list shows it under the company. The notes are only on the add and the edit pages.
- Creating: `/applications/new` has a form, a Client Component that calls a Server Action. The URL, the date of the application and the notes are optional. The action checks the session, validates the input on the server, saves the application with the stage Saved and the signed-in user as its owner, and sends the browser back to the list. When the input is wrong, the action returns one message for each field and the values that were typed, and nothing is saved.
- Editing: `/applications/[id]/edit` shows the same form, filled in with the application's details, and a list to choose its stage. A date or notes left empty are removed. The page reads the application by its id and its owner, so another user's application, a missing one and an id that is not a number all show "Application not found". The Server Action checks the session, the id and the input, then updates the row in one database operation that matches both the id and the owner. When no row matches, the page says that the application could not be found. Another user's application and a missing one give the same answer, so the answer never reveals that a record exists. The reasons are in ADR 0029.
- Screens kept in memory: with Cache Components, Next.js hides the last few screens instead of removing them, with what was typed and the messages on them. `app/ui/reset-when-hidden.tsx` starts a signed-in screen afresh each time it is hidden, so a cancelled edit or an old message does not come back. The list of imports is kept outside that part of the screen, so the browser's Back shows it as it was last read. The edit form is also rebuilt when the application's `updatedAt` changes, so it never shows values from before a save.
- Deleting: each application has a "Delete" button. The browser asks for confirmation first, and nothing is sent if it is cancelled. The Server Action checks the session and the id, then deletes the row in one database operation that matches both the id and the owner. A deleted application cannot be restored. After a delete, a message above the list names the application that was deleted, and the keyboard focus moves to it, so a screen reader reads it. When no row matches, the page gives the same answer as for an edit. The reasons are in ADR 0026.
- Protecting the actions: a Server Action can be called directly, not only from the page, so every action checks the session itself. Without a valid session, they change nothing and say "Your session has ended. Please sign in again." Opening the add page, the edit page or one of the two pages about imports signed out leads to the landing page. `GET /api/imports`, which gives the signed-in user's imports to the page, answers 401 without a valid session.
- Validation: `app/lib/validation.ts` checks a new application and an edited one, with Zod schemas (ADR 0030). Company and job title are required and trimmed, and the URL is optional and must use http or https, checked by `app/lib/http-url.ts`. The date is optional and must be a day that exists, from the year 0001 on, because PostgreSQL has no year 0000 (ADR 0037). It is stored with no time. The notes are optional, with at most 5,000 characters, and an empty field is stored as `NULL` (ADR 0034). For an edit, the stage must also be one of the four. `app/lib/record-id.ts` checks the id of an edit, of a delete and of the page of a refused import: a whole number from 1 to the largest PostgreSQL integer. The database also rejects a blank company or job title, and notes that are blank or too long, with check constraints, and its stage column accepts only the four values.
- CSV files: `app/lib/csv-rows.ts` reads the bytes of a CSV file and returns either its applications, each with its row number, or the reasons for refusing the whole file (ADR 0037). `processImport`, described under "Imports" below, is the function that calls it. The file is UTF-8 text with commas between the columns (RFC 4180). It may begin with a byte order mark, and its lines may end in CRLF or LF. Row 1 is the header: it names `title` and `company`, and may name `url`, `stage`, `applied_on` and `notes`, in any order, each once and written exactly like that. Each row below it is one application, numbered as a spreadsheet shows it, so a notes cell with a line break is one row, and a blank row is skipped but keeps its number. A file is refused for text that is not UTF-8, a NUL character (code 0), semicolons between the columns, a malformed double quote, a wrong header, no rows, or more than 1,000 rows. PostgreSQL cannot store a NUL, and a file saved as UTF-16 is full of them. The problems of the header and of the number of rows are listed together. All the unknown columns share one reason, which names the first 20, cuts a name after its 50th character, and counts the others, so the list has at most nine reasons. Otherwise every row is checked with the forms' rules, through `validateApplicationEdit`: an empty stage becomes Saved, and a date is written as `2026-12-19`. One invalid row refuses the file, and the reasons list every invalid row, each with its wrong columns. A row is also invalid when its number of cells differs from the header's.
- Uploading: the form on `/imports` sends a CSV file from the browser straight to S3, so the file never passes through the app (ADR 0040). No link leads to the page yet. The page first checks that a file is chosen and that it has at most 1,048,576 bytes, and otherwise sends nothing. Then a Server Action, `beginUpload`, checks the session and calls `startImport` in `app/lib/imports.ts`. That function makes the file's key, the user's id, a slash and a random UUID, signs a presigned POST for it, and only then records the import, so a failed signing leaves no import. The signed policy allows from 0 to 1,048,576 bytes, for that key only, for 5 minutes, so S3 refuses a larger file sent another way. The page sends the signed fields and then the file, as a form, to the bucket's address. When S3 answers 204, it says that the file was received and that the list below the form shows its import. Otherwise it says that the file could not be sent, and the import stays in progress until its deadline: a new attempt creates another one. Without `IMPORTS_BUCKET`, the page and the action say "Importing from a CSV file is not available here.", and nothing is created. The bucket's CORS rule lets only the app's address read S3's answer.
- Imports: the `imports` table records each CSV import, with its owner and the key of its file in S3 (ADR 0038). The upload writes each import, which is `InProgress` when it is created. `processImport`, in `app/lib/process-import.ts`, ends it (ADR 0041). It takes the file's key and its bytes, and reads them with `readCsvRows`. When every row is valid and the import is less than 15 minutes old, one transaction saves each row as an application and makes the import `Finished`, with the number of applications it saved. Otherwise the import becomes `Refused`, with either the problems of the file or its invalid rows, as `readCsvRows` returns them. When S3 no longer has the file, the import is refused with "The file is no longer available. Upload it again." A valid file that arrives after the 15 minutes, the import's deadline, is refused with "The import did not finish within 15 minutes, so no application was saved. Upload the file again." (ADR 0044). When the save fails, nothing is saved and the import stays in progress, so the file can be processed again. A key that no import has makes the function fail. The background worker calls the function, as described below. A check constraint, `import_state_check`, ties each state to the columns it fills, and the file key is unique, so two imports never share a file.
- Following the imports: below the form, `/imports` lists the user's 20 most recent imports, newest first, each named by the date and time of its upload in London (ADR 0044). `app/lib/listed-import.ts` works out the state that the page shows: "In progress", "Finished" with the number of applications, "Refused" with a link to the reasons, or "Not finished" for an import still in progress 16 minutes after its upload, 1 minute after the deadline. "Not finished" is never stored. `app/ui/import-readings.tsx` keeps the list up to date with no reload: it reads the list again from `GET /api/imports` as soon as an upload creates an import, and then every 5 seconds while the list shows an import in progress. A reading that fails, or that has no answer after 5 seconds, leaves the page as it is, and the next one tries again. A visually hidden paragraph announces each change of state to a screen reader. `/imports/[id]` lists the reasons of a refused import: the problems of its file, or each invalid row with its columns. An import that is not refused, a missing one, another user's and an id that is not a number all show "Import not found".
- The background worker: a process of its own, outside Next.js, processes the uploaded files (ADR 0042). On AWS it is a second ECS service, with the app's image and one task that runs all the time. `app/worker/main.ts` starts it, and `runImportWorker`, in `app/lib/import-worker.ts`, is its loop. S3 sends a message to the import queue for each new file. The worker asks the queue for one message at a time, waiting up to 20 seconds for it, and `app/lib/import-message.ts` reads the bucket and the key of the file from it. The worker reads the file from S3, gives it to `processImport`, and only then deletes the message. When anything fails before that, it logs the error and leaves the message in the queue, which hands it over again after 1 minute, and moves it to the dead-letter queue after 5 deliveries (ADR 0039). A message sent back from there after the import's deadline no longer saves its file. At the start, the worker asks the queue for nothing until the database has answered, because every message handed over counts as a delivery. While it cannot start, it stays running and tries again every 5 seconds. Once it has started, it writes a sign of life at each turn of the loop and after each file: the file `import-worker-heartbeat`, in the system's temporary folder. The container's health check fails when that file is missing or older than 2 minutes, and after 3 failures in a row ECS replaces the worker. On `SIGTERM`, which ECS sends before it stops a task, the worker finishes the message it has, asks for no other and exits.
- Rows saved twice: an application saved from a file carries its import and its row number, and a unique constraint on the pair refuses the same row of the same import a second time, so processing an import again creates no duplicate, whatever code writes the row. `processImport` changes only an import that is in progress. Given the file of a finished or a refused import again, it changes nothing: an application that the user edited keeps the edit, and one that the user deleted does not come back. An application typed in a form leaves both empty, and PostgreSQL treats empty values as distinct, so those never clash. A check constraint refuses an application with one of the two and not the other. A composite foreign key, from the import and the owner of the application to the id and the owner of the import, refuses a row whose owner is not its import's owner, and refuses to delete an import that still has applications.
- Sign-in: `/auth/sign-in` sends the browser to Cognito managed login, with a new `state` value and a new PKCE verifier kept in a short-lived `HttpOnly` cookie. `/auth/callback` checks the `state`, exchanges the code for tokens on the server, and checks the ID token. It then creates or updates the local user, found by the Cognito `sub` claim, and starts a session. When any step fails, it shows "Sign-in failed. Please try again." and starts no session.
- Sessions: the session cookie holds a random identifier of 32 bytes. The database stores only its SHA-256 hash, so a copy of the `sessions` table cannot be used to sign in. The cookie is `HttpOnly` and `SameSite=Lax`, and `Secure` in production. A session lasts seven days from sign-in, checked on the server. An expired session is deleted when it is next read.
- Sign-out: the "Sign out" button calls a Server Action. It deletes the session row and the cookie, then sends the browser to Cognito's logout endpoint, which ends the Cognito session and returns to the landing page.
- Ownership: every application has a required owner, a row in the `users` table. An application saved from a file takes its owner from its import. `processImport` receives no user's id, because the worker that calls it has no session: it knows only the file's key, which belongs to one import. The applications are created through that import, which gives them its owner (ADR 0041). Deleting a user deletes their sessions, applications and imports.
- Failures: when the database fails during a write, the page shows a plain message and keeps what was typed. The technical details go to the server log.
- Logs: errors are written as one JSON line each, by `app/lib/logger.ts`. `instrumentation.ts` logs the server errors that the code does not handle. The worker also writes one line for each file it has processed, with its key and its outcome.

## Project structure

| Folder or file          | Purpose                                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| `app/`                  | The routes: pages and layouts, plus the folders below                                                           |
| `app/page.tsx`          | The home page, `/`: the landing page when signed out, the tracker when signed in                                |
| `app/applications/`     | The pages that add an application, `/applications/new`, and edit one, `/applications/[id]/edit`                 |
| `app/imports/`          | The page that uploads a CSV file and lists the imports, `/imports`, and the one with the reasons of a refused import, `/imports/[id]` |
| `app/api/imports/`      | The signed-in user's imports, `GET /api/imports`, which `/imports` reads to keep its list up to date            |
| `app/lib/`              | Code that is not a component: the Prisma client, data access, sessions, sign-in helpers, validation, the upload's signature, the worker's loop and the logger |
| `app/worker/`           | The entry file of the background worker, a process of its own. No address leads to it                          |
| `app/ui/`               | React components, including the header and the footer that the pages share                                     |
| `app/ui/landing/`       | The components of the landing page                                                                              |
| `public/linkedin/`      | LinkedIn's logo for the footer, in black and in white, as downloaded from LinkedIn's brand site                 |
| `app/auth/`             | The sign-in route and its callback                                                                              |
| `app/health/`           | The health check, `GET /health`: answers 200 while the server runs, without querying the database               |
| `app/generated/prisma/` | The Prisma client, generated by `npm ci`. Not committed                                                         |
| `prisma/`               | The database schema and the migrations                                                                          |
| `infra/`                | A separate AWS CDK app, with its own dependencies: everything the app uses on AWS                               |
| `instrumentation.ts`    | Logs the server errors that the code does not handle                                                            |
| `e2e/`                  | The end-to-end tests, the test session they sign in with, their queries to the test database, the fake AWS values of the app under test, and the local server that answers in the place of SQS and S3, which the integration tests use too |
| `playwright.config.ts`  | The configuration of the end-to-end tests                                                                       |
| `jest.integration.*.ts` | The configuration of the integration tests                                                                      |
| `Dockerfile`            | The production images: the `runner` target runs the app and holds the worker, the `migrate` target runs `prisma migrate deploy` |
| `.dockerignore`         | Keeps `.env` files, `node_modules`, build output, `infra/` and `docs/` out of the image                         |
| `docs/`                 | Project documents                                                                                               |
| `.github/workflows/`    | The CI workflow, which also releases `main` to AWS, and the automatic review                                    |

## Documentation

- `docs/PROCESS.md`: design notes, manual test results and technical decisions
- `docs/TESTING.md`: the test plan
- `docs/adr/`: the decision records
