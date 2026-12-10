import { keepPreviousData, type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readFile, readJson } from "@/lib/api";
import { saveFile } from "@/lib/download";
import { todayInNassau } from "@/lib/format";

const rules = client["commission-rules"];

export type CommissionRuleList = InferResponseType<typeof rules.$get>;
export type CommissionRule = CommissionRuleList["data"][number];
export type RuleLevel = CommissionRule["level"];
export type RuleTerms = CommissionRule["terms"];
export type ValueType = RuleTerms["commissionType"];
export type CommissionList = InferResponseType<typeof client.commissions.$get>;
export type CommissionListItem = CommissionList["data"][number];
export type CommissionStatus = CommissionListItem["status"];
export type CommissionDetail = InferResponseType<
  (typeof client.commissions)[":id"]["$get"]
>["data"];
export type CommissionSummary = InferResponseType<typeof client.commissions.summary.$get>["data"];

export const RULES_PAGE_SIZE = 25;
export const COMMISSION_PAGE_SIZE = 25;

export type RuleListFilters = {
  page: number;
  limit?: number;
  level?: RuleLevel;
  supplierId?: string;
  bookingId?: string;
};

export const commissionRulesQuery = (filters: RuleListFilters) =>
  queryOptions({
    queryKey: ["commission", "rules", "list", filters],
    queryFn: () =>
      readJson(
        rules.$get({
          query: {
            page: String(filters.page),
            limit: String(filters.limit ?? RULES_PAGE_SIZE),
            level: filters.level,
            supplierId: filters.supplierId,
            bookingId: filters.bookingId,
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const commissionRuleQuery = (id: string) =>
  queryOptions({
    queryKey: ["commission", "rules", "detail", id],
    queryFn: async () => (await readJson(rules[":id"].$get({ param: { id } }))).data,
  });

// The rule a new record would use. 404 NO_RULE when none applies.
export const applicableRuleQuery = (bookingId: string, supplierId: string) =>
  queryOptions({
    queryKey: ["commission", "rules", "applicable", bookingId, supplierId],
    queryFn: async () =>
      (await readJson(rules.applicable.$get({ query: { bookingId, supplierId } }))).data,
  });

export type CommissionFilters = {
  q?: string;
  status?: CommissionStatus;
  supplierId?: string;
  bookingId?: string;
  from?: string;
  to?: string;
};

const filterQuery = (filters: CommissionFilters) => ({
  q: filters.q,
  status: filters.status,
  supplierId: filters.supplierId,
  bookingId: filters.bookingId,
  from: filters.from,
  to: filters.to,
});

export const commissionListQuery = (search: CommissionFilters & { page: number; limit?: number }) =>
  queryOptions({
    queryKey: ["commission", "records", "list", search],
    queryFn: () =>
      readJson(
        client.commissions.$get({
          query: {
            page: String(search.page),
            limit: String(search.limit ?? COMMISSION_PAGE_SIZE),
            ...filterQuery(search),
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const commissionQuery = (id: string) =>
  queryOptions({
    queryKey: ["commission", "records", "detail", id],
    queryFn: async () => (await readJson(client.commissions[":id"].$get({ param: { id } }))).data,
  });

export type SummaryFilters = { from?: string; to?: string; supplierId?: string };

export const commissionSummaryQuery = (filters: SummaryFilters) =>
  queryOptions({
    queryKey: ["commission", "summary", filters],
    queryFn: async () => (await readJson(client.commissions.summary.$get({ query: filters }))).data,
    placeholderData: keepPreviousData,
  });

// Rules, records, the summary and the panels on A15 and A23.
export const refreshCommission = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["commission"] });

// The supplier filter's choices on A25 and A27.
// ponytail: the first 100 suppliers by name; switch to a search picker if Ka'Mello passes 100.
export const supplierChoicesQuery = queryOptions({
  queryKey: ["suppliers", "choices"],
  queryFn: async () => {
    const page = await readJson(client.suppliers.$get({ query: { limit: "100" } }));
    return page.data.map(({ id, name }) => ({ id, name }));
  },
});

// Who a host share can go to: active suppliers in the Host agency category.
export const hostAgencyChoicesQuery = queryOptions({
  queryKey: ["suppliers", "host-agencies"],
  queryFn: async () => {
    const page = await readJson(
      client.suppliers.$get({
        query: { category: "host_agency", status: "active", limit: "100" },
      }),
    );
    return page.data.map(({ id, name }) => ({ id, name }));
  },
});

// Saves the CSV the API builds for these filters.
export async function downloadCommissionExport(filters: CommissionFilters) {
  const blob = await readFile(client.commissions.export.$get({ query: filterQuery(filters) }));
  saveFile(blob, `commission-${todayInNassau()}.csv`);
}
