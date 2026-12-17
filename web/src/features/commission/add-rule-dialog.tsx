import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlertIcon, PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import { SearchPicker } from "@/components/search-picker";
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
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import type { BookingOption } from "@/features/bookings/queries";
import { supplierCategoryLabel } from "@/features/suppliers/labels";
import { type SupplierOption, supplierOptionsQuery } from "@/features/suppliers/queries";
import { ApiError, client, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { BookingSupplierFields } from "./booking-supplier-fields";
import { type RuleLevel, refreshCommission } from "./queries";
import { blankTerms, parseTerms, RuleTermsFields } from "./rule-terms-fields";

const levelOptions = [
  { value: "default", label: "All suppliers (default)" },
  { value: "supplier", label: "One supplier" },
  { value: "booking", label: "One booking (override)" },
] as const satisfies readonly { value: RuleLevel; label: string }[];

export function AddRuleDialog({ onAdded }: { onAdded: (ruleId: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon data-icon="inline-start" />
        Add rule
      </DialogTrigger>
      {/* The form scrolls between a fixed header and footer when the screen is short. */}
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-2xl">
        {open && (
          <AddRuleForm
            onDone={(ruleId) => {
              setOpen(false);
              if (ruleId) onAdded(ruleId);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddRuleForm({ onDone }: { onDone: (ruleId?: string) => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [level, setLevel] = useState<RuleLevel>("supplier");
  const [supplier, setSupplier] = useState<SupplierOption | null>(null);
  const [booking, setBooking] = useState<BookingOption | null>(null);
  const [bookingSupplier, setBookingSupplier] = useState<{ id: string; name: string } | null>(null);
  const [terms, setTerms] = useState(blankTerms);
  const saving = useRef(false);

  // The rule's target, as the API takes it. A default rule has none.
  const target = () => {
    if (level === "supplier") return { supplierId: supplier?.id };
    if (level === "booking") return { supplierId: bookingSupplier?.id, bookingId: booking?.id };
    return {};
  };
  // Names the rule that already exists, from what staff picked.
  const existingMessage = () => {
    if (level === "default") return "There is already a default rule. Edit it instead.";
    if (level === "supplier") return `${supplier?.name ?? ""} already has a rule. Edit it instead.`;
    return `${booking?.reference ?? ""} · ${bookingSupplier?.name ?? ""} already has a booking override. Edit it instead.`;
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const { body, problems } = parseTerms(terms);
      if (level === "supplier" && !supplier) problems.supplierId = ["Choose a supplier."];
      if (level === "booking" && !booking) problems.bookingId = ["Choose a booking."];
      if (level === "booking" && booking && !bookingSupplier) {
        problems.supplierId = ["Choose one of the booking's suppliers."];
      }
      if (Object.keys(problems).length > 0) throw validationError(problems);
      return (
        await readJson(client["commission-rules"].$post({ json: { ...body, level, ...target() } }))
      ).data;
    },
    onSuccess: async (rule) => {
      await refreshCommission(queryClient);
      toast.add({ type: "success", title: "Rule added." });
      onDone(rule.id);
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  // "Edit it instead": find the active rule for the same target and open it.
  const openExisting = useMutation({
    mutationFn: async () => {
      const page = await readJson(
        client["commission-rules"].$get({ query: { level, limit: "1", ...target() } }),
      );
      return page.data[0]?.id;
    },
    onSuccess: (ruleId) => onDone(ruleId),
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (field: string) => fieldError(mutation.error, field);
  const exists = mutation.error instanceof ApiError && mutation.error.code === "RULE_EXISTS";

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
        <DialogTitle>Add a commission rule</DialogTitle>
        <DialogDescription>
          Rules apply to new commission records only. Existing records keep the rule they were
          created with.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-6">
        {exists ? (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>{existingMessage()}</AlertTitle>
            <AlertDescription className="flex flex-col items-start">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={openExisting.isPending}
                onClick={() => openExisting.mutate()}
              >
                Edit it instead
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <FormAlert error={mutation.error} />
        )}
        <RadioChoices
          legend="Applies to"
          name="new-rule-level"
          options={levelOptions}
          value={level}
          onChange={(next) => {
            setLevel(next);
            mutation.reset();
          }}
        />
        {level === "supplier" && (
          <SearchPicker
            name="new-rule-supplier"
            label="Supplier"
            placeholder="Search suppliers"
            hint="Type a supplier's name to find it."
            noMatches="No active supplier matches."
            loadErrorText="Suppliers didn't load."
            search={supplierOptionsQuery}
            renderOption={(option) => ({
              title: option.name,
              detail: supplierCategoryLabel[option.category],
            })}
            onPick={setSupplier}
            error={error("supplierId")}
          />
        )}
        {level === "booking" && (
          <BookingSupplierFields
            idPrefix="new-rule"
            booking={booking}
            onBookingChange={(next) => {
              setBooking(next);
              setBookingSupplier(null);
            }}
            supplierId={bookingSupplier?.id ?? null}
            onSupplierChange={setBookingSupplier}
            errors={{ bookingId: error("bookingId"), supplierId: error("supplierId") }}
          />
        )}
        <RuleTermsFields idPrefix="new-rule" value={terms} onChange={setTerms} error={error} />
      </div>
      <DialogFooter className="border-t px-6 py-4">
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Add rule
        </Button>
      </DialogFooter>
    </form>
  );
}
