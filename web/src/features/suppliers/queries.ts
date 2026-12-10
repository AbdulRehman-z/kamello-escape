import { keepPreviousData, type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

export type SupplierList = InferResponseType<typeof client.suppliers.$get>;
export type SupplierDto = InferResponseType<(typeof client.suppliers)[":id"]["$get"]>["data"];
export type SupplierCategory = SupplierDto["category"];
export type SupplierStatus = SupplierDto["status"];

export const SUPPLIERS_PAGE_SIZE = 25;

export type SupplierListSearch = {
  page: number;
  q?: string;
  status?: SupplierStatus;
  category?: SupplierCategory;
};

export const supplierListQuery = (search: SupplierListSearch) =>
  queryOptions({
    queryKey: ["suppliers", "list", search],
    queryFn: () =>
      readJson(
        client.suppliers.$get({
          query: {
            page: String(search.page),
            limit: String(SUPPLIERS_PAGE_SIZE),
            q: search.q,
            status: search.status,
            category: search.category,
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const supplierQuery = (id: string) =>
  queryOptions({
    queryKey: ["suppliers", "detail", id],
    queryFn: async () => (await readJson(client.suppliers[":id"].$get({ param: { id } }))).data,
  });

export const supplierBookingsQuery = (id: string, page: number) =>
  queryOptions({
    queryKey: ["suppliers", "detail", id, "bookings", page],
    queryFn: () =>
      readJson(
        client.suppliers[":id"].bookings.$get({
          param: { id },
          query: { page: String(page), limit: String(SUPPLIERS_PAGE_SIZE) },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const refreshSuppliers = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["suppliers"] });

// A18's supplier search: active suppliers whose name matches, at most 8.
export const supplierOptionsQuery = (q: string) =>
  queryOptions({
    queryKey: ["suppliers", "options", q],
    queryFn: async () => (await readJson(client.suppliers.options.$get({ query: { q } }))).data,
    placeholderData: keepPreviousData,
  });

export type SupplierOption = Pick<SupplierDto, "id" | "name" | "category">;
