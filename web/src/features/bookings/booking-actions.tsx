import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, expectOk } from "@/lib/api";
import { type BookingDto, refreshBookings } from "./queries";

export function ArchiveBookingButton({ booking }: { booking: BookingDto }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const archive = useMutation({
    mutationFn: () => expectOk(client.bookings[":id"].archive.$post({ param: { id: booking.id } })),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: `${booking.reference} is archived.` });
    },
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The booking wasn't archived",
        description: error.message,
      }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Archive</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive {booking.reference}?</AlertDialogTitle>
          <AlertDialogDescription>
            It disappears from the bookings list and can't be changed. Nothing is deleted, and you
            can restore it later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={archive.isPending}
            onClick={() => archive.mutate()}
          >
            {archive.isPending && <Spinner data-icon="inline-start" />}
            Archive booking
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function RestoreBookingButton({ booking }: { booking: BookingDto }) {
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: () => expectOk(client.bookings[":id"].restore.$post({ param: { id: booking.id } })),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      toast.add({ type: "success", title: `${booking.reference} is restored.` });
    },
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The booking wasn't restored",
        description: error.message,
      }),
  });
  return (
    <Button variant="outline" disabled={restore.isPending} onClick={() => restore.mutate()}>
      {restore.isPending && <Spinner data-icon="inline-start" />}
      Restore
    </Button>
  );
}
