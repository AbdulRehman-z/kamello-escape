import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PercentIcon } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AddRuleDialog } from "@/features/commission/add-rule-dialog";
import { CommissionNav } from "@/features/commission/commission-nav";
import {
  appliesToText,
  hostShareText,
  rateText,
  valueTypeLabel,
} from "@/features/commission/labels";
import {
  type CommissionRule,
  type CommissionRuleList,
  commissionRulesQuery,
  RULES_PAGE_SIZE,
} from "@/features/commission/queries";
import { RuleEditor } from "@/features/commission/rule-editor";
import { isGone } from "@/lib/api";

// A26 Commission configuration (design p.36). ?rule=<id> opens a rule in the editor.
export const Route = createFileRoute("/admin/_staff/commission/rules")({
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    rule: z.string().optional().catch(undefined),
  }),
  component: CommissionRulesPage,
});

function CommissionRulesPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const rules = useQuery(commissionRulesQuery({ page: search.page }));
  const select = (rule: string | undefined) =>
    navigate({ search: (previous) => ({ ...previous, rule }), replace: true });
  return (
    <>
      <PageHeader
        title="Commission rules"
        description="A default for all suppliers, a rule per supplier, and overrides for single bookings."
        actions={<AddRuleDialog onAdded={select} />}
      />
      <CommissionNav />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <Card className="gap-0 py-0" role="region" aria-labelledby="rules-title">
          <CardHeader className="py-4">
            <CardTitle id="rules-title">Rules</CardTitle>
          </CardHeader>
          <RulesArea query={rules} selectedId={search.rule} />
          {rules.data && rules.data.meta.total > 0 && (
            <Pager
              page={search.page}
              pageSize={RULES_PAGE_SIZE}
              total={rules.data.meta.total}
              onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
            />
          )}
        </Card>
        <EditorArea
          ruleId={search.rule}
          hasRules={(rules.data?.meta.total ?? 0) > 0}
          onClose={() => select(undefined)}
        />
      </div>
    </>
  );
}

type EditorAreaProps = { ruleId: string | undefined; hasRules: boolean; onClose: () => void };

function EditorArea({ ruleId, hasRules, onClose }: EditorAreaProps) {
  // Keyed on the id, so choosing another rule starts a fresh form.
  if (ruleId) return <RuleEditor key={ruleId} ruleId={ruleId} onClose={onClose} />;
  if (!hasRules) return null;
  return (
    <Card className="h-fit">
      <CardContent>
        <p className="text-muted-foreground">Choose a rule to edit it and preview its numbers.</p>
      </CardContent>
    </Card>
  );
}

type RulesAreaProps = {
  query: UseQueryResult<CommissionRuleList>;
  selectedId: string | undefined;
};

function RulesArea({ query, selectedId }: RulesAreaProps) {
  if (query.isPending) return <RulesTable rows={null} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState error={query.error} title="Rules didn't load" onRetry={() => query.refetch()} />
    );
  }
  if (query.data.data.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PercentIcon />
          </EmptyMedia>
          <EmptyTitle>No commission rules yet</EmptyTitle>
          <EmptyDescription>Add a default rule for all suppliers first.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <RulesTable rows={query.data.data} selectedId={selectedId} />;
}

// rows = null draws skeleton rows while the first page loads.
function RulesTable({ rows, selectedId }: { rows: CommissionRule[] | null; selectedId?: string }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Applies to</TableHead>
          <TableHead>Type</TableHead>
          <TableHead className="text-right">Rate</TableHead>
          <TableHead className="pr-6 text-right">Host share</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 4 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="pl-6" colSpan={4}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((rule) => {
              const selected = rule.id === selectedId;
              return (
                <TableRow key={rule.id} data-state={selected ? "selected" : undefined}>
                  {/* Wraps instead of truncating, so the table fits beside the editor. */}
                  <TableCell className="min-w-40 pl-6 whitespace-normal">
                    <Link
                      from={Route.fullPath}
                      to="."
                      search={(previous) => ({ ...previous, rule: rule.id })}
                      aria-current={selected ? "true" : undefined}
                      className="block font-medium break-words underline-offset-4 hover:underline"
                    >
                      {appliesToText(rule)}
                    </Link>
                  </TableCell>
                  <TableCell>{valueTypeLabel[rule.terms.commissionType]}</TableCell>
                  <TableCell className="text-right tabular-nums">{rateText(rule.terms)}</TableCell>
                  <TableCell className="pr-6 text-right tabular-nums">
                    {hostShareText(rule.terms)}
                  </TableCell>
                </TableRow>
              );
            })}
      </TableBody>
    </Table>
  );
}
