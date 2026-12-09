import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { InfoIcon } from "lucide-react";
import { Fragment, useRef, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ApiError, client, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { formatCalendarDate, formatTime, todayInNassau } from "@/lib/format";
import { formatMoney, parseMoney, toMoneyInput } from "@/lib/money";
import { legLabel } from "./labels";
import {
  type LegDirection,
  legsFor,
  refreshTransport,
  type TransportQuote,
  type TransportRequestDetail,
  transportRequestQuery,
} from "./queries";

type SendMethod = "email" | "link";
type LegInput = {
  direction: LegDirection;
  serviceDate: string;
  pickupTime: string;
  pickup: string;
  dropoff: string;
};
type LegField = Exclude<keyof LegInput, "direction">;
type QuoteInput = {
  legs: LegInput[];
  charge: string;
  validUntil: string;
  noteToGuest: string;
  sendBy: SendMethod;
};
type Intent = "draft" | "send";
type SaveResult = { intent: Intent; quote: TransportQuote; link: string | null };

const sendOptions = [
  { value: "email", label: "Email" },
  { value: "link", label: "Copy link" },
] as const satisfies readonly { value: SendMethod; label: string }[];

// A new leg starts from what the guest asked for. Staff choose the pickup time, because the
// guest gave a flight time.
function startingLeg(request: TransportRequestDetail, direction: LegDirection): LegInput {
  if (direction === "arrival") {
    return {
      direction,
      serviceDate: request.arrival?.date ?? "",
      pickupTime: "",
      pickup: request.pickup,
      dropoff: request.dropoff,
    };
  }
  // On a round trip the return runs the other way.
  const roundTrip = request.transferType === "round_trip";
  return {
    direction,
    serviceDate: request.departure?.date ?? "",
    pickupTime: "",
    pickup: roundTrip ? request.dropoff : request.pickup,
    dropoff: roundTrip ? request.pickup : request.dropoff,
  };
}

function startingInput(request: TransportRequestDetail): QuoteInput {
  const { quote } = request;
  if (quote) {
    return {
      legs: quote.legs.map((leg) => ({ ...leg })),
      charge: toMoneyInput(quote.chargeMinor),
      validUntil: quote.validUntil,
      noteToGuest: quote.noteToGuest ?? "",
      sendBy: quote.sentMethod ?? "email",
    };
  }
  return {
    legs: legsFor(request.transferType).map((direction) => startingLeg(request, direction)),
    charge: "",
    validUntil: "",
    noteToGuest: "",
    sendBy: "email",
  };
}

function toQuoteBody(input: QuoteInput) {
  const chargeMinor = parseMoney(input.charge);
  if (chargeMinor === null) {
    throw validationError({ chargeMinor: ["Enter the charge in dollars, like 170.00."] });
  }
  return {
    chargeMinor,
    currency: "USD" as const,
    validUntil: input.validUntil,
    noteToGuest: input.noteToGuest,
    legs: input.legs,
  };
}

// The quote saved but the send step failed. Staff must know the guest has nothing yet.
function notSent(error: unknown) {
  if (!(error instanceof ApiError)) return error;
  return new ApiError(
    error.status,
    error.code,
    `Saved as a draft, but not sent. ${error.message}`,
    error.fieldErrors,
  );
}

// A31 Create/edit quote (design p.41, without the vehicle or a charge per leg).
export function QuoteForm({ request }: { request: TransportRequestDetail }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);
  const [input, setInput] = useState(() => startingInput(request));
  const [link, setLink] = useState<string | null>(null);
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const sending = useRef(false);
  const { quote } = request;
  const today = todayInNassau();
  const backToRequest = () => navigate({ to: "/admin/transport", search: { request: request.id } });

  const mutation = useMutation({
    mutationFn: async (intent: Intent): Promise<SaveResult> => {
      const body = toQuoteBody(input);
      const saved = quote
        ? await readJson(
            client.transport.quotes[":id"].$patch({
              param: { id: quote.id },
              json: { ...body, version: quote.version },
            }),
          )
        : await readJson(
            client.transport.quotes.$post({ json: { ...body, requestId: request.id } }),
          );
      if (intent === "draft") return { intent, quote: saved.data, link: null };
      const sent = await readJson(
        client.transport.quotes[":id"].send.$post({
          param: { id: saved.data.id },
          json: { method: input.sendBy, version: saved.data.version },
        }),
      ).catch((error: unknown) => {
        throw notSent(error);
      });
      return { intent, quote: sent.data, link: sent.link };
    },
    onSuccess: async (result) => {
      await refreshTransport(queryClient);
      if (result.intent === "draft") {
        toast.add({
          type: "success",
          title: "Quote saved as a draft. The guest sees nothing until you send it.",
        });
        return;
      }
      if (result.link) {
        setLink(result.link);
        return;
      }
      toast.add({ type: "success", title: `Quote emailed to ${request.guestName}.` });
      backToRequest();
    },
    // A send that failed after saving still changed the quote, so load its new version.
    onError: () => refreshTransport(queryClient),
    onSettled: () => {
      sending.current = false;
    },
  });
  const submit = (intent: Intent) => {
    if (sending.current) return;
    sending.current = true;
    mutation.mutate(intent);
  };
  useFocusFirstInvalid(formRef, mutation.error);

  // After a lost race: load the other person's version into the form.
  const loadLatest = async () => {
    const latest = await queryClient.fetchQuery({
      ...transportRequestQuery(request.id),
      staleTime: 0,
    });
    setInput(startingInput(latest));
    mutation.reset();
  };
  const error = (name: string) => fieldError(mutation.error, name);
  const updateLeg = (index: number, patch: Partial<LegInput>) =>
    setInput((previous) => ({
      ...previous,
      legs: previous.legs.map((leg, i) => (i === index ? { ...leg, ...patch } : leg)),
    }));
  const busy = (intent: Intent) => mutation.isPending && mutation.variables === intent;
  const linkLive = quote?.status === "sent" || quote?.status === "expired";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div className="flex flex-col gap-4">
        {/* Above the form, not inside its card, so staff read it before they change anything. */}
        {linkLive && (
          <Alert>
            <InfoIcon />
            <AlertDescription>
              The guest's current link will stop working. Send the quote again after saving.
            </AlertDescription>
          </Alert>
        )}
        <Card>
          <form
            ref={formRef}
            noValidate
            className="flex flex-col gap-6"
            onSubmit={(event) => {
              event.preventDefault();
              submit("send");
            }}
          >
            <CardHeader>
              <CardTitle>Quote</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-6">
              <FormAlert
                error={mutation.error}
                conflict={{ subject: "quote", onReload: loadLatest }}
              />
              {input.legs.map((leg, index) => (
                <LegFields
                  key={leg.direction}
                  leg={leg}
                  legCount={input.legs.length}
                  today={today}
                  error={(field) => error(`legs.${index}.${field}`)}
                  onChange={(patch) => updateLeg(index, patch)}
                />
              ))}
              <div className="grid gap-5 sm:grid-cols-2">
                <Field data-invalid={Boolean(error("chargeMinor"))}>
                  <FieldLabel htmlFor="charge">Client charge</FieldLabel>
                  <InputGroup>
                    <InputGroupAddon>
                      <InputGroupText>USD</InputGroupText>
                    </InputGroupAddon>
                    <InputGroupInput
                      id="charge"
                      inputMode="decimal"
                      autoComplete="off"
                      value={input.charge}
                      onChange={(event) =>
                        setInput((previous) => ({ ...previous, charge: event.target.value }))
                      }
                      aria-invalid={Boolean(error("chargeMinor"))}
                    />
                  </InputGroup>
                  {error("chargeMinor") ? (
                    <FieldError>{error("chargeMinor")}</FieldError>
                  ) : (
                    <FieldDescription>For the whole transfer.</FieldDescription>
                  )}
                </Field>
                <Field data-invalid={Boolean(error("validUntil"))}>
                  <FieldLabel htmlFor="valid-until">Quote valid until</FieldLabel>
                  <DatePicker
                    id="valid-until"
                    value={input.validUntil}
                    onChange={(validUntil) => setInput((previous) => ({ ...previous, validUntil }))}
                    min={today}
                    aria-invalid={Boolean(error("validUntil"))}
                  />
                  {error("validUntil") ? (
                    <FieldError>{error("validUntil")}</FieldError>
                  ) : (
                    <FieldDescription>The link stops working after this day.</FieldDescription>
                  )}
                </Field>
              </div>
              <RadioChoices
                legend="Send by"
                name="sendBy"
                options={sendOptions}
                defaultValue={input.sendBy}
                onChange={(sendBy) => setInput((previous) => ({ ...previous, sendBy }))}
              />
              <Field data-invalid={Boolean(error("noteToGuest"))}>
                <FieldLabel htmlFor="note-to-guest">Note to guest</FieldLabel>
                <Textarea
                  id="note-to-guest"
                  maxLength={2000}
                  value={input.noteToGuest}
                  onChange={(event) =>
                    setInput((previous) => ({ ...previous, noteToGuest: event.target.value }))
                  }
                  aria-invalid={Boolean(error("noteToGuest"))}
                />
                {error("noteToGuest") ? (
                  <FieldError>{error("noteToGuest")}</FieldError>
                ) : (
                  <FieldDescription>The guest sees this on the quote.</FieldDescription>
                )}
              </Field>
            </CardContent>
            <CardFooter className="justify-end gap-2 border-t">
              <Button
                type="button"
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => submit("draft")}
              >
                {busy("draft") && <Spinner data-icon="inline-start" />}
                {busy("draft") ? "Saving…" : "Save draft"}
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {busy("send") && <Spinner data-icon="inline-start" />}
                {busy("send") ? "Sending…" : "Send quote"}
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>
      <div className="flex flex-col gap-4">
        <GuestPreview input={input} />
        <Alert>
          <InfoIcon />
          <AlertDescription>Driver pay and expenses are never shown on quotes.</AlertDescription>
        </Alert>
      </div>
      <LinkDialog link={link} guestName={request.guestName} onDone={backToRequest} />
    </div>
  );
}

type LegFieldsProps = {
  leg: LegInput;
  legCount: number;
  today: string;
  error: (field: LegField) => string | undefined;
  onChange: (patch: Partial<LegInput>) => void;
};

function LegFields({ leg, legCount, today, error, onChange }: LegFieldsProps) {
  const id = (field: LegField) => `leg-${leg.direction}-${field}`;
  return (
    <fieldset>
      {/* A legend sits outside the fieldset's flex flow: its margin spaces it, not the gap. */}
      <legend className="mb-3 text-sm font-semibold">
        {legLabel(leg.direction, legCount)} leg
      </legend>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field data-invalid={Boolean(error("serviceDate"))}>
          <FieldLabel htmlFor={id("serviceDate")}>Date</FieldLabel>
          <DatePicker
            id={id("serviceDate")}
            value={leg.serviceDate}
            onChange={(serviceDate) => onChange({ serviceDate })}
            min={today}
            aria-invalid={Boolean(error("serviceDate"))}
          />
          <FieldError>{error("serviceDate")}</FieldError>
        </Field>
        <Field data-invalid={Boolean(error("pickupTime"))}>
          <FieldLabel htmlFor={id("pickupTime")}>Pickup time</FieldLabel>
          <Input
            id={id("pickupTime")}
            type="time"
            value={leg.pickupTime}
            onChange={(event) => onChange({ pickupTime: event.target.value })}
            aria-invalid={Boolean(error("pickupTime"))}
          />
          <FieldError>{error("pickupTime")}</FieldError>
        </Field>
        <Field data-invalid={Boolean(error("pickup"))}>
          <FieldLabel htmlFor={id("pickup")}>Pickup</FieldLabel>
          <Input
            id={id("pickup")}
            maxLength={300}
            value={leg.pickup}
            onChange={(event) => onChange({ pickup: event.target.value })}
            aria-invalid={Boolean(error("pickup"))}
          />
          <FieldError>{error("pickup")}</FieldError>
        </Field>
        <Field data-invalid={Boolean(error("dropoff"))}>
          <FieldLabel htmlFor={id("dropoff")}>Drop-off</FieldLabel>
          <Input
            id={id("dropoff")}
            maxLength={300}
            value={leg.dropoff}
            onChange={(event) => onChange({ dropoff: event.target.value })}
            aria-invalid={Boolean(error("dropoff"))}
          />
          <FieldError>{error("dropoff")}</FieldError>
        </Field>
      </div>
    </fieldset>
  );
}

// What the guest will see on C23, updated as staff type (design p.41).
function GuestPreview({ input }: { input: QuoteInput }) {
  const charge = parseMoney(input.charge);
  return (
    <Card>
      <CardHeader>
        <CardTitle>What the guest sees</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-2">
          {input.legs.map((leg) => (
            <Fragment key={leg.direction}>
              <dt className="text-muted-foreground">
                {legLabel(leg.direction, input.legs.length)}
              </dt>
              <dd className="pl-4 text-right">
                {leg.serviceDate ? formatCalendarDate(leg.serviceDate) : "Date not set"}
                {leg.pickupTime ? `, ${formatTime(leg.pickupTime)}` : ""}
              </dd>
            </Fragment>
          ))}
          <dt className="border-t pt-2 font-semibold">Total</dt>
          <dd className="border-t pt-2 pl-4 text-right font-semibold tabular-nums">
            {charge === null ? "Not set" : `${formatMoney(charge, "USD")} USD`}
          </dd>
        </dl>
        <p className="text-pretty text-muted-foreground">
          {input.validUntil
            ? `Valid until ${formatCalendarDate(input.validUntil)}.`
            : "Set the date the quote is valid until."}{" "}
          The guest can decline from the link. To accept, they reply to the quote email.
        </p>
        {input.noteToGuest.trim() && (
          <p className="whitespace-pre-line break-words">{input.noteToGuest}</p>
        )}
      </CardContent>
    </Card>
  );
}

type LinkDialogProps = { link: string | null; guestName: string; onDone: () => void };

// Only the link's hash is stored, so this is the one chance to copy it.
function LinkDialog({ link, guestName, onDone }: LinkDialogProps) {
  return (
    <Dialog
      open={link !== null}
      onOpenChange={(open) => {
        if (!open) onDone();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Quote link for {guestName}</DialogTitle>
          <DialogDescription>
            Copy it now and send it to the guest, for example on WhatsApp. It can't be shown again,
            and it replaces any earlier link.
          </DialogDescription>
        </DialogHeader>
        <Input
          readOnly
          aria-label="Quote link"
          value={link ?? ""}
          onFocus={(event) => event.currentTarget.select()}
        />
        <DialogFooter>
          <CopyButton text={link ?? ""} label="Copy link" copiedMessage="Link copied." />
          <DialogClose render={<Button />}>Done</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
