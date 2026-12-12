import type { Config } from "jest";
import nextJest from "next/jest.js";

const createJestConfig = nextJest({
  dir: "./",
});

const config: Config = {
  collectCoverage: true,
  coverageDirectory: "coverage",
  coverageProvider: "v8",
  watchman: false,
  testPathIgnorePatterns: ["<rootDir>/infra/", "<rootDir>/e2e/", "\\.integration\\.test\\.ts$"],
};

export default createJestConfig(config);
