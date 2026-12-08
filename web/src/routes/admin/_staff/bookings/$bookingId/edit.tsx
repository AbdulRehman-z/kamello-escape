import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArchiveIcon } from "lucide-react";
import { useRef, useState } from "react";
import { BackLink } from "@/components/back-link";
import { ConflictNotice, plainValue } from "@/components/conflict-notice";
import { FormAlert } from "@/components/form-alert";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { BookingFields, readBookingFields } from "@/features/bookings/booking-fields";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import {
  bookingStatuses,
  bookingStatusLabel,
  bookingTypeLabel,
  bookingTypes,
} from "@/features/bookings/labels";
import { type BookingDto, bookingQuery, refreshBookings } from "@/features/bookings/queries";
import { ApiError, client, fieldError, isGone, readJson } from "@/lib/api";
import { type ConflictMerge, useConflictMerge } from "@/lib/conflict";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { formatCalendarDate } from "@/lib/format";
import { formatMoney, formatMoneyChange, parseMoney, toMoneyInput } from "@/lib/money";

// A16 Edit booking
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/edit")({
  component: EditBookingPage,
});

function EditBookingPage() {
  const { bookingId } = Route.useParams();
  const query = useQuery(bookingQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId" params={{ bookingId }}>
      Back to booking
    </BackLink>
  );

  if (query.isPending) {
    return (
      <LoadingPage label="Loading booking" back={back}>
        <Skeleton className="h-96 max-w-3xl" />
      </LoadingPage>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        {back}
        <ErrorState
          error={query.error}
          title="This booking didn't load"
          onRetry={() => query.refetch()}
          notFound={<BookingNotFound />}
        />
      </>
    );
  }
  const booking = query.data;
  return (
    <>
      <PageHeader
        back={back}
        title="Edit booking"
        description={`${booking.reference} · ${booking.title}. Changes are recorded in the audit log.`}
      />
      {booking.archivedAt ? (
        <Alert className="max-w-3xl">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>Restore it from the booking page before editing.</AlertDescription>
        </Alert>
      ) : (
        <EditBooking booking={booking} onReload={() => query.refetch()} />
      )}
    </>
  );
}

const statusItems = bookingStatuses.map((value) => ({ label: bookingStatusLabel(value), value }));

// Names and values for the notice after "Load their changes".
const fieldLabels: Record<string, string> = {
  title: "Trip title",
  destination: "Destination",
  type: "Type",
  passengerCount: "Passengers",
  startDate: "Start date",
  endDate: "End date",
  totalMinor: "Booking total",
  notes: "Internal notes",
  status: "Status",
};

function formatField(field: string, value: unknown, currency: string) {
  if (field === "totalMinor" && typeof value === "number") return formatMoney(value, currency);
  if ((field === "startDate" || field === "endDate") && typeof value === "string" && value) {
    return formatCalendarDate(value);
  }
  const type = bookingTypes.find((item) => item === value);
  if (field === "type" && type) return bookingTypeLabel[type];
  const status = bookingStatuses.find((item) => item === value);
  if (field === "status" && status) return bookingStatusLabel(status);
  return plainValue(value);
}

// Holds what the person typed when a save loses the race, so loading the newer version keeps it.
function EditBooking({ booking, onReload }: { booking: BookingDto; onReload: () => void }) {
  const merge = useConflictMerge(booking);
  return (
    // A new version (after "Load their changes") remounts the form with the merged values.
    <EditForm key={booking.version} booking={booking} merge={merge} onReload={onReload} />
  );
}

type EditFormProps = {
  booking: BookingDto;
  merge: ConflictMerge<BookingDto>;
  onReload: () => void;
};

function EditForm({ booking, merge, onReload }: EditFormProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const defaults = merge.defaults;
  const [totalText, setTotalText] = useState(toMoneyInput(defaults.totalMinor));
  const newTotal = parseMoney(totalText);
  // Outside Draft, a changed total needs a reason (Handover PRD §4).
  const needsReason =
    booking.status !== "draft" && newTotal !== null && newTotal !== booking.totalMinor;
  const typedReason = typeof merge.mine?.reason === "string" ? merge.mine.reason : undefined;

  const readValues = (form: FormData) => ({
    ...readBookingFields(form),
    status: bookingStatuses.find((value) => value === readText(form, "status")),
    reason: needsReason ? readText(form, "reason") : undefined,
  });
  const mutation = useMutation({
    mutationFn: (form: FormData) =>
      readJson(
        client.bookings[":id"].$patch({
          param: { id: booking.id },
          json: { ...readValues(form), version: booking.version },
        }),
      ),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      toast.add({ type: "success", title: "Changes saved." });
      navigate({ to: "/admin/bookings/$bookingId", params: { bookingId: booking.id } });
    },
    onError: (error, form) => {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        merge.keepMine(readValues(form));
      }
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const reasonError = fieldError(mutation.error, "reason");

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card>
        <form
          ref={formRef}
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
          }}
        >
          <CardContent className="flex flex-col gap-5">
            {merge.changes && (
              <ConflictNotice
                changes={merge.changes}
                theirs={booking}
                labels={fieldLabels}
                format={(field, value) => formatField(field, value, booking.currency)}
              />
            )}
            <FormAlert error={mutation.error} conflict={{ subject: "booking", onReload }} />
            <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
              <Field className="md:col-span-2">
                <FieldLabel>Client</FieldLabel>
                <FieldDescription>
                  {booking.client.name}. A booking stays with its client; the currency (
                  {booking.currency}) is fixed too.
                </FieldDescription>
              </Field>
              <BookingFields
                defaults={defaults}
                error={mutation.error}
                onTotalChange={setTotalText}
              />
              <Field>
                <FieldLabel htmlFor="status">Status</FieldLabel>
                <Select name="status" items={statusItems} defaultValue={defaults.status}>
                  <SelectTrigger id="status" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {statusItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldDescription>
                  Clients can't see drafts. Cancelling comes later.
                </FieldDescription>
              </Field>
              {needsReason && (
                <Field data-invalid={Boolean(reasonError)} className="md:col-span-2">
                  <FieldLabel htmlFor="reason">Reason for changing the total</FieldLabel>
                  <Textarea
                    id="reason"
                    name="reason"
                    maxLength={1000}
                    defaultValue={typedReason}
                    aria-invalid={Boolean(reasonError)}
                  />
                  {reasonError ? (
                    <FieldError>{reasonError}</FieldError>
                  ) : (
                    <FieldDescription>
                      Kept with the booking's history. It can't be edited later.
                    </FieldDescription>
                  )}
                </Field>
              )}
            </FieldGroup>
          </CardContent>
          <CardFooter className="justify-end gap-2 border-t">
            <Link
              to="/admin/bookings/$bookingId"
              params={{ bookingId: booking.id }}
              className={buttonVariants({ variant: "ghost" })}
            >
              Cancel
            </Link>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Spinner data-icon="inline-start" />}
              {mutation.isPending ? "Saving…" : "Save changes"}
            </Button>
          </CardFooter>
        </form>
      </Card>
      {needsReason && newTotal !== null && (
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Total change</CardTitle>
            <CardDescription>Saving records this change with your reason.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 tabular-nums">
              <dt className="text-muted-foreground">Current total</dt>
              <dd>{formatMoney(booking.totalMinor, booking.currency)}</dd>
              <dt className="text-muted-foreground">New total</dt>
              <dd>{formatMoney(newTotal, booking.currency)}</dd>
              <dt className="font-medium">Difference</dt>
              <dd className="font-medium">
                {formatMoneyChange(newTotal - booking.totalMinor, booking.currency)}
              </dd>
            </dl>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
