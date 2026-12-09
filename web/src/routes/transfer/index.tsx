import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { InfoIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { GuestLayout } from "@/features/transport/guest-layout";
import { transferTypeLabel, transferTypes } from "@/features/transport/labels";
import type { TransferType } from "@/features/transport/queries";
import { client, fieldError, readJson } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { todayInNassau } from "@/lib/format";

// C22 Guest transport request. Public: no account and no payment.
export const Route = createFileRoute("/transfer/")({ component: TransferRequestPage });

const typeOptions = transferTypes.map((value) => ({ value, label: transferTypeLabel[value] }));

// A blank bags field means the guest didn't say. A blank passengers field reads as 0, which the
// API answers with its "from 1 to 99" message.
const toBags = (text: string) => (text.trim() === "" ? null : Number(text));

// Only the chosen direction's fields are sent; the others are not on the page.
function readRequest(form: FormData, transferType: TransferType) {
  const shared = {
    guestName: readText(form, "guestName"),
    guestEmail: readText(form, "guestEmail"),
    guestPhone: readText(form, "guestPhone"),
    pickup: readText(form, "pickup"),
    dropoff: readText(form, "dropoff"),
    passengers: Number(readText(form, "passengers")),
    bags: toBags(readText(form, "bags")),
    notes: readText(form, "notes"),
  };
  const arrival = {
    arrivalFlight: readText(form, "arrivalFlight"),
    arrivalDate: readText(form, "arrivalDate"),
    arrivalTime: readText(form, "arrivalTime"),
  };
  const departure = {
    departureFlight: readText(form, "departureFlight"),
    departureDate: readText(form, "departureDate"),
    departureTime: readText(form, "departureTime"),
  };
  if (transferType === "arrival") return { ...shared, transferType, ...arrival };
  if (transferType === "departure") return { ...shared, transferType, ...departure };
  return { ...shared, transferType, ...arrival, ...departure };
}

function TransferRequestPage() {
  const formRef = useRef<HTMLFormElement>(null);
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const sending = useRef(false);
  const [transferType, setTransferType] = useState<TransferType>("arrival");
  const mutation = useMutation({
    mutationFn: async (form: FormData) =>
      (
        await readJson(
          client.public.transport.requests.$post({ json: readRequest(form, transferType) }),
        )
      ).data,
    onSettled: () => {
      sending.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (name: string) => fieldError(mutation.error, name);
  const today = todayInNassau();
  const needsArrival = transferType !== "departure";
  const needsDeparture = transferType !== "arrival";
  // On a round trip the departure is the guest's return.
  const departureName = transferType === "round_trip" ? "Return" : "Departure";

  if (mutation.isSuccess) {
    return (
      <GuestLayout label="Airport transfers">
        <RequestSent
          reference={mutation.data.reference}
          email={readText(mutation.variables, "guestEmail").trim()}
        />
      </GuestLayout>
    );
  }

  return (
    <GuestLayout label="Airport transfers">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight">
          Book an airport transfer
        </h1>
        <p className="text-base text-muted-foreground">
          Private car between Nassau's airport and your hotel, villa or cruise port.
        </p>
      </div>
      <form
        ref={formRef}
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (sending.current) return;
          sending.current = true;
          mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <FormAlert error={mutation.error} />
        <Card>
          <CardHeader>
            <CardTitle>Your details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <Field data-invalid={Boolean(error("guestName"))}>
              <FieldLabel htmlFor="guest-name">Full name</FieldLabel>
              <Input
                id="guest-name"
                name="guestName"
                autoComplete="name"
                maxLength={200}
                aria-invalid={Boolean(error("guestName"))}
              />
              <FieldError>{error("guestName")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("guestEmail"))}>
              <FieldLabel htmlFor="guest-email">Email</FieldLabel>
              <Input
                id="guest-email"
                name="guestEmail"
                type="email"
                autoComplete="email"
                aria-invalid={Boolean(error("guestEmail"))}
              />
              <FieldError>{error("guestEmail")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("guestPhone"))}>
              <FieldLabel htmlFor="guest-phone">Phone or WhatsApp</FieldLabel>
              <Input
                id="guest-phone"
                name="guestPhone"
                type="tel"
                autoComplete="tel"
                maxLength={40}
                aria-invalid={Boolean(error("guestPhone"))}
              />
              {error("guestPhone") ? (
                <FieldError>{error("guestPhone")}</FieldError>
              ) : (
                <FieldDescription>Include the country code</FieldDescription>
              )}
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Your trip</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <RadioChoices
              legend="Transfer"
              name="transferType"
              options={typeOptions}
              defaultValue="arrival"
              onChange={setTransferType}
              error={error("transferType")}
            />
            {needsArrival && (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field data-invalid={Boolean(error("arrivalFlight"))} className="sm:col-span-2">
                  <FieldLabel htmlFor="arrival-flight">Arrival flight</FieldLabel>
                  <Input
                    id="arrival-flight"
                    name="arrivalFlight"
                    maxLength={100}
                    placeholder="e.g. CB 214 from Miami"
                    aria-invalid={Boolean(error("arrivalFlight"))}
                  />
                  <FieldError>{error("arrivalFlight")}</FieldError>
                </Field>
                <Field data-invalid={Boolean(error("arrivalDate"))}>
                  <FieldLabel htmlFor="arrival-date">Arrival date</FieldLabel>
                  <DatePicker
                    id="arrival-date"
                    name="arrivalDate"
                    min={today}
                    aria-invalid={Boolean(error("arrivalDate"))}
                  />
                  <FieldError>{error("arrivalDate")}</FieldError>
                </Field>
                <Field data-invalid={Boolean(error("arrivalTime"))}>
                  <FieldLabel htmlFor="arrival-time">Landing time</FieldLabel>
                  <Input
                    id="arrival-time"
                    name="arrivalTime"
                    type="time"
                    aria-invalid={Boolean(error("arrivalTime"))}
                  />
                  {error("arrivalTime") ? (
                    <FieldError>{error("arrivalTime")}</FieldError>
                  ) : (
                    <FieldDescription>Nassau time</FieldDescription>
                  )}
                </Field>
              </div>
            )}
            {needsDeparture && (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field data-invalid={Boolean(error("departureFlight"))} className="sm:col-span-2">
                  <FieldLabel htmlFor="departure-flight">{departureName} flight</FieldLabel>
                  <Input
                    id="departure-flight"
                    name="departureFlight"
                    maxLength={100}
                    placeholder="e.g. CB 219 to Miami"
                    aria-invalid={Boolean(error("departureFlight"))}
                  />
                  <FieldError>{error("departureFlight")}</FieldError>
                </Field>
                <Field data-invalid={Boolean(error("departureDate"))}>
                  <FieldLabel htmlFor="departure-date">{departureName} date</FieldLabel>
                  <DatePicker
                    id="departure-date"
                    name="departureDate"
                    min={today}
                    aria-invalid={Boolean(error("departureDate"))}
                  />
                  <FieldError>{error("departureDate")}</FieldError>
                </Field>
                <Field data-invalid={Boolean(error("departureTime"))}>
                  <FieldLabel htmlFor="departure-time">Departure time</FieldLabel>
                  <Input
                    id="departure-time"
                    name="departureTime"
                    type="time"
                    aria-invalid={Boolean(error("departureTime"))}
                  />
                  {error("departureTime") ? (
                    <FieldError>{error("departureTime")}</FieldError>
                  ) : (
                    <FieldDescription>We pick you up about 3 hours before</FieldDescription>
                  )}
                </Field>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Where and who</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <Field data-invalid={Boolean(error("pickup"))}>
              <FieldLabel htmlFor="pickup">Pickup</FieldLabel>
              <Input
                id="pickup"
                name="pickup"
                maxLength={300}
                aria-invalid={Boolean(error("pickup"))}
              />
              <FieldError>{error("pickup")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("dropoff"))}>
              <FieldLabel htmlFor="dropoff">Drop-off</FieldLabel>
              <Input
                id="dropoff"
                name="dropoff"
                maxLength={300}
                aria-invalid={Boolean(error("dropoff"))}
              />
              <FieldError>{error("dropoff")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("passengers"))}>
              <FieldLabel htmlFor="passengers">Passengers</FieldLabel>
              <Input
                id="passengers"
                name="passengers"
                type="number"
                inputMode="numeric"
                min={1}
                max={99}
                aria-invalid={Boolean(error("passengers"))}
              />
              <FieldError>{error("passengers")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("bags"))}>
              <FieldLabel htmlFor="bags">Bags</FieldLabel>
              <Input
                id="bags"
                name="bags"
                type="number"
                inputMode="numeric"
                min={0}
                max={99}
                aria-invalid={Boolean(error("bags"))}
              />
              <FieldError>{error("bags")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("notes"))} className="sm:col-span-2">
              <FieldLabel htmlFor="notes">Anything else?</FieldLabel>
              <Textarea
                id="notes"
                name="notes"
                maxLength={2000}
                placeholder="Child seats, wheelchair, extra stops"
                aria-invalid={Boolean(error("notes"))}
              />
              <FieldError>{error("notes")}</FieldError>
            </Field>
          </CardContent>
        </Card>

        <Alert>
          <InfoIcon />
          <AlertDescription>
            No payment now. We email you a quote. You pay only if you accept it.
          </AlertDescription>
        </Alert>
        <Button type="submit" className="w-fit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          {mutation.isPending ? "Sending…" : "Send request"}
        </Button>
      </form>
    </GuestLayout>
  );
}

function RequestSent({ reference, email }: { reference: string; email: string }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Screen reader and keyboard users land on the confirmation, not the top of the page.
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-3xl leading-tight font-semibold tracking-tight outline-none"
        >
          Request sent
        </h1>
        <p className="text-base">
          Your reference is <strong>{reference}</strong>. We'll email a quote to{" "}
          <strong className="break-all">{email}</strong>.
        </p>
        <p className="text-muted-foreground">
          No payment now. You pay only if you accept the quote.
        </p>
      </CardContent>
    </Card>
  );
}
