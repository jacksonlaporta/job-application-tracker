import { Client, type QueryResultRow } from "pg";

export async function query<Row extends QueryResultRow>(text: string, values: unknown[]) {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });

  await client.connect();

  try {
    return (await client.query<Row>(text, values)).rows;
  } finally {
    await client.end();
  }
}
