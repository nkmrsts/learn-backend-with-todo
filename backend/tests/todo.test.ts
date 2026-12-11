import { beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { PgDialect } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { todoTags } from "../src/db/schema.js";
import type { AppEnv } from "../src/types.js";
import type { Db } from "../src/db/client.js";
import todos from "../src/routes/todos.js";

const mockDb = vi.hoisted(() => ({
  select: vi.fn(),
  transaction: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}));

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  c.set("db", mockDb as unknown as Db);
  await next();
});

app.route("/", todos);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("Todo 正常系", () => {
  const todo = {
    id: 1,
    user_id: 1,
    title: "テストTODO",
    completed_at: null,
    due_date: "2026-09-30",
    created_at: new Date("2026-09-21T00:00:00.000Z"),
    updated_at: new Date("2026-09-21T00:00:00.000Z"),
  };

  const tag = {
    id: 1,
    name: "勉強",
    color: "gray",
  };

  const expectedTodo = {
    ...todo,
    is_done: false,
    created_at: "2026-09-21T00:00:00.000Z",
    updated_at: "2026-09-21T00:00:00.000Z",
    tags: [tag],
  };

  it.each([null, new Date("2026-09-22T00:00:00.000Z")])(
    "GET /todos でcompleted_atが%sのTodo一覧を取得できる",
    async (completedAt) => {
      mockDb.select.mockReturnValue({
        from: vi.fn().mockReturnValue({
          leftJoin: vi.fn().mockReturnValue({
            leftJoin: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                orderBy: vi.fn().mockResolvedValue([
                  {
                    todo: { ...todo, completed_at: completedAt },
                    tag,
                  },
                ]),
              }),
            }),
          }),
        }),
      });

      const res = await app.request("/");

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([
        {
          ...expectedTodo,
          is_done: completedAt !== null,
          completed_at: completedAt?.toISOString() ?? null,
        },
      ]);
    },
  );

  it.each([null, new Date("2026-09-22T00:00:00.000Z")])(
    "GET /todos/:id でcompleted_atが%sのTodoを取得できる",
    async (completedAt) => {
      mockDb.select.mockReturnValue({
        from: vi.fn().mockReturnValue({
          leftJoin: vi.fn().mockReturnValue({
            leftJoin: vi.fn().mockReturnValue({
              where: vi.fn().mockResolvedValue([
                {
                  todo: { ...todo, completed_at: completedAt },
                  tag,
                },
              ]),
            }),
          }),
        }),
      });

      const res = await app.request("/1");

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        ...expectedTodo,
        is_done: completedAt !== null,
        completed_at: completedAt?.toISOString() ?? null,
      });
    },
  );

  it("POST /todos でTodoを作成できる", async () => {
    const tx = {
      insert: vi
        .fn()
        .mockReturnValueOnce({
          values: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([todo]),
          }),
        })
        .mockReturnValueOnce({
          values: vi.fn().mockResolvedValue(undefined),
        }),
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          innerJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue([tag]),
          }),
        }),
      }),
    };

    mockDb.transaction.mockImplementation(
      async (callback: (transaction: typeof tx) => Promise<unknown>) =>
        callback(tx),
    );

    const res = await app.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: 1,
        title: "テストTODO",
        due_date: "2026-09-30",
        tag_ids: [1],
      }),
    });

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(expectedTodo);
  });

  it.each([null, new Date("2026-09-22T00:00:00.000Z")])(
    "PATCH /todos/:id でcompleted_atが%sのTodoを更新できる",
    async (completedAt) => {
      const updatedTodo = {
        ...todo,
        title: "更新後のTODO",
        completed_at: completedAt,
      };

      const tx = {
        update: vi.fn().mockReturnValue({
          set: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              returning: vi.fn().mockResolvedValue([updatedTodo]),
            }),
          }),
        }),
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            innerJoin: vi.fn().mockReturnValue({
              where: vi.fn().mockResolvedValue([tag]),
            }),
          }),
        }),
      };

      mockDb.transaction.mockImplementation(
        async (callback: (transaction: typeof tx) => Promise<unknown>) =>
          callback(tx),
      );

      const res = await app.request("/1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: "更新後のTODO",
        }),
      });

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        ...expectedTodo,
        title: "更新後のTODO",
        is_done: completedAt !== null,
        completed_at: completedAt?.toISOString() ?? null,
      });
    },
  );

  it("DELETE /todos/:id でTodoを削除できる", async () => {
    mockDb.delete.mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([todo]),
      }),
    });

    const res = await app.request("/1", {
      method: "DELETE",
    });

    expect(res.status).toBe(204);
  });
});

describe("完了状態の更新", () => {
  it.each([true, false])(
    "is_doneが%sの場合にcompleted_atを更新する",
    async (isDone) => {
      const completedAt = isDone ? new Date("2026-09-22T00:00:00.000Z") : null;
      const set = vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{
            id: 1,
            user_id: 1,
            title: "テストTODO",
            completed_at: completedAt,
            due_date: null,
            created_at: new Date("2026-09-21T00:00:00.000Z"),
            updated_at: new Date("2026-09-22T00:00:00.000Z"),
          }]),
        }),
      });
      const tx = {
        update: vi.fn().mockReturnValue({ set }),
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            innerJoin: vi.fn().mockReturnValue({
              where: vi.fn().mockResolvedValue([]),
            }),
          }),
        }),
      };
      mockDb.transaction.mockImplementation(
        async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx),
      );

      const res = await app.request("/1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_done: isDone }),
      });

      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        is_done: isDone,
        completed_at: completedAt?.toISOString() ?? null,
      });
      const values = set.mock.calls[0]![0];
      expect(Object.keys(values)).toEqual(["completed_at"]);
      if (isDone) {
        expect(new PgDialect().sqlToQuery(values.completed_at).sql).toBe(
          'coalesce("todos"."completed_at", CURRENT_TIMESTAMP)',
        );
      } else {
        expect(values.completed_at).toBeNull();
      }
    },
  );
});

describe("Todo 404", () => {
  it("GET /todos/:id でTodoが存在しない場合は404になる", async () => {
    const where = vi.fn().mockResolvedValue([]);
    const secondLeftJoin = vi.fn().mockReturnValue({ where });
    const firstLeftJoin = vi.fn().mockReturnValue({
      leftJoin: secondLeftJoin,
    });
    const from = vi.fn().mockReturnValue({
      leftJoin: firstLeftJoin,
    });

    mockDb.select.mockReturnValue({ from });

    const res = await app.request("/999");

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      message: "Todo not found",
    });
  });

  it("PATCH /todos/:id でTodoが存在しない場合は404になる", async () => {
    const tx = {
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
    };

    mockDb.transaction.mockImplementation(
      async (callback: (transaction: typeof tx) => Promise<unknown>) =>
        callback(tx),
    );

    const res = await app.request("/999", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "更新後のタイトル",
      }),
    });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      message: "Todo not found",
    });
  });

  it("DELETE /todos/:id でTodoが存在しない場合は404になる", async () => {
    mockDb.delete.mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([]),
      }),
    });

    const res = await app.request("/999", {
      method: "DELETE",
    });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      message: "Todo not found",
    });
  });
});

describe("POST /todos", () => {
  /* 異常系 */
  it("titleが空白スペースのみの場合はValidation Errorになる", async () => {
    const res = await app.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: 1,
        title: " ",
      }),
    });

    expect(res.status).toBe(400);
  });

  it("user_idが小数の場合はValidation Errorになる", async () => {
    const res = await app.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: 1.5,
        title: "テストケース",
      }),
    });

    expect(res.status).toBe(400);
  });

  it("user_idが0の場合はValidation Errorになる", async () => {
    const res = await app.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: 0,
        title: "テストケース",
      }),
    });

    expect(res.status).toBe(400);
  });

  it("due_dateがYYYY-MM-DD形式でない場合はValidation Errorになる", async () => {
    const res = await app.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: 1,
        title: "テストケース",
        due_date: "abc",
      }),
    });

    expect(res.status).toBe(400);
  });

  it("tag_idsに重複がある場合はValidation Errorになる", async () => {
    const res = await app.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: 1,
        title: "テストケース",
        tag_ids: [1, 1],
      }),
    });

    expect(res.status).toBe(400);
  });

  it("tag_idsに小数が含まれる場合はValidation Errorになる", async () => {
    const res = await app.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: 1,
        title: "テストケース",
        tag_ids: [1.5],
      }),
    });

    expect(res.status).toBe(400);
  });

  it("tag_idsに0が含まれる場合はValidation Errorになる", async () => {
    const res = await app.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: 1,
        title: "テストケース",
        tag_ids: [0],
      }),
    });

    expect(res.status).toBe(400);
  });
});

describe("PATCH /todos", () => {
  /* UpdateTodoSchema, IdParamSchema を確認 */
  describe("PATCH /todos/:id", () => {
    it("更新項目がない場合はValidation Errorになる", async () => {
      const res = await app.request("/1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });

      expect(res.status).toBe(400);
    });

    it("titleが空白スペースのみの場合はValidation Errorになる", async () => {
      const res = await app.request("/1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: " ",
        }),
      });

      expect(res.status).toBe(400);
    });

    it("due_dateがYYYY-MM-DD形式でない場合はValidation Errorになる", async () => {
      const res = await app.request("/1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          due_date: "abc",
        }),
      });

      expect(res.status).toBe(400);
    });

    it("tag_idsに重複がある場合はValidation Errorになる", async () => {
      const res = await app.request("/1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          tag_ids: [1, 1],
        }),
      });

      expect(res.status).toBe(400);
    });
  });
});

describe("GET /todos", () => {
  it.each([
    ["", undefined],
    ["?q=", undefined],
    [`?${new URLSearchParams({ q: "買い物" })}`, "%買い物%"],
    [`?${new URLSearchParams({ q: "TODO" })}`, "%TODO%"],
    [`?${new URLSearchParams({ q: " 買い物 " })}`, "% 買い物 %"],
    [`?${new URLSearchParams({ q: " " })}`, "% %"],
    [`?${new URLSearchParams({ q: "100%_\\" })}`, "%100\\%\\_\\\\%"],
    [`?${new URLSearchParams({ q: "it's" })}`, "%it's%"],
  ])("%sでタイトルの検索条件を設定する", async (query, expectedPattern) => {
    const where = vi.fn().mockReturnValue({
      orderBy: vi.fn().mockResolvedValue([]),
    });
    mockDb.select.mockReturnValue({
      from: vi.fn().mockReturnValue({
        leftJoin: vi.fn().mockReturnValue({
          leftJoin: vi.fn().mockReturnValue({ where }),
        }),
      }),
    });

    const res = await app.request(`/${query}`);

    expect(res.status).toBe(200);
    const condition = where.mock.calls[0]![0];
    if (expectedPattern === undefined) {
      expect(condition).toBeUndefined();
    } else {
      expect(new PgDialect().sqlToQuery(condition)).toMatchObject({
        sql: '"todos"."title" ilike $1',
        params: [expectedPattern],
      });
    }
  });

  it("タイトル検索を完了状態、タグ、並び替えと併用できる", async () => {
    const orderBy = vi.fn().mockResolvedValue([]);
    const where = vi.fn().mockReturnValue({ orderBy });
    mockDb.select
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(
            (condition) => sql`(select 1 from ${todoTags} where ${condition})`,
          ),
        }),
      })
      .mockReturnValueOnce({
        from: vi.fn().mockReturnValue({
          leftJoin: vi.fn().mockReturnValue({
            leftJoin: vi.fn().mockReturnValue({ where }),
          }),
        }),
      });

    const query = new URLSearchParams({
      q: "買い物", is_done: "false", tag_id: "2", sort: "due_date", order: "desc",
    });
    const res = await app.request(`/?${query}`);

    expect(res.status).toBe(200);
    const condition = new PgDialect().sqlToQuery(where.mock.calls[0]![0]);
    expect(condition.sql).toContain('"todos"."title" ilike $1');
    expect(condition.sql).toContain('"todos"."completed_at" is null');
    expect(condition.sql).toContain('exists (select 1 from "todo_tags"');
    expect(condition.params).toEqual(["%買い物%", 2]);
    expect(new PgDialect().sqlToQuery(orderBy.mock.calls[0]![0]).sql).toBe(
      '"todos"."due_date" desc nulls last',
    );
  });

  it.each([
    ["", '"todos"."created_at" desc'],
    ["?is_done=false", '"todos"."created_at" desc'],
    ["?is_done=true", '"todos"."completed_at" desc'],
    ["?sort=created_at", '"todos"."created_at" desc'],
    ["?sort=completed_at", '"todos"."completed_at" desc'],
    ["?sort=due_date", '"todos"."due_date" asc nulls last'],
    ["?sort=created_at&order=asc", '"todos"."created_at" asc'],
    ["?sort=created_at&order=desc", '"todos"."created_at" desc'],
    ["?sort=completed_at&order=asc", '"todos"."completed_at" asc'],
    ["?sort=completed_at&order=desc", '"todos"."completed_at" desc'],
    ["?sort=due_date&order=asc", '"todos"."due_date" asc nulls last'],
    ["?sort=due_date&order=desc", '"todos"."due_date" desc nulls last'],
    ["?is_done=true&sort=created_at", '"todos"."created_at" desc'],
    ["?order=asc", '"todos"."created_at" asc'],
    ["?is_done=true&order=asc", '"todos"."completed_at" asc'],
  ])("%sで並び替え条件を設定する", async (query, expectedSql) => {
    const orderBy = vi.fn().mockResolvedValue([]);
    mockDb.select.mockReturnValue({
      from: vi.fn().mockReturnValue({
        leftJoin: vi.fn().mockReturnValue({
          leftJoin: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({ orderBy }),
          }),
        }),
      }),
    });

    const res = await app.request(`/${query}`);

    expect(res.status).toBe(200);
    const condition = orderBy.mock.calls[0]![0];
    expect(new PgDialect().sqlToQuery(condition).sql).toBe(expectedSql);
  });

  it.each([
    ["?is_done=true", '("todos"."completed_at" is not null)'],
    ["?is_done=false", '("todos"."completed_at" is null)'],
    ["", undefined],
  ])("%sで完了状態の絞り込み条件を設定する", async (query, expectedSql) => {
    const where = vi.fn().mockReturnValue({
      orderBy: vi.fn().mockResolvedValue([]),
    });
    mockDb.select.mockReturnValue({
      from: vi.fn().mockReturnValue({
        leftJoin: vi.fn().mockReturnValue({
          leftJoin: vi.fn().mockReturnValue({ where }),
        }),
      }),
    });

    const res = await app.request(`/${query}`);

    expect(res.status).toBe(200);
    const condition = where.mock.calls[0]![0];
    expect(condition ? new PgDialect().sqlToQuery(condition).sql : undefined)
      .toBe(expectedSql);
  });

  it("tag_idが不正な場合はValidation Errorになる", async () => {
    const res = await app.request("/?tag_id=abc");

    expect(res.status).toBe(400);
    expect(mockDb.select).not.toHaveBeenCalled();
  });

  it("sortが不正な場合はValidation Errorになる", async () => {
    const res = await app.request("/?sort=invalid");

    expect(res.status).toBe(400);
    expect(mockDb.select).not.toHaveBeenCalled();
  });

  it("orderが不正な場合はValidation Errorになる", async () => {
    const res = await app.request("/?order=invalid");

    expect(res.status).toBe(400);
    expect(mockDb.select).not.toHaveBeenCalled();
  });

  describe("GET /todos/:id", () => {
    it("idが整数でない場合はValidation Errorになる", async () => {
      const res = await app.request("/abc");

      expect(res.status).toBe(400);
    });

    it("idが0の場合はValidation Errorになる", async () => {
      const res = await app.request("/0");

      expect(res.status).toBe(400);
    });
  });
});
