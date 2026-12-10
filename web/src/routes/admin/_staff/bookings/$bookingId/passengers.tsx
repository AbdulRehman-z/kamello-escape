import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArchiveIcon, LockIcon, PlusIcon, UsersIcon } from "lucide-react";
import { useRef, useState } from "react";
import { BackLink } from "@/components/back-link";
import { ConflictNotice, plainValue } from "@/components/conflict-notice";
import { FormAlert } from "@/components/form-alert";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { FieldGroup } from "@/components/ui/field";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import { passengerTypeLabel, passengerTypes } from "@/features/bookings/labels";
import { PassengerFields, readPassengerFields } from "@/features/bookings/passenger-fields";
import {
  type BookingDto,
  bookingQuery,
  type PassengerDto,
  passengersQuery,
  refreshBookings,
} from "@/features/bookings/queries";
import { ApiError, client, expectOk, isGone, readJson } from "@/lib/api";
import { type ConflictMerge, useConflictMerge } from "@/lib/conflict";
import { useFocusFirstInvalid } from "@/lib/form";
import { formatCalendarDate } from "@/lib/format";

// A19 Passenger management
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/passengers")({
  component: PassengersPage,
});

function PassengersPage() {
  const { bookingId } = Route.useParams();
  const booking = useQuery(bookingQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId" params={{ bookingId }}>
      Back to booking
    </BackLink>
  );

  if (booking.isPending) {
    return (
      <LoadingPage label="Loading passengers" back={back}>
        <Skeleton className="h-64" />
      </LoadingPage>
    );
  }
  if (booking.isLoadingError || (booking.isRefetchError && isGone(booking.error))) {
    return (
      <>
        {back}
        <ErrorState
          error={booking.error}
          title="This booking didn't load"
          onRetry={() => booking.refetch()}
          notFound={<BookingNotFound />}
        />
      </>
    );
  }
  const archived = booking.data.archivedAt !== null;
  return (
    <>
      <PageHeader
        back={back}
        title="Passengers"
        description={`${booking.data.reference} · ${booking.data.title}`}
      />
      <Alert className="mb-6">
        {archived ? <ArchiveIcon /> : <LockIcon />}
        <AlertTitle>
          {archived ? "This booking is archived." : "Store only what this booking needs."}
        </AlertTitle>
        <AlertDescription>
          {archived
            ? "Restore it from the booking page to change its passengers."
            : "Passport numbers are not kept here; they stay with the supplier."}
        </AlertDescription>
      </Alert>
      <Card className="gap-0 py-0">
        <PassengersArea booking={booking.data} />
        {!archived && <AddPassengerArea booking={booking.data} />}
      </Card>
    </>
  );
}

function PassengersArea({ booking }: { booking: BookingDto }) {
  const query = useQuery(passengersQuery(booking.id));
  if (query.isPending) return <Skeleton className="m-6 h-32" />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState
        error={query.error}
        title="Passengers didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.data.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <UsersIcon />
          </EmptyMedia>
          <EmptyTitle>No passengers yet</EmptyTitle>
          <EmptyDescription>
            Add each traveller with their name exactly as it appears on their passport.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  const rows = query.data;
  const editable = !booking.archivedAt;
  return (
    <>
      <p className="px-6 pt-5 text-muted-foreground tabular-nums">
        {rows.length} of {booking.passengerCount} added
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-6">Name</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Date of birth</TableHead>
            {editable && (
              <TableHead className="pr-6 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="max-w-[320px] pl-6">
                <span className="block truncate font-medium">{row.fullName}</span>
              </TableCell>
              <TableCell>{passengerTypeLabel[row.type]}</TableCell>
              <TableCell className="whitespace-nowrap">
                {row.dateOfBirth ? formatCalendarDate(row.dateOfBirth) : "Not added"}
              </TableCell>
              {editable && (
                <TableCell className="pr-6 text-right whitespace-nowrap">
                  <EditPassengerSheet passenger={row} />
                  <RemovePassengerButton passenger={row} />
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

// The API refuses a passenger past the booking's count, so a full booking shows how to make room
// instead of a form that can only fail. Until the list loads, the form shows; the API still checks.
function AddPassengerArea({ booking }: { booking: BookingDto }) {
  const list = useQuery(passengersQuery(booking.id));
  const full = list.data !== undefined && list.data.length >= booking.passengerCount;
  if (!full) return <AddPassengerForm bookingId={booking.id} />;
  return (
    <div className="border-t px-6 py-5">
      <Alert>
        <UsersIcon />
        <AlertTitle>This booking is full</AlertTitle>
        <AlertDescription>
          It is for {booking.passengerCount}{" "}
          {booking.passengerCount === 1 ? "passenger" : "passengers"}. To add someone,{" "}
          <Link
            to="/admin/bookings/$bookingId/edit"
            params={{ bookingId: booking.id }}
            className="underline underline-offset-4"
          >
            edit the booking
          </Link>{" "}
          and raise the count, or remove a passenger.
        </AlertDescription>
      </Alert>
    </div>
  );
}

function AddPassengerForm({ bookingId }: { bookingId: string }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const mutation = useMutation({
    mutationFn: (form: FormData) =>
      readJson(
        client.bookings[":id"].passengers.$post({
          param: { id: bookingId },
          json: readPassengerFields(form),
        }),
      ),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      formRef.current?.reset();
      toast.add({ type: "success", title: "Passenger added." });
    },
    // Someone else filled the last place: reload the list so the full notice replaces the form.
    onError: async (error) => {
      if (error instanceof ApiError && error.code === "BOOKING_FULL") {
        await refreshBookings(queryClient);
      }
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-col gap-4 border-t px-6 py-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <h2 className="font-semibold">Add passenger</h2>
      <FormAlert error={mutation.error} />
      <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
        <PassengerFields idPrefix="add" error={mutation.error} />
      </FieldGroup>
      <div>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <PlusIcon data-icon="inline-start" />
          )}
          Add passenger
        </Button>
      </div>
    </form>
  );
}

function EditPassengerSheet({ passenger }: { passenger: PassengerDto }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="ghost" size="sm" aria-label={`Edit ${passenger.fullName}`} />}
      >
        Edit
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {open && <EditPassenger passenger={passenger} onDone={() => setOpen(false)} />}
      </SheetContent>
    </Sheet>
  );
}

// Names and values for the notice after "Load their changes".
const fieldLabels: Record<string, string> = {
  fullName: "Full name",
  dateOfBirth: "Date of birth",
  type: "Type",
};

function formatField(field: string, value: unknown) {
  const type = passengerTypes.find((item) => item === value);
  if (field === "type" && type) return passengerTypeLabel[type];
  if (field === "dateOfBirth" && typeof value === "string" && value) {
    return formatCalendarDate(value);
  }
  return plainValue(value);
}

// Holds what the person typed when a save loses the race, so loading the newer version keeps it.
// Closing the panel drops it, so the next opening starts from the saved values.
function EditPassenger({ passenger, onDone }: { passenger: PassengerDto; onDone: () => void }) {
  const merge = useConflictMerge(passenger);
  return (
    // A new version (after "Load their changes") remounts the form with the merged values.
    <EditPassengerForm
      key={passenger.version}
      passenger={passenger}
      merge={merge}
      onDone={onDone}
    />
  );
}

type EditPassengerFormProps = {
  passenger: PassengerDto;
  merge: ConflictMerge<PassengerDto>;
  onDone: () => void;
};

function EditPassengerForm({ passenger, merge, onDone }: EditPassengerFormProps) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const mutation = useMutation({
    mutationFn: (form: FormData) =>
      readJson(
        client.passengers[":id"].$patch({
          param: { id: passenger.id },
          json: { ...readPassengerFields(form), version: passenger.version },
        }),
      ),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      toast.add({ type: "success", title: "Passenger saved." });
      onDone();
    },
    onError: (error, form) => {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        merge.keepMine(readPassengerFields(form));
      }
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <SheetHeader>
        <SheetTitle>Edit passenger</SheetTitle>
        <SheetDescription>Use the name exactly as it appears on the passport.</SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-5 px-4 pb-4">
        {merge.changes && (
          <ConflictNotice
            changes={merge.changes}
            theirs={passenger}
            labels={fieldLabels}
            format={formatField}
          />
        )}
        <FormAlert
          error={mutation.error}
          conflict={{ subject: "passenger", onReload: () => refreshBookings(queryClient) }}
        />
        <FieldGroup className="flex flex-col gap-5">
          <PassengerFields idPrefix="edit" defaults={merge.defaults} error={mutation.error} />
        </FieldGroup>
      </div>
      <SheetFooter className="mt-auto border-t">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          {mutation.isPending ? "Saving…" : "Save passenger"}
        </Button>
        <SheetClose render={<Button variant="ghost" />}>Cancel</SheetClose>
      </SheetFooter>
    </form>
  );
}

function RemovePassengerButton({ passenger }: { passenger: PassengerDto }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => expectOk(client.passengers[":id"].$delete({ param: { id: passenger.id } })),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: `${passenger.fullName} removed.` });
    },
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The passenger wasn't removed",
        description: error.message,
      }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={<Button variant="ghost" size="sm" aria-label={`Remove ${passenger.fullName}`} />}
      >
        Remove
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {passenger.fullName}?</AlertDialogTitle>
          <AlertDialogDescription>
            Their name and date of birth are deleted from this booking. This can't be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending && <Spinner data-icon="inline-start" />}
            Remove passenger
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
