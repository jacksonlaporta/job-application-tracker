#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { AuthStack } from "../lib/auth-stack";
import { CertificateStack } from "../lib/certificate-stack";
import { DataStack } from "../lib/data-stack";
import { GitHubAccessStack } from "../lib/github-access-stack";
import { ImagesStack } from "../lib/images-stack";
import { ImportsStack } from "../lib/imports-stack";
import { MigrationStack } from "../lib/migration-stack";
import { ServiceStack } from "../lib/service-stack";

const appDomain = process.env.APP_DOMAIN;

if (!appDomain) {
  throw new Error(
    "APP_DOMAIN is not set. Copy infra/.env.example to infra/.env, and set it to the address of the deployed app, without https://.",
  );
}

const appUrl = `https://${appDomain}`;
const app = new cdk.App();
const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION,
};
const auth = new AuthStack(app, "JobTrackerAuth", {
  env,
  domainPrefix: "job-tracker-app",
  appUrls: ["http://localhost:3000", appUrl],
});
const { certificate } = new CertificateStack(app, "JobTrackerCertificate", {
  env,
  appDomain,
});
const images = new ImagesStack(app, "JobTrackerImages", { env });

new GitHubAccessStack(app, "JobTrackerGitHubAccess", {
  env,
  gitHubEnvironment: "demo",
  gitHubRepository: "jacksonlaporta/job-application-tracker",
  gitHubOwnerId: 8368853,
  gitHubRepositoryId: 1455812727,
  imageRepositories: [images.appRepository, images.migrateRepository],
});

const imports = new ImportsStack(app, "JobTrackerImports", { env, appUrl });

const { vpc, database } = new DataStack(app, "JobTrackerData", { env });
const { cluster } = new MigrationStack(app, "JobTrackerMigration", {
  env,
  vpc,
  database,
  repository: images.migrateRepository,
});

new ServiceStack(app, "JobTrackerService", {
  env,
  appUrl,
  vpc,
  cluster,
  database,
  repository: images.appRepository,
  certificate,
  cognitoIssuer: auth.issuer,
  cognitoDomain: auth.managedLoginUrl,
  cognitoClientId: auth.clientId,
  importsBucket: imports.bucket,
  importsQueue: imports.queue,
});
