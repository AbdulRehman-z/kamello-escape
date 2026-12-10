import { keepPreviousData, type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

export type BookingList = InferResponseType<typeof client.bookings.$get>;
export type BookingListItem = BookingList["data"][number];
export type BookingDto = InferResponseType<(typeof client.bookings)[":id"]["$get"]>["data"];
export type BookingStatus = BookingDto["status"];
export type BookingType = BookingDto["type"];
export type AdjustmentDto = InferResponseType<
  (typeof client.bookings)[":id"]["adjustments"]["$get"]
>["data"][number];

export const BOOKINGS_PAGE_SIZE = 25;

export type BookingListSearch = {
  page: number;
  q?: string;
  status?: BookingStatus;
  type?: BookingType;
  from?: string;
  to?: string;
  archived?: boolean;
  clientId?: string;
};

export const bookingListQuery = (search: BookingListSearch) =>
  queryOptions({
    queryKey: ["bookings", "list", search],
    queryFn: () =>
      readJson(
        client.bookings.$get({
          query: {
            page: String(search.page),
            limit: String(BOOKINGS_PAGE_SIZE),
            q: search.q,
            status: search.status,
            type: search.type,
            from: search.from,
            to: search.to,
            archived: search.archived ? "true" : undefined,
            clientId: search.clientId,
          },
        }),
      ),
    // Keep showing the current page while the next one loads.
    placeholderData: keepPreviousData,
  });

export const bookingQuery = (id: string) =>
  queryOptions({
    queryKey: ["bookings", "detail", id],
    queryFn: async () => (await readJson(client.bookings[":id"].$get({ param: { id } }))).data,
  });

export const adjustmentsQuery = (id: string) =>
  queryOptions({
    queryKey: ["bookings", "detail", id, "adjustments"],
    queryFn: async () =>
      (await readJson(client.bookings[":id"].adjustments.$get({ param: { id } }))).data,
  });

// A14's client picker: up to 8 active clients matching the search, newest first. Only the
// fields the picker shows are kept.
export const clientOptionsQuery = (q: string) =>
  queryOptions({
    queryKey: ["clients", "options", q],
    queryFn: async () => {
      const page = await readJson(
        client.clients.$get({ query: { status: "active", limit: "8", q } }),
      );
      return page.data.map(({ id, name, email }) => ({ id, name, email }));
    },
    placeholderData: keepPreviousData,
  });

// Everything under "bookings": lists, details, components, passengers and adjustments.
export const refreshBookings = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["bookings"] });

export type ComponentDto = InferResponseType<
  (typeof client.bookings)[":id"]["components"]["$get"]
>["data"][number];

export const componentsQuery = (bookingId: string) =>
  queryOptions({
    queryKey: ["bookings", "detail", bookingId, "components"],
    queryFn: async () =>
      (await readJson(client.bookings[":id"].components.$get({ param: { id: bookingId } }))).data,
  });

export type PassengerDto = InferResponseType<
  (typeof client.bookings)[":id"]["passengers"]["$get"]
>["data"][number];

export const passengersQuery = (bookingId: string) =>
  queryOptions({
    queryKey: ["bookings", "detail", bookingId, "passengers"],
    queryFn: async () =>
      (await readJson(client.bookings[":id"].passengers.$get({ param: { id: bookingId } }))).data,
  });

export type DocumentDto = InferResponseType<
  (typeof client.bookings)[":id"]["documents"]["$get"]
>["data"][number];
export type DocumentCategory = DocumentDto["category"];

export const documentsQuery = (bookingId: string) =>
  queryOptions({
    queryKey: ["bookings", "detail", bookingId, "documents"],
    queryFn: async () =>
      (await readJson(client.bookings[":id"].documents.$get({ param: { id: bookingId } }))).data,
  });

// Asked for on each click: signed links expire after 5 minutes.
export async function documentLink(id: string, disposition: "inline" | "attachment") {
  const res = await readJson(
    client.documents[":id"].download.$get({ param: { id }, query: { disposition } }),
  );
  return res.data.url;
}

export type BookingOption = { id: string; reference: string; title: string; clientName: string };

// Commission forms' booking search: up to 8 open bookings matching the search, newest first.
// Only the fields the picker shows are kept.
export const bookingOptionsQuery = (q: string) =>
  queryOptions({
    queryKey: ["bookings", "options", q],
    queryFn: async (): Promise<BookingOption[]> => {
      const page = await readJson(client.bookings.$get({ query: { q, limit: "8" } }));
      return page.data.map(({ id, reference, title, client }) => ({
        id,
        reference,
        title,
        clientName: client.name,
      }));
    },
    placeholderData: keepPreviousData,
  });
