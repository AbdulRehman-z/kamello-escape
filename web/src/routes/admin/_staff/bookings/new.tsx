import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { z } from "zod";
import { BackLink } from "@/components/back-link";
import { FormAlert } from "@/components/form-alert";
import { PageHeader } from "@/components/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { BookingFields, readBookingFields } from "@/features/bookings/booking-fields";
import { ClientPicker } from "@/features/bookings/client-picker";
import { refreshBookings } from "@/features/bookings/queries";
import { clientQuery } from "@/features/clients/queries";
import { client, fieldError, readJson } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";

// A14 Create booking. Opened from a client profile, ?clientId= chooses that client.
export const Route = createFileRoute("/admin/_staff/bookings/new")({
  validateSearch: z.object({ clientId: z.uuid().optional().catch(undefined) }),
  component: NewBookingPage,
});

const nextSteps = [
  ["Add components", "The flight, hotel, cruise or transport, each with its supplier."],
  ["Add passengers", "Names as on their passports."],
];

function NewBookingPage() {
  const { clientId } = Route.useSearch();
  const preset = useQuery({ ...clientQuery(clientId ?? ""), enabled: Boolean(clientId) });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  // Which button was pressed: "Save as draft" or "Create booking".
  const statusRef = useRef<"draft" | "pending">("pending");

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const clientId = readText(form, "clientId");
      const fields = readBookingFields(form, clientId ? {} : { clientId: ["Choose a client."] });
      const { data } = await readJson(
        client.bookings.$post({
          json: {
            ...fields,
            clientId,
            currency: "USD",
            status: statusRef.current,
          },
        }),
      );
      return data;
    },
    onSuccess: async (created) => {
      await refreshBookings(queryClient);
      toast.add({
        type: "success",
        title:
          created.status === "draft"
            ? `Draft ${created.reference} saved. Clients can't see drafts.`
            : `Booking ${created.reference} created.`,
      });
      navigate({ to: "/admin/bookings/$bookingId", params: { bookingId: created.id } });
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const waitingForPreset = Boolean(clientId) && preset.isPending;

  return (
    <>
      <PageHeader
        back={<BackLink to="/admin/bookings">Bookings</BackLink>}
        title="New booking"
        description="Start with the trip. Components and passengers come next."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Trip details</CardTitle>
          </CardHeader>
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
              <FormAlert error={mutation.error} />
              <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
                {waitingForPreset ? (
                  <Skeleton className="h-24 md:col-span-2" />
                ) : (
                  <ClientPicker
                    initial={preset.data}
                    error={fieldError(mutation.error, "clientId")}
                  />
                )}
                <BookingFields error={mutation.error} />
              </FieldGroup>
            </CardContent>
            <CardFooter className="flex-wrap justify-end gap-2 border-t">
              <Link to="/admin/bookings" className={buttonVariants({ variant: "ghost" })}>
                Cancel
              </Link>
              <Button
                type="submit"
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => {
                  statusRef.current = "draft";
                }}
              >
                Save as draft
              </Button>
              <Button
                type="submit"
                disabled={mutation.isPending}
                onClick={() => {
                  statusRef.current = "pending";
                }}
              >
                {mutation.isPending && <Spinner data-icon="inline-start" />}
                {mutation.isPending ? "Saving…" : "Create booking"}
              </Button>
            </CardFooter>
          </form>
        </Card>
        {/* The form runs past the fold; keeping the next steps in view stops them floating
            alone at the top of an empty column. */}
        <Card className="h-fit lg:sticky lg:top-6">
          <CardHeader>
            <CardTitle>After you create it</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-4">
              {nextSteps.map(([title, detail], index) => (
                <li key={title} className="grid grid-cols-[1.5rem_1fr] gap-x-2">
                  <span className="font-medium text-muted-foreground tabular-nums">
                    {index + 1}.
                  </span>
                  <span className="font-medium">{title}</span>
                  <span className="col-start-2 text-xs text-muted-foreground">{detail}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
