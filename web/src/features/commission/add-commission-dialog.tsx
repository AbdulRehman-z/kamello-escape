import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { InfoIcon, PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import type { BookingOption } from "@/features/bookings/queries";
import {
  ApiError,
  client,
  type FieldErrors,
  fieldError,
  readJson,
  validationError,
} from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { parseMoney } from "@/lib/money";
import { AmountFigures } from "./amount-figures";
import { BookingSupplierFields } from "./booking-supplier-fields";
import { appliesToText, ruleSummary } from "./labels";
import { commissionAmounts } from "./math";
import { applicableRuleQuery, commissionListQuery, refreshCommission } from "./queries";

// A27's "Add commission", and A15's with the booking filled in.
export function AddCommissionDialog({ booking }: { booking?: BookingOption }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon data-icon="inline-start" />
        Add commission
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-xl">
        {open && <AddCommissionForm fixedBooking={booking} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

type AddCommissionFormProps = { fixedBooking?: BookingOption; onDone: () => void };

function AddCommissionForm({ fixedBooking, onDone }: AddCommissionFormProps) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [booking, setBooking] = useState<BookingOption | null>(fixedBooking ?? null);
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [base, setBase] = useState("");
  const [expectedOn, setExpectedOn] = useState("");
  const saving = useRef(false);
  // The booking's records so far: their suppliers can't be picked again.
  const existing = useQuery({
    ...commissionListQuery({ page: 1, limit: 100, bookingId: booking?.id }),
    enabled: booking !== null,
  });
  const taken = new Map(
    (existing.data?.data ?? []).map((record) => [record.supplier.id, record.id]),
  );
  const baseMinor = parseMoney(base);

  const mutation = useMutation({
    mutationFn: async () => {
      const problems: FieldErrors = {};
      if (!booking) problems.bookingId = ["Choose a booking."];
      else if (!supplierId)
        problems.supplierId = ["Choose the supplier that pays this commission."];
      if (baseMinor === null || baseMinor < 1) {
        problems.baseMinor = ["Enter the eligible base in dollars, like 5980.00."];
      }
      if (!booking || !supplierId || baseMinor === null || Object.keys(problems).length > 0) {
        throw validationError(problems);
      }
      return (
        await readJson(
          client.commissions.$post({
            json: { bookingId: booking.id, supplierId, baseMinor, expectedOn: expectedOn || null },
          }),
        )
      ).data;
    },
    onSuccess: async (record) => {
      await refreshCommission(queryClient);
      toast.add({
        type: "success",
        title: `Commission recorded for ${record.booking.reference} · ${record.supplier.name}.`,
      });
      onDone();
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (field: string) => fieldError(mutation.error, field);

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        mutation.mutate();
      }}
    >
      <DialogHeader className="p-6 pr-14">
        <DialogTitle>Add commission</DialogTitle>
        <DialogDescription>
          The rule that applies is copied onto the record. Later corrections go through adjustments.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-6">
        <FormAlert error={mutation.error} />
        <BookingSupplierFields
          idPrefix="new-commission"
          fixedBooking={fixedBooking}
          booking={booking}
          onBookingChange={(next) => {
            setBooking(next);
            setSupplierId(null);
          }}
          supplierId={supplierId}
          onSupplierChange={(supplier) => setSupplierId(supplier.id)}
          taken={taken}
          errors={{ bookingId: error("bookingId"), supplierId: error("supplierId") }}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={Boolean(error("baseMinor"))}>
            <FieldLabel htmlFor="commission-base">Eligible base</FieldLabel>
            <InputGroup>
              <InputGroupAddon>
                <InputGroupText>USD</InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                id="commission-base"
                inputMode="decimal"
                autoComplete="off"
                placeholder="5,980.00"
                value={base}
                onChange={(event) => setBase(event.target.value)}
                aria-invalid={Boolean(error("baseMinor"))}
              />
            </InputGroup>
            {error("baseMinor") ? (
              <FieldError>{error("baseMinor")}</FieldError>
            ) : (
              <FieldDescription>
                From the supplier's invoice: usually the fare without taxes and port fees.
              </FieldDescription>
            )}
          </Field>
          <Field data-invalid={Boolean(error("expectedOn"))}>
            <FieldLabel htmlFor="commission-expected">Expected payment</FieldLabel>
            <DatePicker
              id="commission-expected"
              placeholder="Not set"
              value={expectedOn}
              onChange={setExpectedOn}
              aria-invalid={Boolean(error("expectedOn"))}
            />
            {error("expectedOn") ? (
              <FieldError>{error("expectedOn")}</FieldError>
            ) : (
              <FieldDescription>Optional. When the supplier should pay.</FieldDescription>
            )}
          </Field>
        </div>
        <section aria-label="Preview" className="flex flex-col gap-3 border-t pt-5">
          {booking && supplierId ? (
            <RulePreview bookingId={booking.id} supplierId={supplierId} baseMinor={baseMinor} />
          ) : (
            <p className="text-muted-foreground">
              Choose the booking and supplier to see the rule that applies.
            </p>
          )}
        </section>
      </div>
      <DialogFooter className="border-t px-6 py-4">
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Add commission
        </Button>
      </DialogFooter>
    </form>
  );
}

type RulePreviewProps = { bookingId: string; supplierId: string; baseMinor: number | null };

// The rule the API will copy, and the numbers it gives for the base typed so far.
function RulePreview({ bookingId, supplierId, baseMinor }: RulePreviewProps) {
  const rule = useQuery(applicableRuleQuery(bookingId, supplierId));
  if (rule.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Finding the rule that applies</span>
        <Skeleton className="h-20" />
      </div>
    );
  }
  if (rule.isError) {
    if (rule.error instanceof ApiError && rule.error.code === "NO_RULE") {
      return (
        <Alert variant="warning">
          <InfoIcon />
          <AlertTitle>No commission rule applies to this supplier.</AlertTitle>
          <AlertDescription>
            <Link to="/admin/commission/rules" className="font-medium underline underline-offset-4">
              Add one in Commission rules
            </Link>
          </AlertDescription>
        </Alert>
      );
    }
    return (
      <p className="flex items-center gap-3 text-destructive">
        The rule didn't load.
        <Button type="button" variant="outline" size="sm" onClick={() => rule.refetch()}>
          Try again
        </Button>
      </p>
    );
  }
  const amounts = baseMinor === null ? null : commissionAmounts(baseMinor, rule.data.terms);
  return (
    <>
      <p>
        <span className="text-muted-foreground">Rule: </span>
        {ruleSummary(rule.data)}{" "}
        <span className="text-muted-foreground">({appliesToText(rule.data)})</span>
      </p>
      {amounts ? (
        <AmountFigures amounts={amounts} />
      ) : (
        <p className="text-muted-foreground">Enter the eligible base to see the numbers.</p>
      )}
    </>
  );
}
