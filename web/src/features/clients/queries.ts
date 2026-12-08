import { keepPreviousData, type QueryClient, queryOptions, useQuery } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

export type ClientList = InferResponseType<typeof client.clients.$get>;
export type ClientDto = InferResponseType<(typeof client.clients)[":id"]["$get"]>["data"];
export type ClientStatus = ClientDto["status"];
export type PortalStatus = ClientDto["portalStatus"];
export type InvitationDto = InferResponseType<
  (typeof client.clients)[":id"]["invitations"]["$get"]
>["data"][number];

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

export const invitationsQuery = (clientId: string) =>
  queryOptions({
    queryKey: ["clients", "detail", clientId, "invitations"],
    queryFn: async () =>
      (await readJson(client.clients[":id"].invitations.$get({ param: { id: clientId } }))).data,
  });

// A new invitation's link is returned once and never stored, but staff need it to share on
// WhatsApp. Keep it in memory so the invitation page (A12) can show it right after it is made.
// It is gone after a reload or sign-out, which is the point.
export type FreshLink = InferResponseType<
  (typeof client.clients)[":id"]["invitations"]["$post"]
>["data"];

const freshLinkKey = (clientId: string) => ["clients", "fresh-link", clientId];

export function rememberFreshLink(
  queryClient: QueryClient,
  clientId: string,
  link: FreshLink | null,
) {
  queryClient.setQueryData(freshLinkKey(clientId), link);
}

export function useFreshLink(clientId: string) {
  const { data } = useQuery<FreshLink | null>({
    queryKey: freshLinkKey(clientId),
    queryFn: () => null,
    staleTime: Number.POSITIVE_INFINITY,
  });
  return data ?? null;
}
