import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArchiveIcon, SearchXIcon } from "lucide-react";
import { useState } from "react";
import { BackLink } from "@/components/back-link";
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
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import { ComponentForm } from "@/features/bookings/component-form";
import { componentTypeLabel } from "@/features/bookings/labels";
import {
  bookingQuery,
  type ComponentDto,
  componentsQuery,
  refreshBookings,
} from "@/features/bookings/queries";
import { client, expectOk, isGone } from "@/lib/api";

// A18 Edit component. The API has no single-component read, so this finds it in the booking's list.
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/components/$componentId")({
  component: EditComponentPage,
});

function EditComponentPage() {
  const { bookingId, componentId } = Route.useParams();
  const booking = useQuery(bookingQuery(bookingId));
  const components = useQuery(componentsQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId/components" params={{ bookingId }}>
      Components
    </BackLink>
  );

  if (booking.isPending || components.isPending) {
    return (
      <LoadingPage label="Loading component" back={back}>
        <Skeleton className="h-96 max-w-3xl" />
      </LoadingPage>
    );
  }
  if (
    booking.isLoadingError ||
    (booking.isRefetchError && isGone(booking.error)) ||
    components.isLoadingError ||
    (components.isRefetchError && isGone(components.error))
  ) {
    return (
      <>
        {back}
        <ErrorState
          error={booking.error ?? components.error}
          title="This component didn't load"
          onRetry={() => {
            booking.refetch();
            components.refetch();
          }}
          notFound={<BookingNotFound />}
        />
      </>
    );
  }
  const component = components.data.find((row) => row.id === componentId);
  if (!component) {
    return (
      <>
        {back}
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon />
            </EmptyMedia>
            <EmptyTitle>Component not found</EmptyTitle>
            <EmptyDescription>It may have been removed, or the link is wrong.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              to="/admin/bookings/$bookingId/components"
              params={{ bookingId }}
              className={buttonVariants()}
            >
              Back to components
            </Link>
          </EmptyContent>
        </Empty>
      </>
    );
  }
  return (
    <>
      <PageHeader
        back={back}
        title="Edit component"
        description={`${booking.data.reference} · ${componentTypeLabel[component.type]} · ${component.supplier.name}`}
        actions={
          !booking.data.archivedAt && (
            <RemoveComponent bookingId={bookingId} component={component} />
          )
        }
      />
      {booking.data.archivedAt ? (
        <Alert className="max-w-3xl">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>
            Restore it from the booking page to change this component.
          </AlertDescription>
        </Alert>
      ) : (
        // A new version remounts the form with fresh values.
        <ComponentForm key={component.version} booking={booking.data} component={component} />
      )}
    </>
  );
}

function RemoveComponent({ bookingId, component }: { bookingId: string; component: ComponentDto }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => expectOk(client.components[":id"].$delete({ param: { id: component.id } })),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: "Component removed." });
      navigate({ to: "/admin/bookings/$bookingId/components", params: { bookingId } });
    },
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The component wasn't removed",
        description: error.message,
      }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>
        Remove component
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove this component?</AlertDialogTitle>
          <AlertDialogDescription>
            It disappears from the booking and its cost total. The record is kept for the booking's
            history.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending && <Spinner data-icon="inline-start" />}
            Remove
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
