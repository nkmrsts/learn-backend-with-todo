import { z, createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { validator } from "hono/validator";
import { and, eq, exists, sql, asc, desc, isNull, isNotNull, ilike } from "drizzle-orm";
import { todos, todoTags, tags } from "../db/schema.js";
import {
  TodoSchema,
  TodosSchema,
  CreateTodoSchema,
  UpdateTodoSchema,
} from "../schemas/todo.js";
import { IdParamSchema, GetTodosQuerySchema } from "../schemas/common.js";
import { ErrorResponse } from "../schemas/error.js";
import type { AppEnv } from "../types.js";

const app = new OpenAPIHono<AppEnv>();

type TodoResponse = z.infer<typeof TodoSchema>;

const getTodosRoute = createRoute({
  method: "get",
  path: "/",
  request: {
    query: GetTodosQuerySchema,
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: TodosSchema,
        },
      },
      description: "Get todos",
    },
  },
});

app.openapi(getTodosRoute, async (c) => {
  const db = c.get("db");
  const query = c.req.valid("query");
  const sort = query.sort ?? (query.is_done === true ? "completed_at" : "created_at");
  const order = query.order ?? (sort === "due_date" ? "asc" : "desc");
  let orderCondition = order === "asc" ? asc(todos[sort]) : desc(todos[sort]);

  if (sort === "due_date") {
    orderCondition = sql`${orderCondition} nulls last`;
  }

  const conditions = [];

  if (query.q) {
    const keyword = query.q.replace(/[\\%_]/g, "\\$&");
    conditions.push(ilike(todos.title, `%${keyword}%`));
  }

  if (query.is_done !== undefined) {
    conditions.push(
      query.is_done ? isNotNull(todos.completed_at) : isNull(todos.completed_at),
    );
  }

  if (query.tag_id !== undefined) {
    const tagSubquery = db
      .select({ id: sql`1` })
      .from(todoTags)
      .where(
        and(eq(todoTags.todo_id, todos.id), eq(todoTags.tag_id, query.tag_id)),
      );

    conditions.push(exists(tagSubquery));
  }

  const rows = await db
    .select({
      todo: todos,
      tag: {
        id: tags.id,
        name: tags.name,
        color: tags.color,
      },
    })
    .from(todos)
    .leftJoin(todoTags, eq(todos.id, todoTags.todo_id))
    .leftJoin(tags, eq(todoTags.tag_id, tags.id))
    .where(and(...conditions))
    .orderBy(orderCondition);

  const todoMap = new Map<number, TodoResponse>();

  for (const row of rows) {
    if (!todoMap.has(row.todo.id)) {
      // created_at, updated_atはDateなので明示的にResponseの型(string)へ変換する
      todoMap.set(row.todo.id, {
        ...row.todo,
        is_done: row.todo.completed_at !== null,
        completed_at: row.todo.completed_at?.toISOString() ?? null,
        created_at: row.todo.created_at.toISOString(),
        updated_at: row.todo.updated_at.toISOString(),
        tags: [],
      });
    }

    if (row.tag) {
      todoMap.get(row.todo.id)?.tags.push(row.tag);
    }
  }

  const result = Array.from(todoMap.values());

  return c.json(result, 200);
});

const getTodoRoute = createRoute({
  method: "get",
  path: "/{id}",
  request: {
    params: IdParamSchema,
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: TodoSchema,
        },
      },
      description: "Get todo",
    },
    404: {
      content: {
        "application/json": {
          schema: ErrorResponse,
        },
      },
      description: "Todo not found",
    },
  },
});

app.openapi(getTodoRoute, async (c) => {
  const db = c.get("db");
  const id = Number(c.req.valid("param").id);
  const rows = await db
    .select({
      todo: todos,
      tag: {
        id: tags.id,
        name: tags.name,
        color: tags.color,
      },
    })
    .from(todos)
    .leftJoin(todoTags, eq(todos.id, todoTags.todo_id))
    .leftJoin(tags, eq(todoTags.tag_id, tags.id))
    .where(eq(todos.id, id));

  if (rows.length === 0 || !rows[0]) {
    return c.json(
      {
        message: "Todo not found",
      },
      404,
    );
  }

  const result = {
    ...rows[0].todo,
    is_done: rows[0].todo.completed_at !== null,
    completed_at: rows[0].todo.completed_at?.toISOString() ?? null,
    created_at: rows[0].todo.created_at.toISOString(),
    updated_at: rows[0].todo.updated_at.toISOString(),
    tags: rows.flatMap((row) => (row.tag !== null ? [row.tag] : [])),
  };

  return c.json(result, 200);
});

const postTodoRoute = createRoute({
  method: "post",
  path: "/",
  request: {
    body: {
      content: {
        "application/json": {
          schema: CreateTodoSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      content: {
        "application/json": {
          schema: TodoSchema,
        },
      },
      description: "Create todo",
    },
  },
});

app.openapi(postTodoRoute, async (c) => {
  const db = c.get("db");
  const body = c.req.valid("json");

  const result = await db.transaction(async (tx) => {
    const [todo] = await tx
      .insert(todos)
      .values({
        user_id: body.user_id,
        title: body.title,
        due_date: body.due_date,
      })
      .returning();

    if (!todo) {
      throw new Error("Failed to create todo");
    }

    if (body.tag_ids && body.tag_ids.length > 0) {
      await tx.insert(todoTags).values(
        body.tag_ids.map((tag_id) => ({
          todo_id: todo.id,
          tag_id,
        })),
      );
    }

    const todoTagList = await tx
      .select({
        id: tags.id,
        name: tags.name,
        color: tags.color,
      })
      .from(todoTags)
      .innerJoin(tags, eq(todoTags.tag_id, tags.id))
      .where(eq(todoTags.todo_id, todo.id));

    return {
      ...todo,
      is_done: todo.completed_at !== null,
      completed_at: todo.completed_at?.toISOString() ?? null,
      created_at: todo.created_at.toISOString(),
      updated_at: todo.updated_at.toISOString(),
      tags: todoTagList,
    };
  });
  return c.json(result, 201);
});

const patchTodoRoute = createRoute({
  method: "patch",
  path: "/{id}",
  request: {
    params: IdParamSchema,
    body: {
      content: {
        "application/json": {
          schema: UpdateTodoSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: TodoSchema,
        },
      },
      description: "Update todo",
    },
    404: {
      content: {
        "application/json": {
          schema: ErrorResponse,
        },
      },
      description: "Todo not found",
    },
  },
});

app.openapi(patchTodoRoute, async (c) => {
  const db = c.get("db");
  const id = Number(c.req.valid("param").id);
  const body = c.req.valid("json");

  const { tag_ids, is_done, ...todoValues } = body;
  const values = {
    ...todoValues,
    ...(is_done !== undefined
      ? {
          completed_at: is_done
            ? sql`coalesce(${todos.completed_at}, CURRENT_TIMESTAMP)`
            : null,
        }
      : {}),
  };

  const result = await db.transaction(async (tx) => {
    const [todo] =
      Object.keys(values).length > 0
        ? await tx
            .update(todos)
            .set(values)
            .where(eq(todos.id, id))
            .returning()
        : await tx.select().from(todos).where(eq(todos.id, id));

    if (!todo) {
      return null;
    }

    if (tag_ids !== undefined) {
      await tx.delete(todoTags).where(eq(todoTags.todo_id, id));

      if (tag_ids.length > 0) {
        await tx.insert(todoTags).values(
          tag_ids.map((tag_id) => ({
            todo_id: id,
            tag_id,
          })),
        );
      }
    }

    const todoTagList = await tx
      .select({
        id: tags.id,
        name: tags.name,
        color: tags.color,
      })
      .from(todoTags)
      .innerJoin(tags, eq(todoTags.tag_id, tags.id))
      .where(eq(todoTags.todo_id, id));

    return {
      ...todo,
      is_done: todo.completed_at !== null,
      completed_at: todo.completed_at?.toISOString() ?? null,
      created_at: todo.created_at.toISOString(),
      updated_at: todo.updated_at.toISOString(),
      tags: todoTagList,
    };
  });

  if (result === null) {
    return c.json(
      {
        message: "Todo not found",
      },
      404,
    );
  }

  return c.json(result, 200);
});

const deleteTodoRoute = createRoute({
  method: "delete",
  path: "/{id}",
  request: {
    params: IdParamSchema,
  },
  responses: {
    204: {
      description: "Delete todo",
    },
    404: {
      content: {
        "application/json": {
          schema: ErrorResponse,
        },
      },
      description: "Todo not found",
    },
  },
});

app.openapi(deleteTodoRoute, async (c) => {
  const db = c.get("db");
  const id = Number(c.req.valid("param").id);
  const [deletedTodo] = await db
    .delete(todos)
    .where(eq(todos.id, id))
    .returning();

  if (!deletedTodo) {
    return c.json(
      {
        message: "Todo not found",
      },
      404,
    );
  }
  return c.body(null, 204);
});

export default app;
