import type { Config } from "jest";
import nextJest from "next/jest.js";

const createJestConfig = nextJest({
  dir: "./",
});

const config: Config = {
  displayName: "integration",
  testEnvironment: "node",
  testMatch: ["<rootDir>/app/**/*.integration.test.ts"],
  globalSetup: "<rootDir>/jest.integration.global-setup.ts",
  setupFiles: ["<rootDir>/jest.integration.setup.ts"],
  maxWorkers: 1,
  watchman: false,
};

export default createJestConfig(config);
