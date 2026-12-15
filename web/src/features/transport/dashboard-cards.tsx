import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatMonthDay, formatShortDay, formatTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { marginPercent } from "./costs";
import type { TransportSummary } from "./trip-queries";
import { WeekBars } from "./week-bars";

const percentOf = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);

export const tripsWithoutPay = (count: number) =>
  `${count} ${count === 1 ? "trip has" : "trips have"} no driver pay yet`;

// Darker gold for a bigger share, at most 70%, so dark text stays readable on it.
const goldFor = (part: number, whole: number) =>
  `color-mix(in oklab, var(--chart-1) ${Math.round((part / whole) * 60) + 10}%, var(--card))`;

type ChartCardProps = {
  id: string;
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
};

function ChartCard({ id, title, description, action, children }: ChartCardProps) {
  return (
    <Card role="region" aria-labelledby={id}>
      <CardHeader>
        <CardTitle id={id}>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const Nothing = ({ children }: { children: string }) => (
  <p className="text-muted-foreground">{children}</p>
);

type Step = { name: string; value: number | null; note: string };

// How far the last 90 days' requests got (design p.38). Paid has no number until Stage 4 takes
// payments: a zero would claim nobody paid. Completed is compared with accepted until then.
export function FunnelCard({ funnel }: { funnel: TransportSummary["funnel"] }) {
  const { requests, quoted, accepted, completed } = funnel;
  const title = "From request to completed trip";
  if (requests === 0) {
    return (
      <ChartCard id="funnel-title" title={title}>
        <Nothing>No requests in the last 90 days.</Nothing>
      </ChartCard>
    );
  }
  const drops = [
    { text: "requests to quoted", lost: requests - quoted },
    { text: "quoted to accepted", lost: quoted - accepted },
    { text: "accepted to completed", lost: accepted - completed },
  ];
  const worst = drops.reduce((a, b) => (b.lost > a.lost ? b : a));
  const ends = `${percentOf(completed, requests)}% of requests end as completed trips.`;
  const drop = worst.lost > 0 ? ` The biggest drop is ${worst.text} (${worst.lost} lost).` : "";
  const steps: Step[] = [
    { name: "Requests", value: requests, note: "" },
    { name: "Quoted", value: quoted, note: `${percentOf(quoted, requests)}% of requests` },
    { name: "Accepted", value: accepted, note: `${percentOf(accepted, quoted)}% of quoted` },
    { name: "Paid", value: null, note: "Counts start with online payments" },
    { name: "Completed", value: completed, note: `${percentOf(completed, accepted)}% of accepted` },
  ];
  return (
    <ChartCard id="funnel-title" title={title} description={`${ends}${drop} Last 90 days.`}>
      <ol className="flex flex-col gap-2">
        {steps.map((step) => (
          <li
            key={step.name}
            className="grid grid-cols-[5.5rem_minmax(0,1fr)_7rem] items-center gap-3"
          >
            <span>{step.name}</span>
            <span
              className={cn(
                "mx-auto flex h-8 min-w-10 items-center justify-center rounded-md font-semibold tabular-nums",
                step.value === null ? "border border-dashed" : "bg-muted",
              )}
              style={{
                width: `${percentOf(step.value ?? 0, requests)}%`,
                backgroundColor: step.value ? goldFor(step.value, requests) : undefined,
              }}
            >
              {step.value ?? "—"}
            </span>
            <span className="text-sm text-muted-foreground">{step.note}</span>
          </li>
        ))}
      </ol>
    </ChartCard>
  );
}

const DAYS = [
  { short: "Mon", long: "Monday" },
  { short: "Tue", long: "Tuesday" },
  { short: "Wed", long: "Wednesday" },
  { short: "Thu", long: "Thursday" },
  { short: "Fri", long: "Friday" },
  { short: "Sat", long: "Saturday" },
  { short: "Sun", long: "Sunday" },
];
// The API's slots. The design stops at 23:00; the last one keeps late-night pickups in view.
const SLOTS = ["5–8", "8–11", "11–14", "14–17", "17–20", "20–23", "23–5"];
const slotText = (slot: string) => slot.replace("–", ":00 to ").concat(":00");

// Pickups by weekday and time of day, darker for more (design p.38).
export function PickupsCard({ pickups }: { pickups: TransportSummary["pickups"] }) {
  const title = "When pickups happen";
  const most = Math.max(0, ...pickups.flat());
  if (most === 0) {
    return (
      <ChartCard id="pickups-title" title={title}>
        <Nothing>No pickups in the last 90 days.</Nothing>
      </ChartCard>
    );
  }
  const day = pickups.findIndex((row) => row.includes(most));
  const slot = pickups[day]?.indexOf(most) ?? 0;
  const busiest = `${DAYS[day]?.long} ${slotText(SLOTS[slot] ?? "")}`;
  return (
    <ChartCard
      id="pickups-title"
      title={title}
      description={`${busiest} is the busiest window. Last 90 days.`}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-76 table-fixed border-separate border-spacing-1 text-center text-xs sm:text-sm tabular-nums">
          <thead>
            <tr>
              <td />
              {SLOTS.map((label) => (
                <th key={label} scope="col" className="font-normal text-muted-foreground">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pickups.map((row, index) => (
              <tr key={DAYS[index]?.short}>
                <th scope="row" className="pr-2 text-left font-normal text-muted-foreground">
                  {DAYS[index]?.short}
                </th>
                {row.map((value, slotIndex) => (
                  <td
                    key={SLOTS[slotIndex]}
                    className="h-8 rounded-sm bg-muted"
                    style={value > 0 ? { backgroundColor: goldFor(value, most) } : undefined}
                  >
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ChartCard>
  );
}

const weekParts = [
  { name: "Driver payable", swatch: "bg-chart-4" },
  { name: "Expenses", swatch: "bg-chart-2" },
  { name: "Estimated profit", swatch: "bg-chart-1" },
];

// Eight weeks of client charges and where they went (design p.38).
export function WeeksCard({ weeks }: { weeks: TransportSummary["weeks"] }) {
  const title = "Weekly transport revenue";
  const charge = weeks.reduce((sum, week) => sum + week.chargeMinor, 0);
  const profit = weeks.reduce((sum, week) => sum + week.profitMinor, 0);
  if (charge === 0) {
    return (
      <ChartCard id="weeks-title" title={title}>
        <Nothing>No trips in these eight weeks.</Nothing>
      </ChartCard>
    );
  }
  const missing = weeks.reduce((sum, week) => sum + week.missingPay, 0);
  const current = weeks.at(-1);
  const toDate = current ? ` The week of ${formatMonthDay(current.weekStart)} is to date.` : "";
  return (
    <ChartCard
      id="weeks-title"
      title={title}
      description={`Estimated profit is ${marginPercent(profit, charge)}% of client charges over these weeks.${toDate}`}
    >
      <div className="flex flex-col gap-3">
        <WeekBars
          data={weeks.map((week) => ({ ...week, label: formatMonthDay(week.weekStart) }))}
        />
        <ul className="flex flex-wrap gap-4 text-sm text-muted-foreground">
          {weekParts.map((part) => (
            <li key={part.name} className="flex items-center gap-2">
              <span aria-hidden="true" className={cn("size-2.5 rounded-sm", part.swatch)} />
              {part.name}
            </li>
          ))}
          <li className="max-sm:hidden">Client charge above each bar</li>
        </ul>
        {missing > 0 && (
          <p className="text-sm text-warning">
            {`${tripsWithoutPay(missing)}, so this profit will drop.`}
          </p>
        )}
        {/* The chart's numbers, for screen readers. A table ignores sr-only's width, so it needs the
            div, or the page scrolls sideways on phones. */}
        <div className="sr-only">
          <table>
            <caption>{title}</caption>
            <thead>
              <tr>
                <th scope="col">Week of</th>
                <th scope="col">Client charges</th>
                <th scope="col">Driver payable</th>
                <th scope="col">Expenses</th>
                <th scope="col">Estimated profit</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr key={week.weekStart}>
                  <th scope="row">{formatMonthDay(week.weekStart)}</th>
                  <td>{formatMoney(week.chargeMinor, "USD")}</td>
                  <td>{formatMoney(week.driverPayableMinor, "USD")}</td>
                  <td>{formatMoney(week.expensesMinor, "USD")}</td>
                  <td>{formatMoney(week.profitMinor, "USD")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </ChartCard>
  );
}

const SHOWN_LEGS = 4;

// The next day that has unfinished legs (design p.38).
export function NextLegsCard({ nextDay }: { nextDay: TransportSummary["nextDay"] }) {
  if (!nextDay) {
    return (
      <ChartCard id="next-legs-title" title="Next legs">
        <Nothing>No legs ahead. Accepted quotes add them.</Nothing>
      </ChartCard>
    );
  }
  const hidden = nextDay.legs.length - SHOWN_LEGS;
  return (
    <ChartCard
      id="next-legs-title"
      title={`Next legs, ${formatShortDay(nextDay.date)}`}
      action={
        <Link
          to="/admin/transport/assignment"
          search={{ date: nextDay.date }}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Assign
        </Link>
      }
    >
      <ul className="divide-y">
        {nextDay.legs.slice(0, SHOWN_LEGS).map((leg) => (
          <li key={leg.id} className="flex gap-3 py-3">
            <span className="w-18 shrink-0 font-medium tabular-nums">
              {formatTime(leg.pickupTime)}
            </span>
            <div className="min-w-0 flex-1 wrap-anywhere">
              {/* The driver sits at the right, and drops below the guest when names are long. */}
              <div className="flex flex-wrap justify-between gap-x-3">
                <span className="font-medium">{leg.guestName}</span>
                {leg.driver ? (
                  <span className="text-sm text-muted-foreground">{leg.driver.name}</span>
                ) : (
                  <Badge variant="destructive">Unassigned</Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {leg.pickup} → {leg.dropoff}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {hidden > 0 && <p className="pt-3 text-sm text-muted-foreground">{hidden} more</p>}
    </ChartCard>
  );
}
