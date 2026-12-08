import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

export type ClientList = InferResponseType<typeof client.clients.$get>;
export type ClientDto = InferResponseType<(typeof client.clients)[":id"]["$get"]>["data"];
export type ClientStatus = ClientDto["status"];
export type PortalStatus = ClientDto["portalStatus"];

export const CLIENTS_PAGE_SIZE = 25;

export type ClientListSearch = { page: number; q?: string; status?: ClientStatus };

export const clientListQuery = (search: ClientListSearch) =>
  queryOptions({
    queryKey: ["clients", "list", search],
    queryFn: () =>
      readJson(
        client.clients.$get({
          query: {
            page: String(search.page),
            limit: String(CLIENTS_PAGE_SIZE),
            q: search.q,
            status: search.status,
          },
        }),
      ),
    // Keep showing the current page while the next one loads.
    placeholderData: keepPreviousData,
  });

export const clientQuery = (id: string) =>
  queryOptions({
    queryKey: ["clients", "detail", id],
    queryFn: async () => (await readJson(client.clients[":id"].$get({ param: { id } }))).data,
  });
