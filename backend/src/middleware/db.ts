import { createMiddleware } from "hono/factory";
import { Client } from "pg";
import { createDb } from "../db/client.js";
import type { AppEnv } from "../types.js";

export const dbMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const client = new Client({
    connectionString: c.env.HYPERDRIVE.connectionString,
  });

  try {
    await client.connect();

    c.set("db", createDb(client));

    await next();
  } finally {
    await client.end();
  }
});
