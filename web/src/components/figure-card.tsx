import type { ReactNode } from "react";
import { Area, AreaChart } from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { type ChartConfig, ChartContainer } from "@/components/ui/chart";

const sparkConfig = { value: { label: "Amount", color: "var(--chart-1)" } } satisfies ChartConfig;

// The small trend line on a figure card.
function Sparkline({ values }: { values: number[] }) {
  const data = values.map((value, index) => ({ index, value }));
  return (
    <ChartContainer
      config={sparkConfig}
      className="ml-auto aspect-auto h-10 w-24 shrink-0"
      initialDimension={{ width: 96, height: 40 }}
      aria-hidden="true"
    >
      <AreaChart
        data={data}
        accessibilityLayer={false}
        margin={{ top: 2, right: 0, bottom: 2, left: 0 }}
      >
        <Area
          dataKey="value"
          type="monotone"
          stroke="var(--color-value)"
          strokeWidth={1.5}
          fill="var(--color-value)"
          fillOpacity={0.15}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}

type FigureCardProps = {
  label: string;
  // As shown. When it is rounded, `exact` is what screen readers hear.
  value: string;
  exact?: string;
  trend?: number[];
  children: ReactNode;
};

export function FigureCard({ label, value, exact, trend, children }: FigureCardProps) {
  return (
    <Card className="gap-0 py-5">
      <CardContent className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="text-3xl font-semibold tracking-tight tabular-nums">
            {exact ? (
              <>
                <span aria-hidden="true">{value}</span>
                <span className="sr-only">{exact}</span>
              </>
            ) : (
              value
            )}
          </p>
          {trend && trend.length > 1 && <Sparkline values={trend} />}
        </div>
        <p className="text-sm text-muted-foreground">{children}</p>
      </CardContent>
    </Card>
  );
}
