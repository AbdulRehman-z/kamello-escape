import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Pie,
  PieChart,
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

// The charts are for sighted mouse users. Every number they draw is also on the page as text,
// in a table or a legend, so each chart is hidden from screen readers and from keyboard focus
// (accessibilityLayer off). Animation is off: the numbers matter, not the motion.

const moneyTooltip = (config: ChartConfig) => (value: unknown, name: unknown) => (
  <div className="flex w-full items-center justify-between gap-4">
    <span className="text-muted-foreground">{config[String(name)]?.label}</span>
    <span className="font-medium tabular-nums">{formatMoney(Number(value), "USD")}</span>
  </div>
);

const monthConfig = {
  netMinor: { label: "Net to Ka'Mello", color: "var(--chart-1)" },
  hostMinor: { label: "Host share", color: "var(--chart-4)" },
} satisfies ChartConfig;

export type MonthPoint = { label: string; grossMinor: number; hostMinor: number; netMinor: number };

// Stacked bars per month: net to Ka'Mello, with the host share on top and the gross above.
export function MonthBars({ data }: { data: MonthPoint[] }) {
  return (
    <ChartContainer config={monthConfig} className="aspect-auto h-64 w-full" aria-hidden="true">
      {/* Right margin: the last bar's gross label is wider than the bar and would be cut off. */}
      <BarChart data={data} accessibilityLayer={false} margin={{ top: 24, right: 16 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={56}
          tickFormatter={(value: number) => formatMoneyCompact(value)}
        />
        <ChartTooltip content={<ChartTooltipContent formatter={moneyTooltip(monthConfig)} />} />
        <Bar
          dataKey="netMinor"
          stackId="commission"
          fill="var(--color-netMinor)"
          isAnimationActive={false}
        />
        <Bar
          dataKey="hostMinor"
          stackId="commission"
          fill="var(--color-hostMinor)"
          radius={[4, 4, 0, 0]}
          isAnimationActive={false}
        >
          <LabelList
            dataKey="grossMinor"
            position="top"
            className="fill-foreground"
            formatter={(value: unknown) => formatMoneyCompact(Number(value))}
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

const sparkConfig = { value: { label: "Amount", color: "var(--chart-1)" } } satisfies ChartConfig;

// The small trend line on a figure card.
export function Sparkline({ values }: { values: number[] }) {
  const data = values.map((value, index) => ({ index, value }));
  return (
    <ChartContainer
      config={sparkConfig}
      className="aspect-auto h-10 w-24"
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

const typeConfig = {
  package: { label: "Package", color: "var(--chart-1)" },
  resort: { label: "Resort", color: "var(--chart-2)" },
  cruise: { label: "Cruise", color: "var(--chart-3)" },
  hotel: { label: "Hotel", color: "var(--chart-4)" },
} satisfies ChartConfig;

type TripType = keyof typeof typeConfig;

// The legend's colour swatches, matching the donut's slices.
export const tripTypeSwatch: Record<TripType, string> = {
  package: "bg-chart-1",
  resort: "bg-chart-2",
  cruise: "bg-chart-3",
  hotel: "bg-chart-4",
};

type TripTypeDonutProps = {
  data: { type: TripType; netMinor: number }[];
  // The net total, written in the middle.
  centerValue: string;
};

export function TripTypeDonut({ data, centerValue }: TripTypeDonutProps) {
  const slices = data.map((slice) => ({ ...slice, fill: `var(--color-${slice.type})` }));
  return (
    <div className="relative mx-auto size-48">
      <ChartContainer
        config={typeConfig}
        className="aspect-square size-48"
        initialDimension={{ width: 192, height: 192 }}
        aria-hidden="true"
      >
        <PieChart accessibilityLayer={false}>
          <ChartTooltip
            content={
              <ChartTooltipContent nameKey="type" hideLabel formatter={moneyTooltip(typeConfig)} />
            }
          />
          <Pie
            data={slices}
            dataKey="netMinor"
            nameKey="type"
            innerRadius="62%"
            // recharts makes the pie a Tab stop by default.
            rootTabIndex={-1}
            strokeWidth={2}
            isAnimationActive={false}
          />
        </PieChart>
      </ChartContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-semibold tabular-nums">{centerValue}</span>
        <span className="text-xs text-muted-foreground">net total</span>
      </div>
    </div>
  );
}
