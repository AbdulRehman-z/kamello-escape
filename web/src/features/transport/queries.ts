import { keepPreviousData, type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

export type TransportRequestList = InferResponseType<typeof client.transport.requests.$get>;
export type TransportRequestListItem = TransportRequestList["data"][number];
export type TransferType = TransportRequestListItem["transferType"];
export type RequestStatus = TransportRequestListItem["status"];
export type TransportRequestDetail = InferResponseType<
  (typeof client.transport.requests)[":id"]["$get"]
>["data"];
export type TransportQuote = NonNullable<TransportRequestDetail["quote"]>;
export type QuoteStatus = TransportQuote["status"];
export type QuoteLeg = TransportQuote["legs"][number];
export type LegDirection = QuoteLeg["direction"];

export const TRANSPORT_PAGE_SIZE = 25;

// "all" is the screen's way of saying no status filter; "open" is the API's new-or-quoted.
export type RequestStatusFilter = "all" | "open" | RequestStatus;

export type TransportListSearch = {
  page: number;
  q?: string;
  status: RequestStatusFilter;
  type?: TransferType;
  from?: string;
  to?: string;
};

export const transportRequestListQuery = (search: TransportListSearch) =>
  queryOptions({
    queryKey: ["transport", "requests", "list", search],
    queryFn: () =>
      readJson(
        client.transport.requests.$get({
          query: {
            page: String(search.page),
            limit: String(TRANSPORT_PAGE_SIZE),
            q: search.q,
            status: search.status === "all" ? undefined : search.status,
            type: search.type,
            from: search.from,
            to: search.to,
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const transportRequestQuery = (id: string) =>
  queryOptions({
    queryKey: ["transport", "requests", "detail", id],
    queryFn: async () =>
      (await readJson(client.transport.requests[":id"].$get({ param: { id } }))).data,
  });

export const refreshTransport = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["transport"] });

// The legs a request needs, in display order. The API checks the same rule (legsFor in
// api/src/transport/queries.ts).
export const legsFor = (type: TransferType): LegDirection[] =>
  type === "round_trip" ? ["arrival", "departure"] : [type];

// C23: the client-safe quote a guest's link opens.
export type GuestQuote = InferResponseType<
  (typeof client.public.transport.quotes)[":token"]["$get"]
>["data"];
