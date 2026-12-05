import { databaseUrl } from "./database-url";

const PASSWORD = "p@ss/w:rd";

const SEPARATE_VARIABLES = {
  DATABASE_HOST: "db.internal",
  DATABASE_PORT: "5432",
  DATABASE_USER: "tracker",
  DATABASE_PASSWORD: PASSWORD,
  DATABASE_NAME: "tracker",
};

function useEnvironment(variables: Record<string, string>) {
  jest.replaceProperty(process, "env", { ...variables, NODE_ENV: "test" });
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("databaseUrl", () => {
  it("returns DATABASE_URL unchanged when it is set", () => {
    useEnvironment({
      ...SEPARATE_VARIABLES,
      DATABASE_URL: "postgresql://local:secret@localhost:5433/tracker",
    });

    expect(databaseUrl()).toBe(
      "postgresql://local:secret@localhost:5433/tracker",
    );
  });

  it("returns undefined when no database variable is set", () => {
    useEnvironment({});

    expect(databaseUrl()).toBeUndefined();
  });

  it("treats an empty DATABASE_URL as not set", () => {
    useEnvironment({ DATABASE_URL: "" });

    expect(databaseUrl()).toBeUndefined();
  });

  it("builds the URL from the separate variables, with the password encoded and TLS required", () => {
    useEnvironment(SEPARATE_VARIABLES);

    expect(databaseUrl()).toBe(
      "postgresql://tracker:p%40ss%2Fw%3Ard@db.internal:5432/tracker?uselibpqcompat=true&sslmode=require",
    );
  });

  it("throws an error that names only the missing variables", () => {
    useEnvironment({
      DATABASE_HOST: "db.internal",
      DATABASE_USER: "tracker",
      DATABASE_PASSWORD: PASSWORD,
    });

    expect(() => databaseUrl()).toThrow(
      new Error(
        "The database settings are incomplete. Missing: DATABASE_PORT, DATABASE_NAME.",
      ),
    );
  });
});
