import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleAlertIcon, InfoIcon } from "lucide-react";
import { useRef, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { InternalBadge } from "@/components/internal-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { UnsavedChanges } from "@/components/unsaved-changes";
import { client, type FieldErrors, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { todayInNassau } from "@/lib/format";
import { formatMoney, parseMoney, toMoneyInput } from "@/lib/money";
import { AttachmentsSection } from "./attachments-section";
import { marginPercent, tripFigures } from "./costs";
import { ExpensesSection } from "./expenses-section";
import { legLabel } from "./labels";
import { refreshTransport } from "./queries";
import { type Transfer, type TransferLeg, transferQuery } from "./trip-queries";

// $100,000.00, the API's limit.
const MAX_PAYABLE_MINOR = 10_000_000;

type Draft = {
  // What is typed for each leg, by leg id. Empty means not entered.
  payables: Record<string, string>;
  completedOn: string;
  notes: string;
};

const payableText = (leg: TransferLeg) =>
  leg.driverPayableMinor === null ? "" : toMoneyInput(leg.driverPayableMinor);

const startingDraft = (transfer: Transfer): Draft => ({
  payables: Object.fromEntries(transfer.legs.map((leg) => [leg.id, payableText(leg)])),
  completedOn: transfer.completedOn ?? todayInNassau(),
  notes: transfer.completionNotes ?? "",
});

// Everything this form edits, as saved. Adding an expense or a file changes the transfer but not
// this, so it never disturbs what staff have typed.
const savedState = (transfer: Transfer) =>
  JSON.stringify([
    transfer.status,
    transfer.completedOn,
    transfer.completionNotes,
    transfer.legs.map((leg) => [leg.id, leg.version]),
  ]);

type Payable = { legId: string; version: number; amountMinor: number | null };

// The payables that differ from what is saved. An unreadable amount is a problem on its field.
function changedPayables(transfer: Transfer, draft: Draft) {
  const problems: FieldErrors = {};
  const payables: Payable[] = [];
  for (const leg of transfer.legs) {
    const text = (draft.payables[leg.id] ?? "").trim();
    const amountMinor = text === "" ? null : parseMoney(text);
    if (text !== "" && amountMinor === null) {
      problems[`payable.${leg.id}`] = ["Enter the driver's pay in dollars, like 35.00."];
    } else if (amountMinor !== null && amountMinor > MAX_PAYABLE_MINOR) {
      problems[`payable.${leg.id}`] = ["Keep the driver's pay at $100,000.00 or less."];
    } else if (amountMinor !== leg.driverPayableMinor) {
      payables.push({ legId: leg.id, version: leg.version, amountMinor });
    }
  }
  return { problems, payables };
}

// A35 Expenses and completion (design p.45).
export function CostsForm({ transfer }: { transfer: Transfer }) {
  const queryClient = useQueryClient();
  const fieldsRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(() => startingDraft(transfer));
  // The transfer as it was when this draft started. Changes are measured against it.
  const [base, setBase] = useState(transfer);
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);

  const completed = transfer.status === "completed";
  const editable = transfer.status !== "cancelled";
  const { problems, payables } = changedPayables(base, draft);
  const notesChanged = draft.notes.trim() !== (base.completionNotes ?? "");
  // Until the trip is completed the date is only a suggestion, so it isn't an unsaved change.
  const dateChanged = base.status === "completed" && draft.completedOn !== base.completedOn;
  const changed =
    payables.length > 0 || Object.keys(problems).length > 0 || notesChanged || dateChanged;

  const startOver = (latest: Transfer) => {
    setDraft(startingDraft(latest));
    setBase(latest);
  };

  const mutation = useMutation({
    mutationFn: async (intent: "save" | "complete") => {
      if (Object.keys(problems).length > 0) throw validationError(problems);
      const param = { id: transfer.id };
      const notes = notesChanged ? { completionNotes: draft.notes } : {};
      const { version } = transfer;
      if (intent === "complete") {
        const json = {
          version,
          completedOn: draft.completedOn,
          driverPayables: payables,
          ...notes,
        };
        return (await readJson(client.transport.bookings[":id"].complete.$post({ param, json })))
          .data;
      }
      const json = {
        version,
        ...(payables.length > 0 ? { driverPayables: payables } : {}),
        ...notes,
        ...(dateChanged ? { completedOn: draft.completedOn } : {}),
      };
      return (await readJson(client.transport.bookings[":id"].$patch({ param, json }))).data;
    },
    onSuccess: async (saved, intent) => {
      await refreshTransport(queryClient);
      startOver(saved);
      toast.add({
        type: "success",
        title:
          intent === "complete"
            ? "Trip completed."
            : completed
              ? "Changes saved."
              : "Costs saved. The trip stays open until you mark it completed.",
      });
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  // Someone else changed what this form edits. Not while this form's own save is finishing. With
  // nothing typed, follow the new values; otherwise say so (below).
  const outdated = !mutation.isPending && savedState(base) !== savedState(transfer);
  if (outdated && !changed) startOver(transfer);
  useFocusFirstInvalid(fieldsRef, mutation.error);
  const submit = (intent: "save" | "complete") => {
    if (saving.current) return;
    saving.current = true;
    mutation.mutate(intent);
  };
  const busy = (intent: "save" | "complete") => mutation.isPending && mutation.variables === intent;
  const error = (name: string) => fieldError(mutation.error, name);
  const loadTheirs = async () => {
    const latest = await queryClient.fetchQuery({ ...transferQuery(transfer.id), staleTime: 0 });
    mutation.reset();
    startOver(latest);
  };

  const figures = tripFigures(
    transfer.chargeMinor,
    transfer.legs.map((leg) => ({
      status: leg.status,
      driverPayableMinor: parseMoney(draft.payables[leg.id] ?? ""),
    })),
    transfer.expenses.map((expense) => expense.amountMinor),
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
      <Card>
        <CardHeader>
          <CardTitle>Costs and completion</CardTitle>
        </CardHeader>
        {/* No <form>: React sends the expense dialog's submit event up through its parents, so an
            outer form would save as well. */}
        <CardContent ref={fieldsRef} className="flex flex-col gap-6">
          {!editable && (
            <Alert>
              <InfoIcon />
              <AlertDescription>
                {`This transfer was cancelled: ${transfer.cancelReason}`}
              </AlertDescription>
            </Alert>
          )}
          {outdated && changed ? (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertTitle>Someone else changed this trip while you were editing.</AlertTitle>
              <AlertDescription className="flex flex-col items-start">
                <p>Load their changes, then make yours again.</p>
                <Button variant="outline" size="sm" onClick={() => startOver(transfer)}>
                  Load their changes
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <FormAlert
              error={mutation.error}
              conflict={{ subject: "trip", onReload: loadTheirs }}
            />
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="client-charge">Client charge</FieldLabel>
              <InputGroup className="bg-muted">
                <InputGroupAddon>
                  <InputGroupText>{transfer.currency}</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  id="client-charge"
                  readOnly
                  value={toMoneyInput(transfer.chargeMinor)}
                />
              </InputGroup>
              <FieldDescription>From the accepted quote.</FieldDescription>
            </Field>
          </div>
          <fieldset>
            <legend className="mb-3 font-semibold">Driver payable</legend>
            <div className="grid gap-5 sm:grid-cols-2">
              {transfer.legs.map((leg) => (
                <PayableField
                  key={leg.id}
                  leg={leg}
                  label={legLabel(leg.direction, transfer.legs.length)}
                  currency={transfer.currency}
                  value={draft.payables[leg.id] ?? ""}
                  error={error(`payable.${leg.id}`)}
                  disabled={!editable}
                  onChange={(text) =>
                    setDraft((previous) => ({
                      ...previous,
                      payables: { ...previous.payables, [leg.id]: text },
                    }))
                  }
                />
              ))}
            </div>
          </fieldset>
          <ExpensesSection transfer={transfer} editable={editable} />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field data-invalid={Boolean(error("completedOn"))}>
              <FieldLabel htmlFor="completed-on">Completed on</FieldLabel>
              {editable ? (
                <DatePicker
                  id="completed-on"
                  value={draft.completedOn}
                  onChange={(completedOn) => setDraft((previous) => ({ ...previous, completedOn }))}
                  max={todayInNassau()}
                  aria-invalid={Boolean(error("completedOn"))}
                />
              ) : (
                <p id="completed-on">Not completed</p>
              )}
              {error("completedOn") ? (
                <FieldError>{error("completedOn")}</FieldError>
              ) : (
                editable &&
                !completed && (
                  <FieldDescription>Saved when you mark the trip completed.</FieldDescription>
                )
              )}
            </Field>
            <AttachmentsSection transfer={transfer} editable={editable} />
          </div>
          <Field data-invalid={Boolean(error("completionNotes"))}>
            <FieldLabel htmlFor="completion-notes">Completion notes</FieldLabel>
            <Textarea
              id="completion-notes"
              maxLength={2000}
              disabled={!editable}
              value={draft.notes}
              onChange={(event) =>
                setDraft((previous) => ({ ...previous, notes: event.target.value }))
              }
              aria-invalid={Boolean(error("completionNotes"))}
            />
            <FieldError>{error("completionNotes")}</FieldError>
          </Field>
        </CardContent>
        {editable && (
          <CardFooter className="flex-wrap justify-end gap-2 border-t">
            {completed && !changed && <ReopenButton transfer={transfer} />}
            <Button
              variant={completed ? "default" : "outline"}
              disabled={!changed || outdated || mutation.isPending}
              onClick={() => submit("save")}
            >
              {busy("save") && <Spinner data-icon="inline-start" />}
              Save
            </Button>
            {!completed && (
              <Button
                disabled={(outdated && changed) || mutation.isPending}
                onClick={() => submit("complete")}
              >
                {busy("complete") && <Spinner data-icon="inline-start" />}
                Mark completed
              </Button>
            )}
          </CardFooter>
        )}
      </Card>
      <ProfitCard transfer={transfer} figures={figures} />
      <UnsavedChanges when={editable && changed} />
    </div>
  );
}

type PayableFieldProps = {
  leg: TransferLeg;
  // "Arrival", "Return" or "Departure".
  label: string;
  currency: string;
  value: string;
  error: string | undefined;
  disabled: boolean;
  onChange: (text: string) => void;
};

function PayableField({
  leg,
  label,
  currency,
  value,
  error,
  disabled,
  onChange,
}: PayableFieldProps) {
  if (!leg.driver) {
    return (
      <div className="flex flex-col gap-1">
        <p className="font-medium">{label}</p>
        {leg.status === "cancelled" ? (
          <p className="text-muted-foreground">Cancelled</p>
        ) : (
          <Link
            to="/admin/transport/assignment"
            search={{ date: leg.serviceDate }}
            className="w-fit font-medium underline underline-offset-4"
          >
            Assign a driver first
          </Link>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }
  const id = `payable-${leg.id}`;
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{`${label} · ${leg.driver.name}`}</FieldLabel>
      <InputGroup>
        <InputGroupAddon>
          <InputGroupText>{currency}</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          id={id}
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
        />
      </InputGroup>
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        leg.status === "cancelled" &&
        !disabled && (
          <FieldDescription>Cancelled. Fill this in only if the driver is owed.</FieldDescription>
        )
      )}
    </Field>
  );
}

function ReopenButton({ transfer }: { transfer: Transfer }) {
  const queryClient = useQueryClient();
  return (
    <ConfirmButton
      variant="ghost"
      title="Reopen this trip?"
      description="It goes back to In progress and its completed date is cleared. Its legs stay done."
      confirm="Reopen"
      action={() =>
        readJson(
          client.transport.bookings[":id"].reopen.$post({
            param: { id: transfer.id },
            json: { version: transfer.version },
          }),
        )
      }
      refresh={() => refreshTransport(queryClient)}
      failure="The trip wasn't reopened"
    >
      Reopen trip
    </ConfirmButton>
  );
}

type ProfitCardProps = { transfer: Transfer; figures: ReturnType<typeof tripFigures> };

function ProfitCard({ transfer, figures }: ProfitCardProps) {
  const money = (minor: number) => formatMoney(minor, transfer.currency);
  // A zero cost shows as "$0.00", not "−$0.00".
  const cost = (minor: number) => money(minor === 0 ? 0 : -minor);
  const missing = figures.missingPayables;
  return (
    <Card role="region" aria-labelledby="profit-title">
      <CardHeader>
        <CardTitle id="profit-title">Estimated profit</CardTitle>
        <CardAction>
          <InternalBadge />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-2 tabular-nums">
          <dt className="text-muted-foreground">Client charge</dt>
          <dd className="text-right">{money(transfer.chargeMinor)}</dd>
          <dt className="text-muted-foreground">Driver payable</dt>
          <dd className="text-right">{cost(figures.driverPayableMinor)}</dd>
          <dt className="text-muted-foreground">Expenses</dt>
          <dd className="text-right">{cost(figures.expensesMinor)}</dd>
          <dt className="border-t pt-2 font-semibold">Profit</dt>
          <dd className="border-t pt-2 text-right font-semibold">{money(figures.profitMinor)}</dd>
        </dl>
        {missing > 0 && (
          <p className="text-sm text-warning">
            {`Driver payable is missing for ${missing} ${missing === 1 ? "leg" : "legs"}, so this will drop.`}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          {`${marginPercent(figures.profitMinor, transfer.chargeMinor)}% margin. Collected cash isn't part of this estimate.`}
        </p>
      </CardContent>
    </Card>
  );
}
