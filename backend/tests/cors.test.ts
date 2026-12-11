import { expect, it } from "vitest";
import app from "../src/index.js";

const origin = "http://localhost:5173";

it.each(["/todos", "/todos/1", "/tags", "/tags/1"])(
  "%s のプリフライトはDB接続なしで応答する",
  async (path) => {
    const res = await app.request(path, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": path.endsWith("/1") ? "PATCH" : "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });

    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(origin);
    expect(res.headers.get("Access-Control-Allow-Methods")?.split(/,\s*/)).toEqual([
      "GET", "POST", "PATCH", "DELETE",
    ]);
    expect(res.headers.get("Access-Control-Allow-Headers")).toBe("Content-Type");
  },
);

it("許可していないオリジンには許可ヘッダーを返さない", async () => {
  const res = await app.request("/todos", {
    method: "OPTIONS",
    headers: {
      Origin: "http://localhost:5174",
      "Access-Control-Request-Method": "POST",
    },
  });

  expect(res.status).toBe(204);
  expect(res.headers.has("Access-Control-Allow-Origin")).toBe(false);
});
