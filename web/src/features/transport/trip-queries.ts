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
