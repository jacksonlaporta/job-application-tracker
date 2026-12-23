import { defineConfig } from "@playwright/test";
import { config } from "dotenv";
import { FAKE_AWS_ENVIRONMENT } from "./e2e/fake-aws";

config({ quiet: true });

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  throw new Error(
    "Set TEST_DATABASE_URL to run the end-to-end tests. See .env.example.",
  );
}

if (testDatabaseUrl === process.env.DATABASE_URL) {
  throw new Error(
    "TEST_DATABASE_URL must point to a different database from DATABASE_URL: the end-to-end tests write data.",
  );
}

const port = 3100;
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    baseURL,
    channel: "chrome",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npx prisma migrate deploy && npm run start -- --port ${port}`,
    url: `${baseURL}/health`,
    env: { DATABASE_URL: testDatabaseUrl, APP_URL: baseURL, ...FAKE_AWS_ENVIRONMENT },
  },
});
