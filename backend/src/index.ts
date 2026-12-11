import { swaggerUI } from "@hono/swagger-ui";
import { OpenAPIHono } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import todos from "./routes/todos.js";
import tags from "./routes/tags.js";
import { dbMiddleware } from "./middleware/db.js";
import type { AppEnv } from "./types.js";

const app = new OpenAPIHono<AppEnv>();

const apiCors = cors({
  origin: "http://localhost:5173",
  allowMethods: ["GET", "POST", "PATCH", "DELETE"],
  allowHeaders: ["Content-Type"],
});

app.use("/todos/*", apiCors);
app.use("/tags/*", apiCors);

app.use("/todos", dbMiddleware);
app.use("/todos/*", dbMiddleware);
app.use("/tags", dbMiddleware);
app.use("/tags/*", dbMiddleware);

app.route("/todos", todos);
app.route("/tags", tags);

app.notFound((c) => {
  return c.json({ message: "Not Found", ok: false }, 404);
});

app.onError((err, c) => {
  console.error(err);

  return c.json({ message: "Internal Server Error", ok: false }, 500);
});

// The OpenAPI documentation will be available at /doc
app.doc("/doc", {
  openapi: "3.0.0",
  info: {
    version: "1.0.0",
    title: "My API",
  },
});

// Use the middleware to serve Swagger UI at /swagger
app.get("/swagger", swaggerUI({ url: "/doc" }));

export default app;
