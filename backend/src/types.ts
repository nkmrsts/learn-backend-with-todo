import type { Db } from "./db/client.js";

export type AppEnv = {
  Bindings: Env;
  Variables: {
    db: Db;
  };
};
