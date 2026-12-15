import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { DetailList } from "@/components/detail-list";
import { FormAlert } from "@/components/form-alert";
import { SearchPicker } from "@/components/search-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { bookingOptionsQuery } from "@/features/bookings/queries";
import { client, fieldError, readJson, validationError } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { refreshTransport } from "./queries";
import type { Transfer } from "./trip-queries";

const textLink = "font-medium underline underline-offset-4";

function useLinkBooking(transfer: Transfer, onDone?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    // null removes the link; undefined means nothing was chosen yet.
    mutationFn: async (bookingId: string | null | undefined) => {
      if (bookingId === undefined) throw validationError({ bookingId: ["Choose a booking."] });
      return readJson(
        client.transport.bookings[":id"].$patch({
          param: { id: transfer.id },
          json: { bookingId, version: transfer.version },
        }),
      );
    },
    onSuccess: async () => {
      await refreshTransport(queryClient);
      onDone?.();
    },
  });
}

// The linked trip booking, the price and what is known about payment (design p.42).
export function TripBookingCard({ transfer }: { transfer: Transfer }) {
  const { tripBooking, legs } = transfer;
  const editable = transfer.status !== "cancelled";
  const unlink = useLinkBooking(transfer);
  return (
    <Card role="region" aria-labelledby="trip-booking-title">
      <CardHeader>
        <CardTitle id="trip-booking-title">Booking</CardTitle>
      </CardHeader>
      <CardContent>
        <DetailList
          rows={[
            [
              "Linked booking",
              tripBooking ? (
                <Link
                  key="booking"
                  to="/admin/bookings/$bookingId"
                  params={{ bookingId: tripBooking.id }}
                  className={textLink}
                >
                  {`${tripBooking.reference} · ${tripBooking.title}`}
                </Link>
              ) : (
                "None"
              ),
            ],
            [
              "Client",
              tripBooking ? (
                <Link
                  key="client"
                  to="/admin/clients/$clientId"
                  params={{ clientId: tripBooking.client.id }}
                  className={textLink}
                >
                  {tripBooking.client.name}
                </Link>
              ) : (
                "Guest, no client account"
              ),
            ],
            [
              "Quote",
              `${formatMoney(transfer.chargeMinor, transfer.currency)} (${legs.length} ${legs.length === 1 ? "leg" : "legs"})`,
            ],
            // True for every transfer until Stage 4 can take a payment.
            ["Payment", "No payment recorded"],
            ["Receipt", "None"],
          ]}
        />
        {unlink.error && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            The link wasn't removed. {unlink.error.message}
          </p>
        )}
      </CardContent>
      <CardFooter className="flex-wrap gap-2 border-t">
        <Link
          to="/admin/transport/requests"
          search={{ request: transfer.requestId }}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          View request
        </Link>
        {editable && <LinkBookingDialog transfer={transfer} />}
        {editable && tripBooking && (
          <Button
            variant="ghost"
            size="sm"
            disabled={unlink.isPending}
            onClick={() => unlink.mutate(null)}
          >
            Remove link
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

function LinkBookingDialog({ transfer }: { transfer: Transfer }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        {transfer.tripBooking ? "Change booking" : "Link a booking"}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        {open && <LinkBookingForm transfer={transfer} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function LinkBookingForm({ transfer, onDone }: { transfer: Transfer; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [bookingId, setBookingId] = useState<string>();
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);
  const link = useLinkBooking(transfer, () => {
    toast.add({ type: "success", title: "Booking linked." });
    onDone();
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        link.mutate(bookingId, {
          onSettled: () => {
            saving.current = false;
          },
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>Link a trip booking</DialogTitle>
        <DialogDescription>
          For a guest who is also a client with a trip. The transfer's price isn't added to the
          booking's total.
        </DialogDescription>
      </DialogHeader>
      <FormAlert
        error={link.error}
        conflict={{ subject: "transfer", onReload: () => refreshTransport(queryClient) }}
      />
      <SearchPicker
        name="trip-booking"
        label="Booking"
        placeholder="Search reference, trip or client"
        hint="Type a booking reference, trip or client name to find it."
        noMatches="No booking matches. Archived bookings can't be linked."
        loadErrorText="Bookings didn't load."
        search={bookingOptionsQuery}
        renderOption={(option) => ({
          title: `${option.reference} · ${option.title}`,
          detail: option.clientName,
        })}
        onPick={(option) => setBookingId(option.id)}
        error={fieldError(link.error, "bookingId")}
      />
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={link.isPending}>
          {link.isPending && <Spinner data-icon="inline-start" />}
          Link booking
        </Button>
      </DialogFooter>
    </form>
  );
}
