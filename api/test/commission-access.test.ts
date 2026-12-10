import { beforeEach, expect, test } from "bun:test";
import { api, json, makeUser, signIn } from "./helpers";

// Any id will do: the role check runs before anything is looked up.
const id = "00000000-0000-4000-8000-000000000000";

// Every commission route (spec, "Access"). Each task that adds routes adds them here.
const routes: [string, string][] = [
  ["GET", "/api/v1/commission-rules"],
  ["GET", `/api/v1/commission-rules/applicable?bookingId=${id}&supplierId=${id}`],
  ["GET", `/api/v1/commission-rules/${id}`],
  ["POST", "/api/v1/commission-rules"],
  ["PATCH", `/api/v1/commission-rules/${id}`],
  ["POST", `/api/v1/commission-rules/${id}/archive`],
  ["GET", "/api/v1/commissions"],
  ["GET", `/api/v1/commissions/${id}`],
  ["POST", "/api/v1/commissions"],
  ["PATCH", `/api/v1/commissions/${id}`],
  ["POST", `/api/v1/commissions/${id}/adjustments`],
  ["POST", "/api/v1/commissions/mark-received"],
  ["GET", "/api/v1/commissions/summary"],
  ["GET", "/api/v1/commissions/export"],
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
