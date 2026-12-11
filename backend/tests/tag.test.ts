import { beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type { AppEnv } from "../src/types.js";
import type { Db } from "../src/db/client.js";
import tags from "../src/routes/tags.js";
import { tags as tagsTable } from "../src/db/schema.js";
import { PgDialect } from "drizzle-orm/pg-core";
import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";

const mockDb = vi.hoisted(() => ({
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}));

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  c.set("db", mockDb as unknown as Db);
  await next();
});

app.route("/", tags);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("Tag 正常系", () => {
  const tag = {
    id: 1,
    user_id: 1,
    name: "勉強",
    color: null,
    created_at: new Date("2026-09-21T00:00:00.000Z"),
    updated_at: new Date("2026-09-21T00:00:00.000Z"),
  };

  const expectedTag = {
    ...tag,
    created_at: "2026-09-21T00:00:00.000Z",
    updated_at: "2026-09-21T00:00:00.000Z",
  };

  it.each([0, 3])("GET /tags で使用件数%s件を含むTag一覧を作成日時の古い順に取得できる", async (usageCount) => {
    const orderBy = vi.fn().mockResolvedValue([{ ...tag, usage_count: usageCount }]);
    mockDb.select.mockReturnValue({
      from: vi.fn().mockReturnValue({
        leftJoin: vi.fn().mockReturnValue({
          groupBy: vi.fn().mockReturnValue({ orderBy }),
        }),
      }),
    });

    const res = await app.request("/");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ ...expectedTag, usage_count: usageCount }]);
    expect(new PgDialect().sqlToQuery(orderBy.mock.calls[0]![0]).sql).toBe(
      '"tags"."created_at" asc',
    );
  });

  it("GET /tags/:id でTagを取得できる", async () => {
    mockDb.select.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([tag]),
      }),
    });

    const res = await app.request("/1");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(expectedTag);
  });

  it("POST /tags でTagを作成できる", async () => {
    mockDb.insert.mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([tag]),
      }),
    });

    const res = await app.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: 1,
        name: "勉強",
      }),
    });

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(expectedTag);
  });

  it("PATCH /tags/:id でTagを更新できる", async () => {
    const updatedTag = {
      ...tag,
      name: "仕事",
    };

    mockDb.update.mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([updatedTag]),
        }),
      }),
    });

    const res = await app.request("/1", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "仕事",
      }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ...expectedTag,
      name: "仕事",
    });
  });

  it.each(["blue", "green", "orange", "purple", "red", "cyan", "gray", null])(
    "POST /tags で色%sを指定して作成できる",
    async (color) => {
      const values = vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([{ ...tag, color }]),
      });
      mockDb.insert.mockReturnValue({ values });

      const body = { user_id: 1, name: "勉強", color };
      const res = await app.request("/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ ...expectedTag, color });
      expect(values).toHaveBeenCalledWith(body);
    },
  );

  it.each([
    { name: "仕事" },
    { color: "purple" },
    { color: null },
    { name: "仕事", color: "green" },
  ])("PATCH /tags/:id で指定した項目%sだけを更新する", async (body) => {
    const updatedTag = { ...tag, color: "blue", ...body };
    const set = vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([updatedTag]),
      }),
    });
    mockDb.update.mockReturnValue({ set });

    const res = await app.request("/1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      name: updatedTag.name,
      color: updatedTag.color,
    });
    expect(set).toHaveBeenCalledWith(body);
  });

  it("DELETE /tags/:id でTagを削除できる", async () => {
    const where = vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue([tag]),
    });
    mockDb.delete.mockReturnValue({
      where,
    });

    const res = await app.request("/1", {
      method: "DELETE",
    });

    expect(res.status).toBe(204);
    expect(mockDb.delete).toHaveBeenCalledExactlyOnceWith(tagsTable);
    expect(new PgDialect().sqlToQuery(where.mock.calls[0]![0])).toMatchObject({
      sql: '"tags"."id" = $1',
      params: [1],
    });
  });
});

describe("Tag 404", () => {
  it("GET /tags/:id でTagが存在しない場合は404になる", async () => {
    mockDb.select.mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([]),
      }),
    });

    const res = await app.request("/999");

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      message: "Tag not found",
    });
  });

  it("PATCH /tags/:id でTagが存在しない場合は404になる", async () => {
    mockDb.update.mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([]),
        }),
      }),
    });

    const res = await app.request("/999", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "更新後のタグ",
      }),
    });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      message: "Tag not found",
    });
  });

  it("DELETE /tags/:id でTagが存在しない場合は404になる", async () => {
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
      message: "Tag not found",
    });
  });
});

describe("タグの色の入力検証", () => {
  it.each(
    ["POST", "PATCH"].flatMap((method) =>
      ["pink", "#0a5ef2", "BLUE"].map((color) => ({ method, color })),
    ),
  )("$methodで未定義の色$colorは400になる", async ({ method, color }) => {
    const res = await app.request(method === "POST" ? "/" : "/1", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: 1, name: "勉強", color }),
    });

    expect(res.status).toBe(400);
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("PATCHで更新項目がなければ400になる", async () => {
    const res = await app.request("/1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(400);
    expect(mockDb.update).not.toHaveBeenCalled();
  });
});

describe("タグ名の重複", () => {
  it.each(["POST", "PATCH"])("%sで同名タグの重複は409になる", async (method) => {
    const cause = new DatabaseError("duplicate key", 0, "error");
    cause.code = "23505";
    cause.constraint = "tags_user_id_name_unique";
    const returning = vi.fn().mockRejectedValue(
      new DrizzleQueryError("query", [], cause),
    );
    mockDb.insert.mockReturnValue({
      values: vi.fn().mockReturnValue({ returning }),
    });
    mockDb.update.mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({ returning }),
      }),
    });

    const res = await app.request(method === "POST" ? "/" : "/1", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: 1, name: "勉強" }),
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ message: "Tag name already exists" });
  });

  it.each([
    ["23505", "another_unique_constraint"],
    ["23503", "tags_user_id_name_unique"],
    [undefined, undefined],
  ])("対象外のエラー%s/%sは共通のエラー処理へ渡す", async (code, constraint) => {
    const cause = new DatabaseError("database error", 0, "error");
    cause.code = code;
    cause.constraint = constraint;
    const error = new DrizzleQueryError("query", [], cause);
    mockDb.insert.mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockRejectedValue(error),
      }),
    });
    const fallback = new Hono<AppEnv>();
    const onError = vi.fn((err, c) => c.json({ message: "Internal Server Error" }, 500));
    fallback.onError(onError);
    fallback.route("/", app);

    const res = await fallback.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: 1, name: "勉強" }),
    });

    expect(res.status).toBe(500);
    expect(onError.mock.calls[0]![0]).toBe(error);
  });
});

describe("POST /tags", () => {
  /* 異常系 */
  it("nameが空白スペースのみの場合はValidation Errorになる", async () => {
    const res = await app.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: 1,
        name: " ",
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
        name: "勉強",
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
        name: "勉強",
      }),
    });

    expect(res.status).toBe(400);
  });
});

describe("PATCH /tags/:id", () => {
  it("nameが空白スペースのみの場合はValidation Errorになる", async () => {
    const res = await app.request("/1", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: " ",
      }),
    });

    expect(res.status).toBe(400);
  });
});

describe("GET /tags/:id", () => {
  it("idが整数でない場合はValidation Errorになる", async () => {
    const res = await app.request("/abc");

    expect(res.status).toBe(400);
  });

  it("idが0の場合はValidation Errorになる", async () => {
    const res = await app.request("/0");

    expect(res.status).toBe(400);
  });
});
