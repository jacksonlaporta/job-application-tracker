#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { AuthStack } from "../lib/auth-stack";
import { CertificateStack } from "../lib/certificate-stack";
import { DataStack } from "../lib/data-stack";
import { ImagesStack } from "../lib/images-stack";

const appDomain = process.env.APP_DOMAIN;

if (!appDomain) {
  throw new Error(
    "APP_DOMAIN is not set. Copy infra/.env.example to infra/.env, and set it to the address of the deployed app, without https://.",
  );
}

const app = new cdk.App();

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION,
};

new AuthStack(app, "JobTrackerAuth", {
  env,
  domainPrefix: "job-tracker-app",
  appUrl: "http://localhost:3000",
});

new CertificateStack(app, "JobTrackerCertificate", { env, appDomain });

new ImagesStack(app, "JobTrackerImages", { env });

new DataStack(app, "JobTrackerData", { env });
