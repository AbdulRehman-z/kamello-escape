import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

// Stage 3b's queries: drivers, days, transfers and the dashboard. Every key starts with
// "transport", so refreshTransport (queries.ts) refreshes them all after a change.

export type DriverDto = InferResponseType<typeof client.drivers.$get>["data"][number];
export type DriverStatus = DriverDto["status"];

export const DRIVERS_PAGE_SIZE = 25;

export type DriverListSearch = { page: number; q?: string; status?: DriverStatus };

export const driverListQuery = (search: DriverListSearch) =>
  queryOptions({
    queryKey: ["transport", "drivers", search],
    queryFn: () =>
      readJson(
        client.drivers.$get({
          query: {
            page: String(search.page),
            limit: String(DRIVERS_PAGE_SIZE),
            q: search.q,
            status: search.status,
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export type TransportDay = InferResponseType<typeof client.transport.legs.$get>["data"];
export type DayLeg = TransportDay["legs"][number];

export const dayQuery = (date: string) =>
  queryOptions({
    queryKey: ["transport", "day", date],
    queryFn: async () => (await readJson(client.transport.legs.$get({ query: { date } }))).data,
  });

export type Transfer = InferResponseType<(typeof client.transport.bookings)[":id"]["$get"]>["data"];
export type TransferLeg = Transfer["legs"][number];
export type TransferStatus = Transfer["status"];
export type LegStatus = TransferLeg["status"];

// A32 and A35. Screens say "transfer"; the API calls it a transport booking (spec, "Terms").
export const transferQuery = (id: string) =>
  queryOptions({
    queryKey: ["transport", "transfers", id],
    queryFn: async () =>
      (await readJson(client.transport.bookings[":id"].$get({ param: { id } }))).data,
  });

export type TransportSummary = InferResponseType<typeof client.transport.summary.$get>["data"];

export const transportSummaryQuery = queryOptions({
  queryKey: ["transport", "summary"],
  queryFn: async () => (await readJson(client.transport.summary.$get())).data,
});
