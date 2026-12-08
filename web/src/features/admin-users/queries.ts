import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

export type AdminUserDto = InferResponseType<
  (typeof client)["admin-users"]["$get"]
>["data"][number];
export type StaffStatus = AdminUserDto["status"];

// ponytail: one page of 100. An agency's staff fits easily; add paging if that ever changes.
export const adminUsersQuery = queryOptions({
  queryKey: ["admin-users"],
  queryFn: async () =>
    (await readJson(client["admin-users"].$get({ query: { limit: "100" } }))).data,
});

export const refreshAdminUsers = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["admin-users"] });
