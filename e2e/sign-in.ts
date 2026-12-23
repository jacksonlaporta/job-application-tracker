import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { BrowserContext } from "@playwright/test";
import { Client } from "pg";

const SESSION_COOKIE = "job_app_tracker_session";

export async function signInAsNewUser(context: BrowserContext) {
  const name = `e2e-${randomUUID()}`;
  const identifier = randomBytes(32).toString("base64url");
  const identifierHash = createHash("sha256").update(identifier).digest("hex");
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  let userId: number;

  await client.connect();

  try {
    const users = await client.query<{ id: number }>(
      "INSERT INTO users (cognito_sub, email) VALUES ($1, $2) RETURNING id",
      [name, `${name}@example.com`],
    );
    userId = users.rows[0].id;
    await client.query(
      "INSERT INTO sessions (identifier_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
      [identifierHash, userId],
    );
  } finally {
    await client.end();
  }

  await context.addCookies([
    {
      name: SESSION_COOKIE,
      value: identifier,
      domain: "localhost",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);

  return userId;
}
