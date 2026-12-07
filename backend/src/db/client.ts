import type { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

export const createDb = (client: Client) => drizzle({ client });

export type Db = ReturnType<typeof createDb>;
