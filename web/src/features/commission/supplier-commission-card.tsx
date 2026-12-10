import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/lib/money";
import { ruleSummary, ruleText } from "./labels";
import { type CommissionRule, commissionRulesQuery, commissionSummaryQuery } from "./queries";

// A23's commission rules card (design p.33, prototype screens.js line 441).
export function SupplierCommissionCard({ supplierId }: { supplierId: string }) {
  // The supplier's own rule and its booking overrides come back together.
  const own = useQuery(commissionRulesQuery({ page: 1, limit: 100, supplierId }));
  const defaults = useQuery(commissionRulesQuery({ page: 1, limit: 1, level: "default" }));
  // No dates: all of this supplier's pending net, however old.
  const summary = useQuery(commissionSummaryQuery({ supplierId }));
  const failed = [own, defaults, summary].find((query) => query.isError && !query.data);

  return (
    <Card className="h-fit" role="region" aria-labelledby="supplier-commission-title">
      <CardHeader>
        <CardTitle id="supplier-commission-title">Commission rules</CardTitle>
      </CardHeader>
      <CardContent>
        {own.data && defaults.data && summary.data ? (
          <RulesSummary
            rules={own.data.data}
            defaultRule={defaults.data.data[0]}
            pendingNetMinor={summary.data.totals.netPendingMinor}
          />
        ) : failed ? (
          <ErrorState
            error={failed.error}
            title="Commission rules didn't load"
            onRetry={() => {
              own.refetch();
              defaults.refetch();
              summary.refetch();
            }}
          />
        ) : (
          <Skeleton className="h-24" />
        )}
      </CardContent>
    </Card>
  );
}

type RulesSummaryProps = {
  rules: CommissionRule[];
  defaultRule: CommissionRule | undefined;
  pendingNetMinor: number;
};

function RulesSummary({ rules, defaultRule, pendingNetMinor }: RulesSummaryProps) {
  const supplierRule = rules.find((rule) => rule.level === "supplier");
  const overrides = rules.filter((rule) => rule.level === "booking");
  let ruleLine = "No rule applies";
  if (supplierRule) ruleLine = ruleSummary(supplierRule);
  else if (defaultRule) ruleLine = `Uses the default rule: ${ruleSummary(defaultRule)}`;

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[minmax(8rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-3">
        <dt className="text-muted-foreground">Rule</dt>
        <dd className="font-medium">{ruleLine}</dd>
        <dt className="text-muted-foreground">Booking overrides</dt>
        <dd className="font-medium">
          {overrides.length === 0 ? (
            "None"
          ) : (
            <ul className="flex flex-col gap-1">
              {overrides.map((rule) => (
                <li key={rule.id}>
                  <Link
                    to="/admin/commission/rules"
                    search={{ rule: rule.id }}
                    className="underline underline-offset-4"
                  >
                    {rule.booking?.reference}: {ruleText(rule.terms)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </dd>
        <dt className="text-muted-foreground">Pending net</dt>
        <dd className="font-medium tabular-nums">{formatMoney(pendingNetMinor, "USD")}</dd>
      </dl>
      <Link
        to="/admin/commission/rules"
        search={{ rule: supplierRule?.id }}
        className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
      >
        Edit in Commission rules
      </Link>
    </div>
  );
}
