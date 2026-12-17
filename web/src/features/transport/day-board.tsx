import { useMutation, useQueryClient } from "@tanstack/react-query";
import { TriangleAlertIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { UnsavedChanges } from "@/components/unsaved-changes";
import { ApiError, client, expectOk, fieldError } from "@/lib/api";
import { formatTime, initials } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { freeDriver, minutesBetween, overlapsOn, type PlannedLeg } from "./day-plan";
import { endTimeOf, legWindow } from "./overlap";
import { refreshTransport } from "./queries";
import type { DayLeg, TransportDay } from "./trip-queries";

// What staff chose for one leg. `end` is the text of the time field.
type Choice = {
  // The leg's version when staff started changing it. A background refresh can bring someone
  // else's newer version; saving with this one is then refused instead of overwriting theirs.
  version: number;
  driverId: string | null;
  end: string;
  note: string;
  confirm: boolean;
};

const savedChoice = (leg: DayLeg): Choice => ({
  version: leg.version,
  driverId: leg.driver?.id ?? null,
  end: endTimeOf(leg),
  note: leg.note ?? "",
  confirm: false,
});

// An unreadable end time gives null here and an error on the row.
const chosenMinutes = (leg: DayLeg, choice: Choice) => minutesBetween(leg.pickupTime, choice.end);

const isMoved = (leg: DayLeg, choice: Choice) =>
  choice.driverId !== (leg.driver?.id ?? null) ||
  chosenMinutes(leg, choice) !== leg.durationMinutes;

const isChanged = (leg: DayLeg, choice: Choice) =>
  isMoved(leg, choice) || choice.note.trim() !== (leg.note ?? "");

const toPlanned = (leg: DayLeg, choice: Choice): PlannedLeg => ({
  id: leg.id,
  serviceDate: leg.serviceDate,
  pickupTime: leg.pickupTime,
  durationMinutes: chosenMinutes(leg, choice) ?? leg.durationMinutes,
  driverId: choice.driverId,
  guestName: leg.guestName,
  reference: leg.reference,
  finished: leg.status === "completed",
  moved: isMoved(leg, choice),
});

// One day's legs with a driver choice each (design p.44). The page gives it `key={date}`, so
// another day starts with no choices.
export function DayBoard({ day }: { day: TransportDay }) {
  const queryClient = useQueryClient();
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);

  const rows = day.legs.map((leg) => ({ leg, choice: choices[leg.id] ?? savedChoice(leg) }));
  const plan = rows.map(({ leg, choice }) => toPlanned(leg, choice));
  const overlaps = overlapsOn(plan);
  const changed = rows.filter(({ leg, choice }) => isChanged(leg, choice));

  const mutation = useMutation({
    mutationFn: async () => {
      const legs = changed.map(({ leg, choice }) => {
        const durationMinutes = chosenMinutes(leg, choice);
        if (durationMinutes === null) {
          throw new ApiError(422, "VALIDATION_FAILED", "Fix the end times marked below first.");
        }
        return {
          id: leg.id,
          version: choice.version,
          driverId: choice.driverId,
          durationMinutes,
          note: choice.note,
          confirmOverlap: choice.confirm,
        };
      });
      if (legs.some((leg) => overlaps.has(leg.id) && !leg.confirmOverlap)) {
        throw new ApiError(409, "DRIVER_OVERLAP", "Change or confirm the flagged legs first.");
      }
      await expectOk(client.transport.assignments.$post({ json: { legs } }));
    },
    onSuccess: async () => {
      await refreshTransport(queryClient);
      setChoices({});
      toast.add({ type: "success", title: "Assignments saved. Let the drivers know." });
    },
    onSettled: () => {
      saving.current = false;
    },
  });

  const loadLatest = async () => {
    await refreshTransport(queryClient);
    setChoices({});
    mutation.reset();
  };
  const change = (leg: DayLeg, patch: Partial<Choice>) => {
    setChoices((previous) => ({
      ...previous,
      [leg.id]: { ...(previous[leg.id] ?? savedChoice(leg)), ...patch },
    }));
    // The last save's messages are about the old driver and times.
    if ("driverId" in patch || "end" in patch) mutation.reset();
  };
  const refusedForOverlap =
    mutation.error instanceof ApiError && mutation.error.code === "DRIVER_OVERLAP";

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_288px] xl:items-start">
      <Card className="gap-0 py-0">
        {mutation.error && (
          <div className="px-4 pt-4 md:px-6">
            <FormAlert error={mutation.error} conflict={{ subject: "day", onReload: loadLatest }} />
          </div>
        )}
        <ul aria-label="Legs" className="divide-y">
          {rows.map(({ leg, choice }) => (
            <LegRow
              key={leg.id}
              leg={leg}
              choice={choice}
              plan={plan}
              overlap={overlaps.get(leg.id)}
              problem={fieldError(mutation.error, leg.id)}
              problemIsOverlap={refusedForOverlap}
              drivers={day.drivers}
              onChange={(patch) => change(leg, patch)}
            />
          ))}
        </ul>
        <div className="flex justify-end border-t px-4 py-4 md:px-6">
          <Button
            disabled={changed.length === 0 || mutation.isPending}
            onClick={() => {
              if (saving.current) return;
              saving.current = true;
              mutation.mutate();
            }}
          >
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            Save assignments
          </Button>
        </div>
      </Card>
      <DriversThatDay plan={plan} drivers={day.drivers} />
      <UnsavedChanges when={changed.length > 0} />
    </div>
  );
}

// "busy until 2:20 PM" when the other ride starts first, "busy from 2:10 PM" when it doesn't.
function overlapText(driverName: string, leg: PlannedLeg, other: PlannedLeg) {
  const when =
    legWindow(other).start <= legWindow(leg).start
      ? `until ${formatTime(endTimeOf(other))}`
      : `from ${formatTime(other.pickupTime)}`;
  return `${driverName} is busy ${when} with ${other.guestName} (${other.reference}).`;
}

type LegRowProps = {
  leg: DayLeg;
  choice: Choice;
  plan: PlannedLeg[];
  overlap: PlannedLeg | undefined;
  // Why the API refused this leg.
  problem: string | undefined;
  // An overlap can be confirmed. Any other problem needs a different choice.
  problemIsOverlap: boolean;
  drivers: TransportDay["drivers"];
  onChange: (patch: Partial<Choice>) => void;
};

function LegRow({
  leg,
  choice,
  plan,
  overlap,
  problem,
  problemIsOverlap,
  drivers,
  onChange,
}: LegRowProps) {
  const id = useId();
  const [addingNote, setAddingNote] = useState(false);
  const about = `${leg.guestName}, ${formatTime(leg.pickupTime)}`;
  const details = (
    <div className="min-w-0 flex-1 basis-40">
      <p>
        <span className="font-medium">{leg.guestName}</span>{" "}
        <span className="text-muted-foreground">
          · {leg.reference} · {leg.passengers} pax
        </span>
      </p>
      <p className="break-words text-muted-foreground">
        {leg.pickup} → {leg.dropoff}
      </p>
    </div>
  );

  if (leg.status === "completed") {
    return (
      <li className="flex flex-wrap items-start gap-4 px-4 py-4 md:px-6">
        <p className="w-40 font-medium tabular-nums">{formatTime(leg.pickupTime)}</p>
        {details}
        <p className="flex items-center gap-2 sm:w-52">
          {leg.driver?.name}
          <Badge variant="success">Done</Badge>
        </p>
      </li>
    );
  }

  // A driver made inactive later still shows on the leg they already have.
  const choosable =
    leg.driver && !drivers.some((driver) => driver.id === leg.driver?.id)
      ? [...drivers, leg.driver]
      : drivers;
  const items = [
    { label: "Unassigned", value: "none" },
    ...choosable.map((driver) => ({ label: driver.name, value: driver.id })),
  ];
  const driverName = choosable.find((driver) => driver.id === choice.driverId)?.name ?? "";
  const badEnd = chosenMinutes(leg, choice) === null;
  const planned = toPlanned(leg, choice);
  const suggestion = overlap ? freeDriver(planned, plan, drivers) : undefined;
  const overlapMessage = overlap
    ? overlapText(driverName, planned, overlap)
    : problemIsOverlap
      ? problem
      : undefined;
  const refusal = problemIsOverlap ? undefined : problem;
  const clearedPay =
    leg.driver && leg.driverPayableMinor !== null && choice.driverId !== leg.driver.id
      ? `Saving clears ${leg.driver.name}'s pay of ${formatMoney(leg.driverPayableMinor, "USD")} for this leg.`
      : null;

  return (
    <li className="flex flex-col gap-3 px-4 py-4 md:px-6">
      <div className="flex flex-wrap items-start gap-4">
        <div className="w-40">
          <p className="font-medium tabular-nums">{formatTime(leg.pickupTime)}</p>
          <div className="mt-1 flex items-center gap-2">
            <span aria-hidden="true" className="text-sm text-muted-foreground">
              to
            </span>
            <Input
              type="time"
              aria-label={`Expected end for ${about}`}
              className="h-8 px-2"
              value={choice.end}
              onChange={(event) => onChange({ end: event.target.value, confirm: false })}
              aria-invalid={badEnd}
              aria-describedby={badEnd ? `${id}-end` : undefined}
            />
          </div>
        </div>
        {details}
        <div className="w-full sm:w-52">
          <Select
            items={items}
            value={choice.driverId ?? "none"}
            onValueChange={(value) =>
              onChange({ driverId: value === "none" ? null : value, confirm: false })
            }
          >
            <SelectTrigger
              aria-label={`Driver for ${about}`}
              aria-invalid={Boolean(refusal) || (Boolean(overlapMessage) && !choice.confirm)}
              aria-describedby={refusal ? `${id}-refusal` : undefined}
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>
      {refusal && (
        <p id={`${id}-refusal`} role="alert" className="text-sm text-destructive">
          {refusal}
        </p>
      )}
      {badEnd && (
        <p id={`${id}-end`} className="text-sm text-destructive">
          Set an end time 15 minutes to 12 hours after the pickup.
        </p>
      )}
      {overlapMessage && (
        <Alert variant="warning" role="status">
          <TriangleAlertIcon />
          <AlertDescription className="flex flex-col gap-2">
            <p>
              <span className="font-medium">{overlapMessage}</span>{" "}
              <span>
                {suggestion
                  ? `Choose ${suggestion.name}, who is free then, or confirm the overlap.`
                  : "Choose another driver, or confirm the overlap."}
              </span>
            </p>
            <div className="flex items-center gap-2">
              <Checkbox
                id={`${id}-confirm`}
                checked={choice.confirm}
                onCheckedChange={(confirm) => onChange({ confirm })}
              />
              <Label htmlFor={`${id}-confirm`}>Assign anyway</Label>
            </div>
          </AlertDescription>
        </Alert>
      )}
      {clearedPay && <p className="text-sm text-warning">{clearedPay}</p>}
      {addingNote || leg.note || choice.note ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-note`} className="text-sm">
            Note for {about}
          </Label>
          <Textarea
            id={`${id}-note`}
            maxLength={500}
            value={choice.note}
            onChange={(event) => onChange({ note: event.target.value })}
          />
        </div>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3 w-fit"
          aria-label={`Add note for ${about}`}
          onClick={() => setAddingNote(true)}
        >
          Add note
        </Button>
      )}
    </li>
  );
}

type DriversThatDayProps = { plan: PlannedLeg[]; drivers: TransportDay["drivers"] };

function DriversThatDay({ plan, drivers }: DriversThatDayProps) {
  return (
    <Card role="region" aria-labelledby="day-drivers-title">
      <CardHeader>
        <CardTitle id="day-drivers-title">Drivers that day</CardTitle>
        <CardDescription>Assignment is manual. There is no automatic dispatch.</CardDescription>
      </CardHeader>
      <CardContent>
        {drivers.length === 0 ? (
          <p className="text-muted-foreground">No active drivers yet.</p>
        ) : (
          <ul className="divide-y">
            {drivers.map((driver) => {
              const legs = plan.filter((leg) => leg.driverId === driver.id);
              return (
                <li key={driver.id} className="flex justify-between gap-4 py-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <Avatar aria-hidden="true">
                      <AvatarFallback>{initials(driver.name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="font-medium">{driver.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {driver.vehicle ?? "No vehicle given"}
                      </p>
                      {legs.map((leg) => (
                        <p key={leg.id} className="text-sm tabular-nums">
                          {`${formatTime(leg.pickupTime)} to ${formatTime(endTimeOf(leg))}`}
                        </p>
                      ))}
                    </div>
                  </div>
                  <p
                    className={cn("shrink-0 text-sm", legs.length === 0 && "text-muted-foreground")}
                  >
                    {legs.length === 0
                      ? "Free"
                      : `${legs.length} ${legs.length === 1 ? "leg" : "legs"}`}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
