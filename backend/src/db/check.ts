import "dotenv/config";
import { Client } from "pg";
import { createDb } from "./client.js";
import { todos } from "./schema.js";

const client = new Client({
  connectionString: process.env.DATABASE_URL!,
});

try {
  await client.connect();

  const db = createDb(client);
  const result = await db.select().from(todos);

  console.log(result);
} finally {
  await client.end();
}
