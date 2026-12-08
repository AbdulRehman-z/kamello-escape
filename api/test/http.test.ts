import { expect, spyOn, test } from "bun:test";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { z } from "zod";
import { AppError, errorResponse, routeNotFound } from "../src/http/errors";
import { likePattern, listQuery, pageMeta } from "../src/http/list";
import type { PublicEnv } from "../src/http/types";
import { validate } from "../src/http/validate";

const app = new Hono<PublicEnv>()
  .use(requestId())
  .post("/things", validate("json", z.object({ name: z.string().min(2) })), (c) =>
    c.json({ name: c.req.valid("json").name }, 201),
  )
  .get("/boom", () => {
    throw new AppError(409, "EMAIL_TAKEN", "That email is already in use.");
  })
  .get("/csrf", () => {
    throw new HTTPException(403, { message: "Forbidden" });
  })
  .get("/query-failed", () => {
    throw new DrizzleQueryError(
      "insert into sessions (token) values ($1)",
      ["secret-session-token"],
      new Error("duplicate key value violates unique constraint"),
    );
  })
  .get("/crash", () => {
    throw new Error("database password=hunter2");
  });
app.onError(errorResponse);
app.notFound(routeNotFound);

const post = (body: string) =>
  app.request("/things", { method: "POST", headers: { "content-type": "application/json" }, body });

test("invalid body returns 422 with field errors and a request id", async () => {
  const res = await post(JSON.stringify({ name: "x" }));
  expect(res.status).toBe(422);
  const body = await res.json();
  expect(body.error.code).toBe("VALIDATION_FAILED");
  expect(body.error.fieldErrors.name).toHaveLength(1);
  expect(typeof body.error.requestId).toBe("string");
});

test("malformed JSON returns 400", async () => {
  const res = await post("{not json");
  expect(res.status).toBe(400);
  expect((await res.json()).error.code).toBe("BAD_REQUEST");
});

test("AppError keeps its status and code", async () => {
  const res = await app.request("/boom");
  expect(res.status).toBe(409);
  expect((await res.json()).error).toMatchObject({ code: "EMAIL_TAKEN", fieldErrors: {} });
});

test("Hono 403 (failed CSRF check) keeps its status in the error shape", async () => {
  const res = await app.request("/csrf");
  expect(res.status).toBe(403);
  expect((await res.json()).error.code).toBe("FORBIDDEN");
});

test("unexpected errors return 500 without leaking the message", async () => {
  const res = await app.request("/crash");
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain("hunter2");
});

test("a failed query is logged without its bound values", async () => {
  const log = spyOn(console, "error").mockImplementation(() => {});
  const res = await app.request("/query-failed");
  const logged = JSON.stringify(log.mock.calls);
  log.mockRestore();

  expect(res.status).toBe(500);
  expect(logged).not.toContain("secret-session-token");
  expect(logged).toContain("duplicate key value");
});

test("unknown route returns the error shape", async () => {
  const res = await app.request("/nope");
  expect(res.status).toBe(404);
  expect((await res.json()).error.code).toBe("NOT_FOUND");
});

test("list query applies defaults and caps limit at 100", () => {
  expect(listQuery.parse({})).toEqual({ page: 1, limit: 25 });
  expect(listQuery.safeParse({ limit: "101" }).success).toBe(false);
  expect(pageMeta(2, 25, 60)).toEqual({ page: 2, limit: 25, total: 60 });
});

test("likePattern escapes wildcards", () => {
  expect(likePattern("50%_off\\")).toBe("%50\\%\\_off\\\\%");
});
