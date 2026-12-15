import { beforeEach, expect, test } from "bun:test";
import { api, json, makeUser, signIn } from "./helpers";

// Any id will do: the role check runs before anything is looked up.
const id = "00000000-0000-4000-8000-000000000000";

// Every Stage 3b route (spec, "Access"). Each task that adds routes adds them here.
const routes: [string, string][] = [
  ["POST", "/api/v1/transport/bookings"],
  ["GET", "/api/v1/drivers"],
  ["POST", "/api/v1/drivers"],
  ["PATCH", `/api/v1/drivers/${id}`],
  ["GET", "/api/v1/transport/legs?date=2026-12-18"],
  ["POST", "/api/v1/transport/assignments"],
  ["GET", `/api/v1/transport/bookings/${id}`],
  ["PATCH", `/api/v1/transport/bookings/${id}`],
  ["POST", `/api/v1/transport/bookings/${id}/cancel`],
  ["POST", `/api/v1/transport/legs/${id}/done`],
  ["POST", `/api/v1/transport/legs/${id}/undo`],
  ["POST", `/api/v1/transport/legs/${id}/cancel`],
  ["POST", `/api/v1/transport/bookings/${id}/complete`],
  ["POST", `/api/v1/transport/bookings/${id}/reopen`],
  ["POST", `/api/v1/transport/bookings/${id}/expenses`],
  ["POST", `/api/v1/transport/bookings/${id}/attachments`],
  ["DELETE", `/api/v1/transport/expenses/${id}`],
  ["GET", `/api/v1/transport/attachments/${id}/download`],
  ["DELETE", `/api/v1/transport/attachments/${id}`],
  ["GET", "/api/v1/transport/summary"],
];

let clientCookie = "";
beforeEach(async () => {
  const client = await makeUser("client");
  clientCookie = await signIn(client.email, client.password);
});

test.each(routes)("%s %s is for staff only", async (method, path) => {
  const call = (cookie?: string) =>
    method === "GET"
      ? api(path, cookie ? { headers: { cookie } } : {})
      : json(method, path, {}, cookie);
  expect((await call()).status).toBe(401);
  expect((await call(clientCookie)).status).toBe(403);
});
