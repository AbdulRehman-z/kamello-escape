import {
  Bar,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { formatMoney, formatMoneyCompact } from "@/lib/money";

const config = {
  driverPayableMinor: { label: "Driver payable", color: "var(--chart-4)" },
  expensesMinor: { label: "Expenses", color: "var(--chart-2)" },
  profitMinor: { label: "Estimated profit", color: "var(--chart-1)" },
} satisfies ChartConfig;

type Part = keyof typeof config;
export type WeekPoint = { label: string; chargeMinor: number } & Record<Part, number>;

const tooltipRow = (value: unknown, name: unknown) => (
  <div className="flex w-full items-center justify-between gap-4">
    <span className="text-muted-foreground">{config[name as Part]?.label}</span>
    <span className="font-medium tabular-nums">{formatMoney(Number(value), "USD")}</span>
  </div>
);

// "Nov 16 · $1,240.00", the week and its client charge. Phones have no room for labels above the
// bars, so this is where they show it.
const tooltipTitle = (label: unknown, rows: readonly { payload?: WeekPoint }[]) =>
  `${label} · ${formatMoney(rows[0]?.payload?.chargeMinor ?? 0, "USD")}`;

// Whole dollars up to $10,000: "$1.4K" on the axis would hide that the line is at $1,350.
const chartDollars = (minor: number) =>
  Math.abs(minor) < 1_000_000
    ? formatMoney(Math.round(minor / 100) * 100, "USD").replace(/\.00$/, "")
    : formatMoneyCompact(minor);

const barTop = (week: WeekPoint) =>
  week.driverPayableMinor + week.expensesMinor + Math.max(0, week.profitMinor);

// Each week's client charge, split into driver pay, expenses and profit. A loss goes below zero,
// so the three parts still add up to the charge. Hidden from screen readers and the Tab order,
// like the commission charts: the same numbers are in a table beside it.
export function WeekBars({ data }: { data: WeekPoint[] }) {
  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full" aria-hidden="true">
      <ComposedChart
        data={data}
        stackOffset="sign"
        accessibilityLayer={false}
        margin={{ top: 24, right: 16 }}
      >
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={chartDollars} />
        <ReferenceLine y={0} stroke="var(--border)" />
        <ChartTooltip
          content={<ChartTooltipContent formatter={tooltipRow} labelFormatter={tooltipTitle} />}
        />
        <Bar
          dataKey="driverPayableMinor"
          stackId="week"
          fill="var(--color-driverPayableMinor)"
          isAnimationActive={false}
        />
        <Bar
          dataKey="expensesMinor"
          stackId="week"
          fill="var(--color-expensesMinor)"
          isAnimationActive={false}
        />
        <Bar
          dataKey="profitMinor"
          stackId="week"
          fill="var(--color-profitMinor)"
          isAnimationActive={false}
        />
        {/* Not drawn. It only holds each label above its bar, where a loss would pull it below zero. */}
        <Line
          dataKey={barTop}
          stroke="none"
          dot={false}
          activeDot={false}
          tooltipType="none"
          isAnimationActive={false}
        >
          <LabelList
            dataKey="chargeMinor"
            position="top"
            className="fill-foreground max-sm:hidden"
            formatter={(value: unknown) => (Number(value) === 0 ? "" : chartDollars(Number(value)))}
          />
        </Line>
      </ComposedChart>
    </ChartContainer>
  );
}
